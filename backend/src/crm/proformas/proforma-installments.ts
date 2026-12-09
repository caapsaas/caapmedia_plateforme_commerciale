import { BadRequestException } from '@nestjs/common';
import { InstallmentTrigger, Prisma } from '@prisma/client';
import { generateId } from '../../common/utils/generate-id.util';
import { ID_PREFIXES } from '../../common/constants/id-prefixes.const';

const FULL_PERCENT = new Prisma.Decimal(100);
const CENTS = 2;

export interface InstallmentInput {
  label: string;
  trigger: InstallmentTrigger;
  days?: number | null;
  dueDate?: string | Date | null;
  percent: number | Prisma.Decimal;
}

/**
 * Montants TTC des échéances : pourcentage du total arrondi au centime, la
 * dernière échéance absorbe l'écart d'arrondi quand l'échéancier fait 100 %.
 */
export function buildInstallments(
  totalTtc: number | Prisma.Decimal,
  inputs: InstallmentInput[],
) {
  const total = new Prisma.Decimal(totalTtc);
  const complete = isComplete(inputs);
  let allocated = new Prisma.Decimal(0);
  return inputs.map((input, index) => {
    const percent = new Prisma.Decimal(input.percent);
    const isLast = index === inputs.length - 1;
    const amountTtc =
      complete && isLast
        ? total.sub(allocated)
        : total.mul(percent).div(FULL_PERCENT).toDecimalPlaces(CENTS);
    allocated = allocated.add(amountTtc);
    return {
      id: generateId(ID_PREFIXES.PROFORMAINSTALLMENT),
      order: index,
      label: input.label.trim(),
      trigger: input.trigger,
      days:
        input.trigger === InstallmentTrigger.DAYS_AFTER_DELIVERY
          ? (input.days ?? null)
          : null,
      dueDate:
        input.trigger === InstallmentTrigger.ON_DATE && input.dueDate
          ? new Date(input.dueDate)
          : null,
      percent,
      amountTtc,
    };
  });
}

function isComplete(inputs: Pick<InstallmentInput, 'percent'>[]) {
  return inputs
    .reduce((sum, input) => sum.add(input.percent), new Prisma.Decimal(0))
    .eq(FULL_PERCENT);
}

/** Un échéancier, s'il existe, doit couvrir exactement 100 % avant l'envoi. */
export function assertInstallmentsComplete(
  installments: Pick<InstallmentInput, 'percent'>[],
) {
  if (installments.length && !isComplete(installments)) {
    throw new BadRequestException(
      "L'échéancier doit totaliser 100 % avant l'envoi de la proforma.",
    );
  }
}
