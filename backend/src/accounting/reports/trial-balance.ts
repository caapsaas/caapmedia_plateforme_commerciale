const CENT = 100;
const round = (value: number) => Math.round(value * CENT) / CENT;

export interface AccountInfo {
  accountNumber: string;
  accountName: string;
  accountType: string;
}

export interface AccountTotals extends AccountInfo {
  debit: number;
  credit: number;
}

export interface TrialBalanceRow extends AccountInfo {
  soldeOuvertureDebiteur: number;
  soldeOuvertureCrediteur: number;
  mouvDebit: number;
  mouvCredit: number;
  soldeDebiteur: number;
  soldeCrediteur: number;
}

type Totals = {
  totalSoldeOuvertureDebiteur: number;
  totalSoldeOuvertureCrediteur: number;
  totalMouvDebit: number;
  totalMouvCredit: number;
  totalSoldeDebiteur: number;
  totalSoldeCrediteur: number;
};

const debitSide = (net: number) => (net > 0 ? round(net) : 0);
const creditSide = (net: number) => (net < 0 ? round(-net) : 0);

/**
 * Balance SYSCOHADA à 6 colonnes : soldes d'ouverture (à-nouveaux et
 * mouvements antérieurs à la période), mouvements de la période, soldes
 * de clôture — chacun en débit et en crédit.
 */
export function buildTrialBalance(
  opening: AccountTotals[],
  movements: AccountTotals[],
): { balance: TrialBalanceRow[]; totaux: Totals } {
  const rows = new Map<
    string,
    { info: AccountInfo; open: number; d: number; c: number }
  >();
  const row = (info: AccountInfo) => {
    const existing = rows.get(info.accountNumber);
    if (existing) return existing;
    const created = { info, open: 0, d: 0, c: 0 };
    rows.set(info.accountNumber, created);
    return created;
  };
  opening.forEach((t) => (row(t).open += t.debit - t.credit));
  movements.forEach((t) => {
    const target = row(t);
    target.d += t.debit;
    target.c += t.credit;
  });
  const balance = [...rows.values()]
    .sort((a, b) => a.info.accountNumber.localeCompare(b.info.accountNumber))
    .map(({ info, open, d, c }) => {
      const closing = open + d - c;
      return {
        accountNumber: info.accountNumber,
        accountName: info.accountName,
        accountType: info.accountType,
        soldeOuvertureDebiteur: debitSide(open),
        soldeOuvertureCrediteur: creditSide(open),
        mouvDebit: round(d),
        mouvCredit: round(c),
        soldeDebiteur: debitSide(closing),
        soldeCrediteur: creditSide(closing),
      };
    });
  return { balance, totaux: sumColumns(balance) };
}

function sumColumns(balance: TrialBalanceRow[]): Totals {
  const total = (pick: (row: TrialBalanceRow) => number) =>
    round(balance.reduce((sum, row) => sum + pick(row), 0));
  return {
    totalSoldeOuvertureDebiteur: total((r) => r.soldeOuvertureDebiteur),
    totalSoldeOuvertureCrediteur: total((r) => r.soldeOuvertureCrediteur),
    totalMouvDebit: total((r) => r.mouvDebit),
    totalMouvCredit: total((r) => r.mouvCredit),
    totalSoldeDebiteur: total((r) => r.soldeDebiteur),
    totalSoldeCrediteur: total((r) => r.soldeCrediteur),
  };
}
