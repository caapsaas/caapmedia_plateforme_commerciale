import {
  CustomerPaymentMethod,
  DiscountType,
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { SalesService } from './sales.service';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { ProductSpecsService } from '../products/product-specs/product-specs.service';
import { OrderNotificationsService } from '../../notifications/order-notifications.service';
import { OrderLineCostingService } from '../../crm/quotes/order-line-costing.service';

// Aucune ligne à postes de coût dans ces scénarios.
const noCosting = {
  cost: (lines: unknown[]) => Promise.resolve(lines.map(() => null)),
} as unknown as OrderLineCostingService;

describe('Direct sales amounts', () => {
  it.each([
    [undefined, 0],
    [0, 0],
    [125.5, 0],
    [0, 10],
  ])(
    'assembly fee %s with a %s%% global discount reaches every amount',
    async (assemblyPrice, globalDiscount) => {
      const tx = {
        subsidiaryTaxSetting: { findUnique: jest.fn().mockResolvedValue(null) },
        commercialParams: { findFirst: jest.fn().mockResolvedValue(null) },
        treasuryAccount: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findUniqueOrThrow: jest
            .fn()
            .mockResolvedValue({ balance: new Decimal(500) }),
        },
        financialTransaction: { create: jest.fn() },
        item: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ id: 'service', name: 'Service' }]),
        },
        taxRate: {
          findFirstOrThrow: jest
            .fn()
            .mockResolvedValue({ id: 'tax', rate: new Decimal('0.1925') }),
        },
        contact: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'customer', contactName: 'Client' }),
        },
        order: {
          create: jest.fn().mockResolvedValue({
            id: 'order',
            orderItems: [{ id: 'order-item-1' }],
          }),
        },
        sale: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      };
      const prisma = {
        $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
          callback(tx),
        ),
      };
      const specs = {
        getFormDefinition: jest.fn().mockResolvedValue({ groups: [] }),
        validateAgainstDefinition: jest.fn(),
      };
      const service = new SalesService(
        prisma as unknown as PrismaService,
        specs as unknown as ProductSpecsService,
        {
          created: jest.fn(),
          paymentReceived: jest.fn(),
        } as unknown as OrderNotificationsService,
        noCosting,
      );
      await service.createDirectSale(
        {
          customerId: 'customer',
          paymentMethod: CustomerPaymentMethod.CASH,
          cashRegisterId: 'register',
          globalDiscount,
          globalDiscountType: DiscountType.PERCENT,
          items: [
            {
              productId: 'service',
              productName: 'Service',
              quantity: 3,
              unitPrice: 100,
              discount: 10,
              assemblyPrice,
            },
          ],
        },
        { id: 'staff', subsidiaryId: 'branch' },
      );
      const lineTotal = new Decimal(290).add(assemblyPrice ?? 0);
      const subtotal = lineTotal.mul(100 - globalDiscount).div(100);
      const total = subtotal.mul('1.1925');
      expect(tx.order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            subsidiaryId: 'branch',
            subtotal,
            status: OrderStatus.PENDING_VALIDATION,
            productionStatus: ProductionStatus.PREPRESS,
            paymentStatus: PaymentStatus.PAID,
            totalAmount: total,
            orderItems: {
              create: [
                expect.objectContaining({
                  assemblyPrice:
                    assemblyPrice == null ? null : new Decimal(assemblyPrice),
                  total: lineTotal,
                }) as unknown,
              ],
            },
          }) as unknown,
        }),
      );
      expect(tx.sale.createMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ totalPrice: total }) as unknown],
      });
      expect(tx.financialTransaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ amount: total }) as unknown,
      });
    },
  );
});
