import { AutomaticEntryLineInput } from '../entries/entries.service';

const CENT = 100;
const ZERO_TOLERANCE = 0.005;
const FIRST_INCOME_STATEMENT_CLASS = 6;
const LAST_BALANCE_SHEET_CLASS = 5;

export const CLOSING_ACCOUNTS = {
  result: '120000',
  retainedEarnings: '110000',
  legalReserve: '111000',
  dividendsPayable: '465000',
} as const;

export interface AccountBalance {
  accountNumber: string;
  accountClass: number;
  /** Débit − crédit sur l'exercice. */
  balance: number;
}

export interface AppropriationChoice {
  legalReserve: number;
  dividends: number;
}

const round = (value: number) => Math.round(value * CENT) / CENT;
const isZero = (value: number) => Math.abs(value) < ZERO_TOLERANCE;

/** Ligne qui solde `balance` (débit − crédit) sur le compte. */
function settleLine(
  accountNumber: string,
  balance: number,
): AutomaticEntryLineInput {
  return balance > 0
    ? { accountNumber, debitAmount: 0, creditAmount: round(balance) }
    : { accountNumber, debitAmount: round(-balance), creditAmount: 0 };
}

/** Ligne qui porte `balance` (débit − crédit) sur le compte. */
function carryLine(
  accountNumber: string,
  balance: number,
): AutomaticEntryLineInput {
  return balance > 0
    ? { accountNumber, debitAmount: round(balance), creditAmount: 0 }
    : { accountNumber, debitAmount: 0, creditAmount: round(-balance) };
}

/**
 * Écriture de détermination du résultat : solde les classes 6 à 8 et porte
 * la différence sur le compte de résultat (bénéfice au crédit, perte au débit).
 */
export function buildResultEntry(balances: AccountBalance[]) {
  const incomeStatement = balances.filter(
    (account) =>
      account.accountClass >= FIRST_INCOME_STATEMENT_CLASS &&
      !isZero(account.balance),
  );
  const result = round(
    -incomeStatement.reduce((sum, account) => sum + account.balance, 0),
  );
  const lines = incomeStatement.map((account) =>
    settleLine(account.accountNumber, account.balance),
  );
  if (!isZero(result)) {
    lines.push(carryLine(CLOSING_ACCOUNTS.result, -result));
  }
  return { result, lines };
}

/**
 * Affectation : un bénéfice va en réserve légale, dividendes puis report à
 * nouveau ; une perte s'impute entièrement en report à nouveau débiteur.
 */
export function buildAppropriationEntry(
  result: number,
  choice: AppropriationChoice,
): AutomaticEntryLineInput[] {
  if (isZero(result)) return [];
  if (result < 0) {
    return [
      carryLine(CLOSING_ACCOUNTS.retainedEarnings, -result),
      settleLine(CLOSING_ACCOUNTS.result, result),
    ];
  }
  const remainder = round(result - choice.legalReserve - choice.dividends);
  if (remainder < -ZERO_TOLERANCE) {
    throw new Error(
      'La réserve légale et les dividendes dépassent le bénéfice.',
    );
  }
  const credits: [string, number][] = [
    [CLOSING_ACCOUNTS.legalReserve, choice.legalReserve],
    [CLOSING_ACCOUNTS.dividendsPayable, choice.dividends],
    [CLOSING_ACCOUNTS.retainedEarnings, remainder],
  ];
  return [
    carryLine(CLOSING_ACCOUNTS.result, result),
    ...credits
      .filter(([, amount]) => !isZero(amount))
      .map(([account, amount]) => carryLine(account, -amount)),
  ];
}

/** Applique des lignes d'écriture aux soldes (débit − crédit) par compte. */
export function applyLines(
  balances: AccountBalance[],
  lines: AutomaticEntryLineInput[],
  classOf: (accountNumber: string) => number,
): AccountBalance[] {
  const byAccount = new Map(
    balances.map((account) => [account.accountNumber, { ...account }]),
  );
  for (const line of lines) {
    const current = byAccount.get(line.accountNumber) ?? {
      accountNumber: line.accountNumber,
      accountClass: classOf(line.accountNumber),
      balance: 0,
    };
    current.balance = round(
      current.balance + line.debitAmount - line.creditAmount,
    );
    byAccount.set(line.accountNumber, current);
  }
  return [...byAccount.values()];
}

/** À-nouveaux : reprise des soldes des comptes de bilan (classes 1 à 5). */
export function buildOpeningEntry(
  balances: AccountBalance[],
): AutomaticEntryLineInput[] {
  return balances
    .filter(
      (account) =>
        account.accountClass <= LAST_BALANCE_SHEET_CLASS &&
        !isZero(account.balance),
    )
    .sort((a, b) => a.accountNumber.localeCompare(b.accountNumber))
    .map((account) => carryLine(account.accountNumber, account.balance));
}
