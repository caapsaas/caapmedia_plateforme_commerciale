import { JournalizationService } from './journalization.service';

type Dependencies = ConstructorParameters<typeof JournalizationService>;

describe('Journalization without an accounting rule', () => {
  it('fails instead of silently skipping the entry', async () => {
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

    await expect(
      service.journalize({
        subsidiaryId: 'A',
        userId: 'u',
        operationDate: new Date(),
        amount: 1000,
        description: 'Paie',
        sourceType: 'PAYROLL_ACCRUAL',
        sourceId: 'payroll',
      }),
    ).rejects.toThrow('PAYROLL_ACCRUAL');
    expect(createAutomaticEntry).not.toHaveBeenCalled();
  });
});
