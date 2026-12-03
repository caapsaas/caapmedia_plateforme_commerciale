import {
  JournalizationContext,
  JournalizationService,
} from './journalization.service';

type Dependencies = ConstructorParameters<typeof JournalizationService>;
type Line = {
  accountNumber: string;
  debitAmount: number;
  creditAmount: number;
};
type Entry = { journalCode: string; lines: Line[] };

const payslip = {
  grossSalary: 200000,
  netSalary: 173600,
  cnpsEmployee: 8400,
  cnpsEmployer: 22000,
  cfcEmployee: 2000,
  cfcEmployer: 3000,
  irpp: 10000,
  cac: 1000,
  fne: 2000,
  otherDeductions: 5000,
};

function setup(record: Record<string, number> = payslip, chargeType = 'CNPS') {
  const createAutomaticEntry = jest.fn();
  const service = new JournalizationService(
    { createAutomaticEntry } as unknown as Dependencies[0],
    { getOrCreateCurrentFiscalYear: jest.fn() } as unknown as Dependencies[1],
    { getMap: jest.fn().mockResolvedValue({}) } as unknown as Dependencies[2],
    {
      payrollRecord: { findUniqueOrThrow: jest.fn().mockResolvedValue(record) },
      payrollChargePayment: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({ chargeType }),
      },
    } as unknown as Dependencies[3],
  );
  const run = (sourceType: JournalizationContext['sourceType'], amount = 0) =>
    service.journalize({
      subsidiaryId: 'A',
      userId: 'u',
      operationDate: new Date(),
      amount,
      description: 'Paie',
      sourceType,
      sourceId: 'SRC',
    });
  const entry = () => (createAutomaticEntry.mock.calls[0] as [Entry])[0];
  const amountOn = (account: string, side: 'debitAmount' | 'creditAmount') =>
    entry()
      .lines.filter((line) => line.accountNumber === account)
      .reduce((sum, line) => sum + line[side], 0);
  return { run, entry, amountOn };
}

describe('Payroll journal entries (SYSCOHADA Cameroon)', () => {
  it('books a balanced payslip on the Cameroon accounts', async () => {
    const { run, amountOn } = setup();
    await run('PAYROLL_ACCRUAL');
    expect(amountOn('661100', 'debitAmount')).toBe(200000);
    expect(amountOn('664100', 'debitAmount')).toBe(27000);
    expect(amountOn('422000', 'creditAmount')).toBe(173600);
    expect(amountOn('431000', 'creditAmount')).toBe(30400);
    expect(amountOn('447200', 'creditAmount')).toBe(11000);
    expect(amountOn('447300', 'creditAmount')).toBe(7000);
    expect(amountOn('421000', 'creditAmount')).toBe(5000);
  });

  it('refuses an inconsistent payslip instead of booking it', async () => {
    const { run } = setup({ ...payslip, netSalary: 180000 });
    await expect(run('PAYROLL_ACCRUAL')).rejects.toThrow('déséquilibrée');
  });

  it('settles the CNPS liability from the bank', async () => {
    const { run, entry, amountOn } = setup(payslip, 'CNPS');
    await run('PAYROLL_CHARGE_PAYMENT', 30400);
    expect(entry().journalCode).toBe('JB');
    expect(amountOn('431000', 'debitAmount')).toBe(30400);
    expect(amountOn('521000', 'creditAmount')).toBe(30400);
  });

  it('pays cash salaries from the till', async () => {
    const { run, entry, amountOn } = setup(payslip, 'SALAIRE_ESPECE');
    await run('PAYROLL_CHARGE_PAYMENT', 173600);
    expect(entry().journalCode).toBe('JC');
    expect(amountOn('422000', 'debitAmount')).toBe(173600);
    expect(amountOn('571000', 'creditAmount')).toBe(173600);
  });

  it('rejects an unknown charge type', async () => {
    const { run } = setup(payslip, 'TPA');
    await expect(run('PAYROLL_CHARGE_PAYMENT', 100)).rejects.toThrow('TPA');
  });

  it('books a bonus paid outside the payslip', async () => {
    const { run, amountOn } = setup();
    await run('BONUS_PAYMENT', 15000);
    expect(amountOn('661100', 'debitAmount')).toBe(15000);
    expect(amountOn('521000', 'creditAmount')).toBe(15000);
  });
});
