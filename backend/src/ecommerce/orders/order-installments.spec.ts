import { InstallmentTrigger, Prisma } from '@prisma/client';
import {
  copyInstallmentsToOrder,
  depositFromInstallments,
  dueDateOnDelivery,
  overdueInstallmentsAmount,
  withInstallmentStatuses,
} from './order-installments';

const D = (v: number) => new Prisma.Decimal(v);
const row = (
  trigger: InstallmentTrigger,
  amount: number,
  dueDate: Date | null = null,
  days: number | null = null,
) => ({
  label: trigger,
  trigger,
  days,
  dueDate,
  percent: D(50),
  amountTtc: D(amount),
});

describe('order-installments', () => {
  const now = new Date('2026-12-09T10:00:00Z');

  it('dates ON_ORDER installments at conversion', () => {
    const [first, second] = copyInstallmentsToOrder(
      [
        row(InstallmentTrigger.ON_ORDER, 500),
        row(InstallmentTrigger.ON_DELIVERY, 500),
      ],
      now,
    );
    expect(first?.dueDate).toEqual(now);
    expect(first?.sequence).toBe(0);
    expect(second?.dueDate).toBeNull();
  });

  it('computes the deposit from ON_ORDER installments only', () => {
    expect(depositFromInstallments([])).toBeNull();
    expect(
      depositFromInstallments([
        row(InstallmentTrigger.ON_ORDER, 300),
        row(InstallmentTrigger.ON_DELIVERY, 700),
      ])?.toNumber(),
    ).toBe(300);
  });

  it('dates delivery-based installments', () => {
    expect(
      dueDateOnDelivery(row(InstallmentTrigger.ON_DELIVERY, 1), now),
    ).toEqual(now);
    expect(
      dueDateOnDelivery(
        row(InstallmentTrigger.DAYS_AFTER_DELIVERY, 1, null, 30),
        now,
      ),
    ).toEqual(new Date('2027-01-08T10:00:00Z'));
    expect(
      dueDateOnDelivery(row(InstallmentTrigger.ON_DATE, 1, now), now),
    ).toBeNull();
  });

  it('allocates payments in order and flags overdue ones', () => {
    const past = new Date('2026-12-01');
    const rows = [
      row(InstallmentTrigger.ON_ORDER, 500, past),
      row(InstallmentTrigger.ON_DATE, 500, past),
      row(InstallmentTrigger.ON_DELIVERY, 500),
    ];
    const statuses = withInstallmentStatuses(rows, 700, now).map(
      (r) => r.status,
    );
    expect(statuses).toEqual(['PAID', 'OVERDUE', 'UPCOMING']);
    expect(overdueInstallmentsAmount(rows, 700, now).toNumber()).toBe(300);
    expect(withInstallmentStatuses(rows, 1200, now)[2]?.status).toBe('PARTIAL');
  });
});
