import { buildTrialBalance } from './trial-balance';

const account = (accountNumber: string, debit: number, credit: number) => ({
  accountNumber,
  accountName: `Compte ${accountNumber}`,
  accountType: 'ASSET',
  debit,
  credit,
});

describe('buildTrialBalance (6 colonnes)', () => {
  const opening = [
    account('101000', 0, 1000000),
    account('521000', 1000000, 0),
  ];
  const movements = [
    account('521000', 800000, 500000),
    account('601000', 500000, 0),
    account('701000', 0, 800000),
  ];

  it('rolls opening balances and movements into closing balances', () => {
    const { balance } = buildTrialBalance(opening, movements);
    const bank = balance.find((row) => row.accountNumber === '521000');
    expect(bank).toMatchObject({
      soldeOuvertureDebiteur: 1000000,
      mouvDebit: 800000,
      mouvCredit: 500000,
      soldeDebiteur: 1300000,
      soldeCrediteur: 0,
    });
  });

  it('keeps accounts that only have an opening balance', () => {
    const { balance } = buildTrialBalance(opening, movements);
    expect(balance.find((row) => row.accountNumber === '101000')).toMatchObject(
      {
        soldeOuvertureCrediteur: 1000000,
        mouvDebit: 0,
        soldeCrediteur: 1000000,
      },
    );
  });

  it('balances every pair of columns', () => {
    const { totaux } = buildTrialBalance(opening, movements);
    expect(totaux.totalSoldeOuvertureDebiteur).toBe(
      totaux.totalSoldeOuvertureCrediteur,
    );
    expect(totaux.totalMouvDebit).toBe(totaux.totalMouvCredit);
    expect(totaux.totalSoldeDebiteur).toBe(totaux.totalSoldeCrediteur);
  });
});
