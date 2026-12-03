import { activityOf, buildCashFlowStatement } from './cash-flow';

const line = (accountNumber: string, debit: number, credit: number) => ({
  accountNumber,
  debit,
  credit,
});

describe('buildCashFlowStatement (méthode directe)', () => {
  it('classifies flows by counterpart account', () => {
    const statement = buildCashFlowStatement(
      [
        [line('521000', 500000, 0), line('411000', 0, 500000)],
        [line('215000', 200000, 0), line('521000', 0, 200000)],
        [line('521000', 1000000, 0), line('162000', 0, 1000000)],
      ],
      100000,
    );
    expect(statement.operating).toBe(500000);
    expect(statement.investing).toBe(-200000);
    expect(statement.financing).toBe(1000000);
    expect(statement.closingCash).toBe(1400000);
  });

  it('ignores transfers between treasury accounts', () => {
    const statement = buildCashFlowStatement(
      [[line('571000', 50000, 0), line('521000', 0, 50000)]],
      0,
    );
    expect(statement.netChange).toBe(0);
  });

  it('splits a mixed entry across its counterparts', () => {
    const statement = buildCashFlowStatement(
      [
        [
          line('521000', 0, 118000),
          line('601000', 100000, 0),
          line('445100', 18000, 0),
        ],
      ],
      0,
    );
    expect(statement.details.operating).toEqual({
      '601000': -100000,
      '445100': -18000,
    });
  });

  it('treats dividends as financing and fixed assets as investing', () => {
    expect(activityOf('465000')).toBe('financing');
    expect(activityOf('245000')).toBe('investing');
    expect(activityOf('431000')).toBe('operating');
  });
});
