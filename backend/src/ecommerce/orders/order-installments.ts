import { InstallmentTrigger, Prisma } from '@prisma/client';
import { addDays, startOfDay } from 'date-fns';
import { ID_PREFIXES } from '../../common/constants/id-prefixes.const';
import { generateId } from '../../common/utils/generate-id.util';

export type InstallmentStatus = 'PAID' | 'PARTIAL' | 'UPCOMING' | 'OVERDUE';

interface ScheduleRow {
  label: string;
  trigger: InstallmentTrigger;
  days: number | null;
  dueDate: Date | null;
  percent: Prisma.Decimal;
  amountTtc: Prisma.Decimal;
}

/**
 * Échéances de la commande issues de la proforma : montants repris tels
 * quels ; « à la commande » est exigible dès la conversion.
 */
export function copyInstallmentsToOrder(
  rows: ScheduleRow[],
  convertedAt: Date,
) {
  return rows.map((row, sequence) => ({
    id: generateId(ID_PREFIXES.ORDERINSTALLMENT),
    sequence,
    label: row.label,
    trigger: row.trigger,
    days: row.days,
    dueDate:
      row.trigger === InstallmentTrigger.ON_ORDER ? convertedAt : row.dueDate,
    percent: row.percent,
    amountTtc: row.amountTtc,
  }));
}

/** Acompte exigé : les échéances « à la commande », ou null sans échéancier. */
export function depositFromInstallments(
  rows: Pick<ScheduleRow, 'trigger' | 'amountTtc'>[],
): Prisma.Decimal | null {
  if (!rows.length) return null;
  return rows
    .filter((row) => row.trigger === InstallmentTrigger.ON_ORDER)
    .reduce((sum, row) => sum.add(row.amountTtc), new Prisma.Decimal(0));
}

/** Date d'échéance fixée par la livraison complète, null si non concernée. */
export function dueDateOnDelivery(
  row: Pick<ScheduleRow, 'trigger' | 'days' | 'dueDate'>,
  deliveredOn: Date,
): Date | null {
  if (row.dueDate) return null;
  if (row.trigger === InstallmentTrigger.ON_DELIVERY) return deliveredOn;
  if (row.trigger === InstallmentTrigger.DAYS_AFTER_DELIVERY) {
    return addDays(deliveredOn, row.days ?? 0);
  }
  return null;
}

/**
 * Statut de chaque échéance : le montant payé s'impute dans l'ordre des
 * échéances. En retard = échéance datée, passée et pas entièrement payée.
 */
export function withInstallmentStatuses<T extends ScheduleRow>(
  rows: T[],
  amountPaid: Prisma.Decimal | number,
  now: Date = new Date(),
) {
  const today = startOfDay(now);
  let remaining = new Prisma.Decimal(amountPaid);
  return rows.map((row) => {
    const paidAmount = Prisma.Decimal.max(
      0,
      Prisma.Decimal.min(remaining, row.amountTtc),
    );
    remaining = remaining.sub(paidAmount);
    const isPaid = paidAmount.gte(row.amountTtc);
    const isLate = !!row.dueDate && startOfDay(row.dueDate) < today;
    const status: InstallmentStatus = isPaid
      ? 'PAID'
      : isLate
        ? 'OVERDUE'
        : paidAmount.gt(0)
          ? 'PARTIAL'
          : 'UPCOMING';
    return { ...row, paidAmount, status };
  });
}

/** Reste dû sur les échéances en retard. */
export function overdueInstallmentsAmount(
  rows: ScheduleRow[],
  amountPaid: Prisma.Decimal | number,
  now: Date = new Date(),
): Prisma.Decimal {
  return withInstallmentStatuses(rows, amountPaid, now)
    .filter((row) => row.status === 'OVERDUE')
    .reduce(
      (sum, row) => sum.add(row.amountTtc.sub(row.paidAmount)),
      new Prisma.Decimal(0),
    );
}
