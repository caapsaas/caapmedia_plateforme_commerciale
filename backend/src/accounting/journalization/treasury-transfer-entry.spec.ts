import { AccountType } from '@prisma/client';
import { JournalizationService } from './journalization.service';

type Dependencies = ConstructorParameters<typeof JournalizationService>;

describe('Treasury transfer journal entry', () => {
  it('moves a cash remittance from the register account to the safe account', async () => {
    const createAutomaticEntry = jest.fn();
    const service = new JournalizationService(
      { createAutomaticEntry } as unknown as Dependencies[0],
      {
        getOrCreateCurrentFiscalYear: jest.fn(),
      } as unknown as Dependencies[1],
      {
        getMap: jest.fn().mockResolvedValue({}),
      } as unknown as Dependencies[2],
      {
        financialTransaction: { findUnique: jest.fn().mockResolvedValue(null) },
      } as unknown as Dependencies[3],
    );
    await service.journalize({
      subsidiaryId: 'A',
      userId: 'u',
      operationDate: new Date(),
      amount: 156000,
      description: 'Versement remise de caisse',
      sourceType: 'TREASURY_TRANSFER',
      sourceId: 'remittance',
      accountType: AccountType.CASH_REGISTER,
      destinationAccountType: AccountType.SAFE,
    });
    const calls = createAutomaticEntry.mock.calls as [
      {
        lines: {
          accountNumber: string;
          debitAmount: number;
          creditAmount: number;
        }[];
      },
    ][];
    const lines = calls[0][0].lines;
    expect(lines.find((line) => line.debitAmount > 0)?.accountNumber).toBe(
      '571200',
    );
    expect(lines.find((line) => line.creditAmount > 0)?.accountNumber).toBe(
      '571000',
    );
  });
});
