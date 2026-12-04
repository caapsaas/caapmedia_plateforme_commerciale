import {
  JournalizationContext,
  JournalizationService,
} from './journalization.service';
import { vatFromInclusive, vatOnTop } from 'src/ecommerce/taxes/purchase-vat';

type Dependencies = ConstructorParameters<typeof JournalizationService>;
type Line = {
  accountNumber: string;
  debitAmount: number;
  creditAmount: number;
};

function setup() {
  const createAutomaticEntry = jest.fn();
  const getDefaultRate = jest.fn().mockResolvedValue({ rate: 0.1925 });
  const service = new JournalizationService(
    { createAutomaticEntry } as unknown as Dependencies[0],
    { getOrCreateCurrentFiscalYear: jest.fn() } as unknown as Dependencies[1],
    { getMap: jest.fn().mockResolvedValue({}) } as unknown as Dependencies[2],
    {
      taxRate: { findFirstOrThrow: getDefaultRate },
    } as unknown as Dependencies[3],
  );
  const run = (ctx: Partial<JournalizationContext>) =>
    service.journalize({
      subsidiaryId: 'A',
      userId: 'u',
      operationDate: new Date(),
      amount: 0,
      description: 'Achat',
      sourceType: 'PURCHASE_RECEIPT',
      sourceId: 'SRC',
      ...ctx,
    });
  const lines = () =>
    (createAutomaticEntry.mock.calls[0] as [{ lines: Line[] }])[0].lines;
  const on = (account: string) =>
    lines().find((line) => line.accountNumber === account);
  return { run, on, lines, getDefaultRate };
}

describe('Purchase VAT entries', () => {
  it('books deductible VAT on a purchase receipt', async () => {
    const { run, on } = setup();
    await run({ amount: 119250, taxAmount: 19250, vatDeductible: true });
    expect(on('601000')?.debitAmount).toBe(100000);
    expect(on('445100')?.debitAmount).toBe(19250);
    expect(on('401000')?.creditAmount).toBe(119250);
  });

  it('keeps VAT in the charge when the subsidiary is not liable', async () => {
    const { run, on } = setup();
    await run({ amount: 100000, taxAmount: 0, vatDeductible: false });
    expect(on('601000')?.debitAmount).toBe(100000);
    expect(on('445100')).toBeUndefined();
  });

  it('uses the frozen VAT of an expense instead of the default rate', async () => {
    const { run, on, getDefaultRate } = setup();
    await run({
      sourceType: 'EXPENSE_RECORD',
      amount: 50000,
      taxAmount: 0,
      vatDeductible: false,
    });
    expect(on('445100')).toBeUndefined();
    expect(getDefaultRate).not.toHaveBeenCalled();
  });
});

describe('purchase VAT breakdown', () => {
  it('adds VAT to pre-tax purchase prices', () => {
    expect(vatOnTop(100000, 0.1925)).toEqual({
      subtotal: 100000,
      taxAmount: 19250,
      total: 119250,
    });
  });

  it('extracts VAT from a tax-inclusive receipt', () => {
    expect(vatFromInclusive(119250, 0.1925)).toEqual({
      subtotal: 100000,
      taxAmount: 19250,
      total: 119250,
    });
  });
});
