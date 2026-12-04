import { summarizeReconciliation } from './reconciliation-summary';

const base = {
  statementOpeningBalance: 100000,
  statementClosingBalance: 140000,
  statementAmounts: [50000, -10000],
};

describe('summarizeReconciliation', () => {
  it('balances when outstanding items explain the gap', () => {
    // Livre : 100 000 + 50 000 encaissés + chèque émis 20 000 non débité.
    // Relevé : frais bancaires 10 000 non comptabilisés.
    const summary = summarizeReconciliation({
      ...base,
      bookBalance: 130000,
      unmatchedBookAmounts: [-20000],
      unmatchedStatementAmounts: [-10000],
    });
    expect(summary.adjustedBookBalance).toBe(140000);
    expect(summary.difference).toBe(0);
    expect(summary.isBalanced).toBe(true);
  });

  it('reports the remaining difference', () => {
    const summary = summarizeReconciliation({
      ...base,
      bookBalance: 135000,
      unmatchedBookAmounts: [],
      unmatchedStatementAmounts: [],
    });
    expect(summary.difference).toBe(5000);
    expect(summary.isBalanced).toBe(false);
  });

  it('flags a statement whose lines do not add up to its closing balance', () => {
    const summary = summarizeReconciliation({
      ...base,
      statementAmounts: [50000],
      bookBalance: 140000,
      unmatchedBookAmounts: [],
      unmatchedStatementAmounts: [],
    });
    expect(summary.statementMovementsGap).toBe(-10000);
    expect(summary.isBalanced).toBe(false);
  });
});
