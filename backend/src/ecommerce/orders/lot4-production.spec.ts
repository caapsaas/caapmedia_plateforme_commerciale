import { ConflictException } from '@nestjs/common';
import {
  EquipmentStatus,
  OrderStatus,
  PaymentStatus,
  ProductionPauseReason,
  ProductionStatus,
  UserRole,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import {
  demoteOrderStatusForProduction,
  nextOrderStatusForProduction,
} from './order-workflow';

describe('Lot 4 Production Workflow Extensions (Demotion & Pause)', () => {
  const prodDirector = {
    id: 'dir-1',
    userRole: UserRole.PRODUCTION_DIRECTOR,
    activeRole: UserRole.PRODUCTION_DIRECTOR,
    roles: [UserRole.PRODUCTION_DIRECTOR],
  };

  const baseOrder = {
    status: OrderStatus.IN_PRODUCTION,
    productionStatus: ProductionStatus.FINISHING,
    paymentStatus: PaymentStatus.PARTIALLY_PAID,
    amountPaid: new Decimal(10000),
    totalAmount: new Decimal(50000),
    isPaused: false,
  };

  it('blocks advancing stage when order is paused', () => {
    expect(() =>
      nextOrderStatusForProduction(
        { ...baseOrder, isPaused: true },
        ProductionStatus.READY_FOR_DELIVERY,
        prodDirector,
      ),
    ).toThrow(ConflictException);
  });

  it('allows motivated demotion (e.g. FINISHING -> PRINTING) and rejects missing reason or forward step', () => {
    const next = demoteOrderStatusForProduction(
      baseOrder,
      ProductionStatus.PRINTING,
      prodDirector,
      'Défaut colorimétrie — réimpression nécessaire',
    );
    expect(next).toBe(OrderStatus.IN_PRODUCTION);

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
        'Tentative avance déguisée',
      ),
    ).toThrow(ConflictException);
  });

  it('allows demoting READY_FOR_DELIVERY back to FINISHING into IN_PRODUCTION', () => {
    const next = demoteOrderStatusForProduction(
      {
        ...baseOrder,
        status: OrderStatus.PENDING_DELIVERY,
        productionStatus: ProductionStatus.READY_FOR_DELIVERY,
      },
      ProductionStatus.FINISHING,
      prodDirector,
      'Relaminage demandé avant livraison',
    );
    expect(next).toBe(OrderStatus.IN_PRODUCTION);
  });

  it('keeps pause and equipment enums aligned', () => {
    expect(ProductionPauseReason.MACHINE_BREAKDOWN).toBe('MACHINE_BREAKDOWN');
    expect(EquipmentStatus.OUT_OF_SERVICE).toBe('OUT_OF_SERVICE');
  });
});
