import { InstallmentTrigger, Prisma, QuoteStatus } from '@prisma/client';
import {
  assertInstallmentsComplete,
  buildInstallments,
} from './proforma-installments';
import {
  assertQuotesConvertible,
  quoteToProformaItem,
} from './proforma-from-quotes';

const thirds = [
  { label: 'Acompte', trigger: InstallmentTrigger.ON_ORDER, percent: 33.33 },
  {
    label: 'Livraison',
    trigger: InstallmentTrigger.ON_DELIVERY,
    percent: 33.33,
  },
  {
    label: 'Solde',
    trigger: InstallmentTrigger.DAYS_AFTER_DELIVERY,
    days: 30,
    percent: 33.34,
  },
];

describe('buildInstallments', () => {
  it('lets the last installment absorb the rounding gap', () => {
    const rows = buildInstallments(1000, thirds);
    expect(rows.map((row) => row.amountTtc.toNumber())).toEqual([
      333.3, 333.3, 333.4,
    ]);
    expect(rows[2].days).toBe(30);
  });

  it('keeps plain percentages when the schedule is incomplete', () => {
    const rows = buildInstallments(1000, thirds.slice(0, 2));
    expect(rows.map((row) => row.amountTtc.toNumber())).toEqual([333.3, 333.3]);
  });

  it('only keeps the field that matches the trigger', () => {
    const [row] = buildInstallments(100, [
      {
        label: 'x',
        trigger: InstallmentTrigger.ON_ORDER,
        days: 5,
        percent: 100,
      },
    ]);
    expect(row.days).toBeNull();
    expect(row.dueDate).toBeNull();
  });
});

describe('assertInstallmentsComplete', () => {
  it('accepts an empty schedule or one that sums to 100 %', () => {
    expect(() => assertInstallmentsComplete([])).not.toThrow();
    expect(() => assertInstallmentsComplete(thirds)).not.toThrow();
  });

  it('refuses a schedule that does not sum to 100 %', () => {
    expect(() => assertInstallmentsComplete(thirds.slice(0, 2))).toThrow(
      '100 %',
    );
  });
});

describe('assertQuotesConvertible', () => {
  const quote = (overrides = {}) => ({
    status: QuoteStatus.VALIDATED,
    contactId: 'CTC-1',
    leadId: null,
    applyTax: true,
    ...overrides,
  });

  it('accepts validated quotes of the same client', () => {
    expect(() => assertQuotesConvertible([quote(), quote()], 2)).not.toThrow();
  });

  it('refuses missing, unvalidated, unlinked or mixed quotes', () => {
    expect(() => assertQuotesConvertible([quote()], 2)).toThrow('introuvables');
    expect(() =>
      assertQuotesConvertible([quote({ status: QuoteStatus.DRAFT })], 1),
    ).toThrow('validés');
    expect(() =>
      assertQuotesConvertible([quote({ contactId: null })], 1),
    ).toThrow('Rattachez');
    expect(() =>
      assertQuotesConvertible([quote(), quote({ contactId: 'CTC-2' })], 2),
    ).toThrow('même client');
    expect(() =>
      assertQuotesConvertible([quote(), quote({ applyTax: false })], 2),
    ).toThrow('TVA');
  });
});

describe('quoteToProformaItem', () => {
  it('takes the quote unit price incl. tax as is', () => {
    expect(
      quoteToProformaItem({
        quoteNumber: 'DEV-DOU-2026-0001',
        serviceItemId: 'ITM-BOX',
        quantity: 1000,
        unitPriceTtc: new Prisma.Decimal(115),
        specValues: null,
        marginPercent: new Prisma.Decimal(15),
      }),
    ).toEqual({
      productId: 'ITM-BOX',
      quantity: 1000,
      unitPrice: 115,
      specValues: undefined,
      marginPercent: 15,
      description: 'Devis DEV-DOU-2026-0001',
    });
  });
});
