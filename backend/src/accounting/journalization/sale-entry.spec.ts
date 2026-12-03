import { JournalizationService } from './journalization.service';

type Dependencies = ConstructorParameters<typeof JournalizationService>;

describe('Sale journal entry', () => {
  it.each([
    [undefined, [1000]],
    [160, [840, 160]],
  ])('with VAT %s credits %j', async (taxAmount, expectedCredits) => {
    const createAutomaticEntry = jest.fn();
    const service = new JournalizationService(
      { createAutomaticEntry } as unknown as Dependencies[0],
      {
        getOrCreateCurrentFiscalYear: jest.fn(),
      } as unknown as Dependencies[1],
      {
        getMap: jest.fn().mockResolvedValue({}),
      } as unknown as Dependencies[2],
      {} as Dependencies[3],
    );
    await service.journalize({
      subsidiaryId: 'A',
      userId: 'u',
      operationDate: new Date(),
      amount: 1000,
      taxAmount,
      description: 'Vente',
      sourceType: 'SALE_PAID',
      sourceId: 'sale',
    });
    const calls = createAutomaticEntry.mock.calls as [
      { lines: { creditAmount: number }[] },
    ][];
    expect(
      calls[0][0].lines
        .map((line) => line.creditAmount)
        .filter((credit) => credit > 0),
    ).toEqual(expectedCredits);
  });

  it('balances CUSTOMER_CREDIT_NOTE entries with VAT and DGI withholdings', async () => {
    const createAutomaticEntry = jest.fn();
    const service = new JournalizationService(
      { createAutomaticEntry } as unknown as Dependencies[0],
      {
        getOrCreateCurrentFiscalYear: jest.fn(),
      } as unknown as Dependencies[1],
      {
        getMap: jest.fn().mockResolvedValue({}),
      } as unknown as Dependencies[2],
      {} as Dependencies[3],
    );

    await service.journalize({
      subsidiaryId: 'A',
      userId: 'u',
      operationDate: new Date(),
      amount: 11925,
      taxAmount: 1925,
      airAmount: 550,
      tvaRetainedAmount: 1925,
      description: 'Avoir client AVO-HQ-2026-000001',
      sourceType: 'CUSTOMER_CREDIT_NOTE',
      sourceId: 'AVO-1',
    });

    const lines = createAutomaticEntry.mock.calls[0][0].lines;
    const totalDebit = lines.reduce(
      (s: number, l: any) => s + l.debitAmount,
      0,
    );
    const totalCredit = lines.reduce(
      (s: number, l: any) => s + l.creditAmount,
      0,
    );
    expect(totalDebit).toBeCloseTo(11925, 2);
    expect(totalCredit).toBeCloseTo(11925, 2);
  });
});
