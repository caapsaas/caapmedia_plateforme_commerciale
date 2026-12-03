const CENT = 100;
const round = (value: number) => Math.round(value * CENT) / CENT;

export const TREASURY_PREFIXES = ['52', '53', '57'];
const INVESTING_PREFIXES = ['2', '481', '482', '485'];
const FINANCING_PREFIXES = ['10', '11', '12', '13', '14', '16', '17', '465'];

export type CashFlowActivity = 'operating' | 'investing' | 'financing';

export interface CashEntryLine {
  accountNumber: string;
  debit: number;
  credit: number;
}

export interface CashFlowStatement {
  operating: number;
  investing: number;
  financing: number;
  netChange: number;
  openingCash: number;
  closingCash: number;
  /** Détail par compte de contrepartie, pour justifier chaque flux. */
  details: Record<CashFlowActivity, Record<string, number>>;
}

const startsWithAny = (accountNumber: string, prefixes: string[]) =>
  prefixes.some((prefix) => accountNumber.startsWith(prefix));

export const isTreasuryAccount = (accountNumber: string) =>
  startsWithAny(accountNumber, TREASURY_PREFIXES);

export function activityOf(accountNumber: string): CashFlowActivity {
  if (startsWithAny(accountNumber, INVESTING_PREFIXES)) return 'investing';
  if (startsWithAny(accountNumber, FINANCING_PREFIXES)) return 'financing';
  return 'operating';
}

/**
 * TFT par la méthode directe : chaque écriture qui touche la trésorerie est
 * classée selon ses contreparties. Une écriture à plusieurs contreparties
 * répartit son flux au prorata de leurs montants ; un virement interne
 * (trésorerie contre trésorerie) n'est pas un flux.
 */
export function buildCashFlowStatement(
  entries: CashEntryLine[][],
  openingCash: number,
): CashFlowStatement {
  const details: CashFlowStatement['details'] = {
    operating: {},
    investing: {},
    financing: {},
  };
  for (const lines of entries) allocateEntry(lines, details);
  const total = (activity: CashFlowActivity) =>
    round(Object.values(details[activity]).reduce((a, b) => a + b, 0));
  const operating = total('operating');
  const investing = total('investing');
  const financing = total('financing');
  const netChange = round(operating + investing + financing);
  return {
    operating,
    investing,
    financing,
    netChange,
    openingCash: round(openingCash),
    closingCash: round(openingCash + netChange),
    details,
  };
}

function allocateEntry(
  lines: CashEntryLine[],
  details: CashFlowStatement['details'],
): void {
  const net = (line: CashEntryLine) => line.debit - line.credit;
  const cashFlow = lines
    .filter((line) => isTreasuryAccount(line.accountNumber))
    .reduce((sum, line) => sum + net(line), 0);
  const counterparts = lines.filter(
    (line) => !isTreasuryAccount(line.accountNumber),
  );
  const weight = counterparts.reduce(
    (sum, line) => sum + Math.abs(net(line)),
    0,
  );
  if (!weight || !cashFlow) return;
  for (const line of counterparts) {
    const share = (cashFlow * Math.abs(net(line))) / weight;
    const bucket = details[activityOf(line.accountNumber)];
    bucket[line.accountNumber] = round(
      (bucket[line.accountNumber] ?? 0) + share,
    );
  }
}
