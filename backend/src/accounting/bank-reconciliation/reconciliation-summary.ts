const CENT = 100;
export const RECONCILIATION_TOLERANCE = 0.01;

const round = (value: number) => Math.round(value * CENT) / CENT;
const sum = (values: number[]) => round(values.reduce((a, b) => a + b, 0));

export interface ReconciliationFigures {
  /** Solde comptable du compte de banque à la date de fin (débit − crédit). */
  bookBalance: number;
  /** Écritures en banque non encore passées sur le relevé (débit − crédit). */
  unmatchedBookAmounts: number[];
  /** Opérations du relevé non encore comptabilisées (positif = encaissement). */
  unmatchedStatementAmounts: number[];
  statementOpeningBalance: number;
  statementClosingBalance: number;
  statementAmounts: number[];
}

export interface ReconciliationSummary {
  bookBalance: number;
  outstandingBookTotal: number;
  outstandingStatementTotal: number;
  adjustedBookBalance: number;
  statementClosingBalance: number;
  difference: number;
  statementMovementsGap: number;
  isBalanced: boolean;
}

/**
 * État de rapprochement : on part du solde comptable, on retire ce que la
 * banque n'a pas encore passé et on ajoute ce qu'elle a passé sans écriture.
 * Le résultat doit égaler le solde du relevé.
 */
export function summarizeReconciliation(
  figures: ReconciliationFigures,
): ReconciliationSummary {
  const outstandingBookTotal = sum(figures.unmatchedBookAmounts);
  const outstandingStatementTotal = sum(figures.unmatchedStatementAmounts);
  const adjustedBookBalance = round(
    figures.bookBalance - outstandingBookTotal + outstandingStatementTotal,
  );
  const difference = round(
    figures.statementClosingBalance - adjustedBookBalance,
  );
  // Le relevé saisi doit lui-même tenir : ouverture + mouvements = clôture.
  const statementMovementsGap = round(
    figures.statementClosingBalance -
      figures.statementOpeningBalance -
      sum(figures.statementAmounts),
  );
  return {
    bookBalance: round(figures.bookBalance),
    outstandingBookTotal,
    outstandingStatementTotal,
    adjustedBookBalance,
    statementClosingBalance: round(figures.statementClosingBalance),
    difference,
    statementMovementsGap,
    isBalanced:
      Math.abs(difference) < RECONCILIATION_TOLERANCE &&
      Math.abs(statementMovementsGap) < RECONCILIATION_TOLERANCE,
  };
}
