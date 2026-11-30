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
});
