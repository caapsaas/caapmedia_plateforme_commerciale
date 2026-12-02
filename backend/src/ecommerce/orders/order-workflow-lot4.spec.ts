import { ConflictException } from '@nestjs/common';
import {
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
  UserRole,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import {
  demoteOrderStatusForProduction,
  nextOrderStatusForProduction,
} from './order-workflow';

describe('Order Production Workflow Extensions (Lot 4)', () => {
  const prodDirector = {
    userRole: UserRole.PRODUCTION_DIRECTOR,
    activeRole: UserRole.PRODUCTION_DIRECTOR,
    roles: [UserRole.PRODUCTION_DIRECTOR],
  };

  const baseOrder = {
    status: OrderStatus.IN_PRODUCTION,
    productionStatus: ProductionStatus.FINISHING,
    paymentStatus: PaymentStatus.PARTIALLY_PAID,
    amountPaid: new Decimal(50000),
    totalAmount: new Decimal(100000),
    isPaused: false,
  };

  it('blocks advancing stage while the order is paused', () => {
    expect(() =>
      nextOrderStatusForProduction(
        {
          ...baseOrder,
          productionStatus: ProductionStatus.PREPRESS,
          isPaused: true,
        },
        ProductionStatus.PRINTING,
        prodDirector,
      ),
    ).toThrow(ConflictException);
  });

  it('allows motivated demotion to an earlier production stage', () => {
    const next = demoteOrderStatusForProduction(
      baseOrder,
      ProductionStatus.PRINTING,
      prodDirector,
      'Défaut de couleur constaté en finition',
    );
    expect(next).toBe(OrderStatus.IN_PRODUCTION);
  });

  it('rejects demotion without a reason or to same/forward stage', () => {
    expect(() =>
      demoteOrderStatusForProduction(
        baseOrder,
        ProductionStatus.PRINTING,
        prodDirector,
        '   ',
      ),
    ).toThrow(ConflictException);

    expect(() =>
      demoteOrderStatusForProduction(
        baseOrder,
        ProductionStatus.READY_FOR_DELIVERY,
        prodDirector,
        'Test',
      ),
    ).toThrow(ConflictException);
  });
});
