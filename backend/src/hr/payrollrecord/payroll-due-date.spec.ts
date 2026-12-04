import { PayrollBonusAndChargeService } from './payroll-bonus-and-charge.service';

describe('Payroll charge due dates', () => {
  const service = Object.create(
    PayrollBonusAndChargeService.prototype,
  ) as PayrollBonusAndChargeService;
  const due = (type: string, month: string) => {
    const d = service.calculateDueDate(type, month);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  };

  it('falls in the following month, not two months later', () => {
    expect(due('CNPS', '2026-01')).toEqual([2026, 2, 7]);
    expect(due('IRPP', '2026-01')).toEqual([2026, 2, 15]);
  });

  it('applies the 15th to every DGI charge', () => {
    for (const type of ['CAC', 'CFC', 'FNE']) {
      expect(due(type, '2026-06')).toEqual([2026, 7, 15]);
    }
  });

  it('rolls over to January of the next year', () => {
    expect(due('CNPS', '2026-12')).toEqual([2027, 1, 7]);
  });
});
