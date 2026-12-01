import { ConflictException } from '@nestjs/common';
import {
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
  UserRole,
} from '@prisma/client';
import {
  demoteOrderStatusForProduction,
  nextOrderStatusForProduction,
} from './order-workflow';

describe('Lot 4 Production Pause & Motivated Demotion Workflow', () => {
  const director = {
    userRole: UserRole.PRODUCTION_DIRECTOR,
    activeRole: UserRole.PRODUCTION_DIRECTOR,
    roles: [UserRole.PRODUCTION_DIRECTOR],
  };

  const baseOrder = {
    status: OrderStatus.IN_PRODUCTION,
    productionStatus: ProductionStatus.FINISHING,
    paymentStatus: PaymentStatus.PARTIALLY_PAID,
    amountPaid: 50000 as never,
    totalAmount: 100000 as never,
    isPaused: false,
  };

  it('blocks step advance and demotion while order is paused', () => {
    const paused = { ...baseOrder, isPaused: true };
    expect(() =>
      nextOrderStatusForProduction(
        paused,
        ProductionStatus.READY_FOR_DELIVERY,
        director,
      ),
    ).toThrow(ConflictException);

    expect(() =>
      demoteOrderStatusForProduction(
        paused,
        ProductionStatus.PRINTING,
        director,
        'Reprise impression',
      ),
    ).toThrow(ConflictException);
  });

  it('allows motivated backward step transition and rejects missing reason or non-backward stage', () => {
    expect(
      demoteOrderStatusForProduction(
        baseOrder,
        ProductionStatus.PRINTING,
        director,
        'Erreur calage couleur à réimprimer',
      ),
    ).toBe(OrderStatus.IN_PRODUCTION);

    expect(
      demoteOrderStatusForProduction(
        {
          ...baseOrder,
          status: OrderStatus.PENDING_DELIVERY,
          productionStatus: ProductionStatus.READY_FOR_DELIVERY,
        },
        ProductionStatus.FINISHING,
        director,
        'Finition complémentaire demandée',
      ),
    ).toBe(OrderStatus.IN_PRODUCTION);

    expect(() =>
      demoteOrderStatusForProduction(
        baseOrder,
        ProductionStatus.PRINTING,
        director,
        '   ',
      ),
    ).toThrow(ConflictException);

    expect(() =>
      demoteOrderStatusForProduction(
        baseOrder,
        ProductionStatus.READY_FOR_DELIVERY,
        director,
        'Avance illégale',
      ),
    ).toThrow(ConflictException);
  });
});
