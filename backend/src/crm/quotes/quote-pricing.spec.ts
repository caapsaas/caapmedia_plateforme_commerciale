import { CostPostKind } from '@prisma/client';
import {
  checkMargin,
  costLineAmount,
  materialNeed,
  quoteTotals,
} from './quote-pricing';

const VAT = '0.1925';
const BOUNDS = {
  minMarginPercent: 10,
  maxMarginPercent: 40,
  enforceMarginBlock: true,
};

describe('quote pricing', () => {
  describe('costLineAmount', () => {
    it.each([
      [{ kind: CostPostKind.FLAT, quantity: 7, rate: 25000 }, '25000'],
      [{ kind: CostPostKind.PER_UNIT, quantity: 4, rate: 15000 }, '60000'],
      [
        { kind: CostPostKind.MATERIAL, quantity: 21, rate: '4250.5' },
        '89260.5',
      ],
      [
        {
          kind: CostPostKind.PER_PIECE,
          quantity: 50000,
          multiplier: 2,
          rate: '1.5',
        },
        '150000',
      ],
      [
        { kind: CostPostKind.MACHINE, quantity: 0, hours: '2.5', rate: 8000 },
        '20000',
      ],
    ])('computes %o', (line, expected) => {
      expect(costLineAmount(line).toString()).toBe(expected);
    });
  });

  describe('materialNeed', () => {
    it('adds the waste then converts sheets into reams and cartons', () => {
      const input = { pieces: 50000, piecesPerSheet: 4, wastePercent: 5 };
      expect(materialNeed(input).sheets.toString()).toBe('13125');
      expect(
        materialNeed({ ...input, conversionFactor: 500 }).quantity.toString(),
      ).toBe('27');
      expect(
        materialNeed({ ...input, conversionFactor: 2500 }).quantity.toString(),
      ).toBe('6');
    });

    it('rejects a zero number of pieces per sheet', () => {
      expect(() => materialNeed({ pieces: 10, piecesPerSheet: 0 })).toThrow(
        RangeError,
      );
    });
  });

  describe('quoteTotals', () => {
    it('prices the Sprit field quote: 115 F TTC at 15 % and a real margin of 15.8 %', () => {
      const totals = quoteTotals({
        lineAmounts: ['3000000', '1164000'],
        quantity: 50000,
        marginPercent: 15,
        vatRate: VAT,
      });
      expect(totals.totalCost.toString()).toBe('4164000');
      expect(totals.unitCost.toString()).toBe('83.28');
      expect(totals.unitPriceTtc.toString()).toBe('115');
      expect(totals.totalTtc.toString()).toBe('5750000');
      expect(totals.totalHt.add(totals.taxAmount).toString()).toBe('5750000');
      expect(totals.realMarginPercent.toFixed(1)).toBe('15.8');
    });

    it('rounds the unit TTC up to the next franc', () => {
      const totals = quoteTotals({
        lineAmounts: [100],
        quantity: 1,
        marginPercent: 0,
        vatRate: VAT,
      });
      expect(totals.unitPriceTtc.toString()).toBe('120');
    });

    it('keeps HT equal to TTC when VAT does not apply', () => {
      const totals = quoteTotals({
        lineAmounts: [1000],
        quantity: 10,
        marginPercent: 20,
        vatRate: 0,
      });
      expect(totals.unitPriceTtc.toString()).toBe('120');
      expect(totals.taxAmount.toString()).toBe('0');
    });

    it('refuses a quantity that is not a positive integer', () => {
      expect(() =>
        quoteTotals({
          lineAmounts: [1],
          quantity: 0,
          marginPercent: 0,
          vatRate: VAT,
        }),
      ).toThrow(RangeError);
    });
  });

  describe('checkMargin', () => {
    it('blocks or warns outside the commercial bounds', () => {
      expect(checkMargin(15, BOUNDS)).toBe('OK');
      expect(checkMargin(5, BOUNDS)).toBe('BLOCK');
      expect(checkMargin(45, { ...BOUNDS, enforceMarginBlock: false })).toBe(
        'WARN',
      );
      expect(checkMargin(5, null)).toBe('OK');
    });
  });
});
