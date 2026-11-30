import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
  TaxKind,
  UserRole,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { assertOrderTransition } from '../orders/order-workflow';
import {
  applyWithholdings,
  getNetToPay,
  resolveWithholdings,
} from './withholdings';

const both = { applyAir: true, applyVatWithholding: true };

function setup({ enabled = true, airRate = '0.05' as string | null } = {}) {
  const findUniqueOrThrow = jest.fn().mockResolvedValue({
    taxSettings: [TaxKind.AIR, TaxKind.VAT_WITHHOLDING].map((kind) => ({
      kind,
      isEnabled: enabled,
    })),
    taxRegimeConfig: {
      airTaxRate: airRate ? { rate: new Decimal(airRate) } : null,
    },
  });
  const client = {
    subsidiary: { findUniqueOrThrow },
    taxRate: {
      findFirst: jest.fn().mockResolvedValue({ rate: new Decimal(1) }),
    },
  } as unknown as Parameters<typeof resolveWithholdings>[0];
  return { client, findUniqueOrThrow };
}

describe('Withholdings', () => {
  it('computes AIR on the pre-tax amount and the withheld share of VAT', async () => {
    const rates = await resolveWithholdings(setup().client, 'A', both, true);
    const result = applyWithholdings(rates, 1000, '192.5');
    expect(result.airAmount.toNumber()).toBe(50);
    expect(result.vatWithheldAmount.toNumber()).toBe(192.5);
    expect(getNetToPay({ totalAmount: '1192.5', ...result }).toNumber()).toBe(
      950,
    );
  });

  it('is off by default', async () => {
    const { client, findUniqueOrThrow } = setup();
    const rates = await resolveWithholdings(client, 'A', {}, true);
    const result = applyWithholdings(rates, 1000, 100);
    expect(getNetToPay({ totalAmount: 1100, ...result }).toNumber()).toBe(1100);
    expect(findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('refuses withheld VAT without VAT', async () => {
    await expect(
      resolveWithholdings(setup().client, 'A', both, false),
    ).rejects.toThrow(BadRequestException);
  });

  it.each([{ enabled: false }, { airRate: null }])(
    'refuses a disabled or unconfigured tax: %j',
    async (options) => {
      await expect(
        resolveWithholdings(setup(options).client, 'A', both, true),
      ).rejects.toThrow(ConflictException);
    },
  );

  it.each([
    [950, true],
    [949, false],
  ])('closes an order paid %s of 950 net: %s', (paid, allowed) => {
    const close = expect(() =>
      assertOrderTransition(
        {
          status: OrderStatus.DELIVERED,
          productionStatus: ProductionStatus.READY_FOR_DELIVERY,
          paymentStatus: PaymentStatus.PAID,
          totalAmount: new Decimal('1192.5'),
          airAmount: new Decimal(50),
          vatWithheldAmount: new Decimal('192.5'),
          amountPaid: new Decimal(paid),
        },
        OrderStatus.COMPLETED,
        { activeRole: UserRole.ADMIN, roles: [UserRole.ADMIN] },
      ),
    );
    if (allowed) close.not.toThrow();
    else close.toThrow(ConflictException);
  });
});
