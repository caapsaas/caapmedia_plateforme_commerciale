import { AccountType, Prisma } from '@prisma/client';
import { ensureBankLedgerAccount } from './bank-ledger-account';

function buildDb(
  treasury: { accountType: AccountType; accountCode: string | null } | null,
  existingNumbers: string[] = [],
) {
  return {
    treasuryAccount: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          treasury && { ...treasury, accountName: 'Compte BOA' },
        ),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn(),
    },
    accountingAccount: {
      findMany: jest
        .fn()
        .mockResolvedValue(existingNumbers.map((n) => ({ accountNumber: n }))),
      findUnique: jest.fn().mockResolvedValue({ id: 'ACO-521' }),
      create: jest
        .fn<Promise<unknown>, [Prisma.AccountingAccountCreateArgs]>()
        .mockResolvedValue({}),
    },
  };
}

describe('ensureBankLedgerAccount', () => {
  it('crée le premier sous-compte libre après 521100 (préfinancement)', async () => {
    const db = buildDb({ accountType: AccountType.BANQUE, accountCode: null }, [
      '521100',
      '521101',
    ]);
    await expect(ensureBankLedgerAccount(db as never, 'TRS-1')).resolves.toBe(
      '521102',
    );
    expect(db.accountingAccount.create.mock.calls[0]?.[0]).toMatchObject({
      data: {
        accountNumber: '521102',
        accountName: 'Banque — Compte BOA',
        parentAccountId: 'ACO-521',
        isReconcilable: true,
      },
    });
    expect(db.treasuryAccount.updateMany).toHaveBeenCalledWith({
      where: { id: 'TRS-1', accountCode: null },
      data: { accountCode: '521102' },
    });
  });

  it('réutilise le sous-compte déjà attribué', async () => {
    const db = buildDb({
      accountType: AccountType.BANQUE,
      accountCode: '521101',
    });
    await expect(ensureBankLedgerAccount(db as never, 'TRS-1')).resolves.toBe(
      '521101',
    );
    expect(db.accountingAccount.create).not.toHaveBeenCalled();
  });

  it("ne crée rien pour un compte qui n'est pas une banque", async () => {
    const db = buildDb({
      accountType: AccountType.CASH_REGISTER,
      accountCode: null,
    });
    await expect(
      ensureBankLedgerAccount(db as never, 'TRS-2'),
    ).resolves.toBeNull();
    expect(db.accountingAccount.create).not.toHaveBeenCalled();
  });
});
