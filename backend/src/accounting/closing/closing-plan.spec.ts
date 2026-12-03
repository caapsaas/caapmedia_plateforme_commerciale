import { AutomaticEntryLineInput } from '../entries/entries.service';
import {
  AccountBalance,
  applyLines,
  buildAppropriationEntry,
  buildOpeningEntry,
  buildResultEntry,
} from './closing-plan';

const classOf = (accountNumber: string) => Number(accountNumber.charAt(0));
const totals = (lines: AutomaticEntryLineInput[]) => ({
  debit: lines.reduce((sum, line) => sum + line.debitAmount, 0),
  credit: lines.reduce((sum, line) => sum + line.creditAmount, 0),
});
const on = (lines: AutomaticEntryLineInput[], account: string) =>
  lines.find((line) => line.accountNumber === account);

// Exercice : capital 1 000 000, ventes 800 000, achats 500 000, banque.
const profitable: AccountBalance[] = [
  { accountNumber: '101000', accountClass: 1, balance: -1000000 },
  { accountNumber: '521000', accountClass: 5, balance: 1300000 },
  { accountNumber: '601000', accountClass: 6, balance: 500000 },
  { accountNumber: '701000', accountClass: 7, balance: -800000 },
];

describe('year-end closing plan', () => {
  it('books a profit on the result account', () => {
    const { result, lines } = buildResultEntry(profitable);
    expect(result).toBe(300000);
    expect(on(lines, '120000')).toEqual({
      accountNumber: '120000',
      debitAmount: 0,
      creditAmount: 300000,
    });
    expect(totals(lines).debit).toBe(totals(lines).credit);
  });

  it('books a loss on the debit side', () => {
    const { result, lines } = buildResultEntry([
      { accountNumber: '601000', accountClass: 6, balance: 900000 },
      { accountNumber: '701000', accountClass: 7, balance: -800000 },
    ]);
    expect(result).toBe(-100000);
    expect(on(lines, '120000')?.debitAmount).toBe(100000);
  });

  it('splits a profit into reserve, dividends and retained earnings', () => {
    const lines = buildAppropriationEntry(300000, {
      legalReserve: 30000,
      dividends: 100000,
    });
    expect(on(lines, '120000')?.debitAmount).toBe(300000);
    expect(on(lines, '111000')?.creditAmount).toBe(30000);
    expect(on(lines, '465000')?.creditAmount).toBe(100000);
    expect(on(lines, '110000')?.creditAmount).toBe(170000);
  });

  it('refuses an appropriation larger than the profit', () => {
    expect(() =>
      buildAppropriationEntry(100000, { legalReserve: 0, dividends: 150000 }),
    ).toThrow('dépassent');
  });

  it('carries forward only balance-sheet accounts, balanced', () => {
    const { lines: resultLines, result } = buildResultEntry(profitable);
    const appropriation = buildAppropriationEntry(result, {
      legalReserve: 0,
      dividends: 0,
    });
    const after = applyLines(
      profitable,
      [...resultLines, ...appropriation],
      classOf,
    );
    const opening = buildOpeningEntry(after);
    expect(opening.map((line) => line.accountNumber)).toEqual([
      '101000',
      '110000',
      '521000',
    ]);
    expect(totals(opening).debit).toBe(totals(opening).credit);
  });
});
