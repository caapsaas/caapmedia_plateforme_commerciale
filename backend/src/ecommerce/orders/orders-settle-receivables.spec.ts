import { ForbiddenException } from '@nestjs/common';
import {
  AccountType,
  CustomerPaymentMethod,
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
  UserRole,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { OrdersService } from './orders.service';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { ProductSpecsService } from '../products/product-specs/product-specs.service';
import { OrderNotificationsService } from '../../notifications/order-notifications.service';
import { EntriesService } from '../../accounting/entries/entries.service';
import { AccountingOutboxService } from '../../accounting/outbox/accounting-outbox.service';
import { OrderLineCostingService } from '../../crm/quotes/order-line-costing.service';

// Aucune ligne à postes de coût dans ces scénarios.
const noCosting = {
  cost: (lines: unknown[]) => Promise.resolve(lines.map(() => null)),
} as unknown as OrderLineCostingService;

describe('OrdersService.settleReceivables', () => {
  const user = {
    id: 'cashier-1',
    subsidiaryId: 'branch-1',
    activeRole: UserRole.CAISSIER,
  };

  function makeOrderRecord(id: string, total: number, amountPaid = 0) {
    return {
      id,
      subsidiaryId: 'branch-1',
      status: OrderStatus.IN_PRODUCTION,
      productionStatus: ProductionStatus.PREPRESS,
      paymentStatus:
        amountPaid > 0 ? PaymentStatus.PARTIALLY_PAID : PaymentStatus.UNPAID,
      paymentMethod: CustomerPaymentMethod.CUSTOMER_CREDIT,
      customerId: 'cust-1',
      customerName: 'Acme SARL',
      salesRepId: 'sales-1',
      orderDate: new Date('2026-11-30T10:00:00Z'),
      subtotal: new Decimal(total),
      taxAmount: new Decimal(0),
      totalAmount: new Decimal(total),
      amountPaid: new Decimal(amountPaid),
      taxRateValue: new Decimal(0),
      applyTax: false,
      applyAir: false,
      airRate: new Decimal(0),
      airAmount: new Decimal(0),
      applyVatWithholding: false,
      vatWithholdingRate: new Decimal(0),
      vatWithheldAmount: new Decimal(0),
      orderItems: [
        {
          id: `${id}-item-1`,
          productId: 'prod-1',
          quantity: 1,
          unitPrice: new Decimal(total),
          discount: new Decimal(0),
          total: new Decimal(total),
          product: { id: 'prod-1', name: 'Flyers' },
        },
      ],
      customer: {
        id: 'cust-1',
        contactName: 'Acme SARL',
        company: 'Acme',
        email: 'acme@example.com',
        phone: '690000000',
        address: 'Douala',
        subsidiaryId: 'branch-1',
      },
      salesRep: {
        id: 'sales-1',
        userName: 'Alice',
        email: 'alice@example.com',
        subsidiaryId: 'branch-1',
      },
      customerCreditNotes: [],
    };
  }

  it('rejects calls without subsidiaryId', async () => {
    const service = new OrdersService(
      {} as PrismaService,
      {} as ProductSpecsService,
      {} as OrderNotificationsService,
      {} as EntriesService,
      noCosting,
    );

    await expect(
      service.settleReceivables(
        {
          paymentMethod: CustomerPaymentMethod.CASH,
          cashRegisterId: 'CR-1',
          allocations: [{ orderId: 'ORD-1', amount: 1000 }],
        },
        { id: 'cashier-1', activeRole: UserRole.CAISSIER },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('settles multiple receivables sequentially in cash, creates sales & outbox income, and returns invoices', async () => {
    const orders: Record<string, ReturnType<typeof makeOrderRecord>> = {
      'ORD-1': makeOrderRecord('ORD-1', 10000, 0),
      'ORD-2': makeOrderRecord('ORD-2', 5000, 2000),
    };

    const tx = {
      order: {
        findUnique: jest.fn(({ where }) => Promise.resolve(orders[where.id])),
        findUniqueOrThrow: jest.fn(({ where }) =>
          Promise.resolve(orders[where.id]),
        ),
        updateMany: jest.fn(({ where, data }) => {
          const rec = orders[where.id];
          rec.amountPaid = data.amountPaid;
          rec.paymentStatus = data.paymentStatus;
          rec.paymentMethod = data.paymentMethod;
          return Promise.resolve({ count: 1 });
        }),
      },
      customerCreditNote: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalCredit: null } }),
      },
      treasuryAccount: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({ balance: new Decimal(15000) }),
      },
      financialTransaction: {
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: `TRX-${data.relatedDocumentId}`,
          ...data,
        })),
        update: jest.fn().mockImplementation(async ({ where, data }) => ({
          id: where.id,
          ...data,
        })),
      },
      subsidiary: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'SUB-1',
          code: 'DOU',
          subsidiaryName: 'Douala',
        }),
      },
      fiscalDocumentSequence: {
        upsert: jest
          .fn()
          .mockResolvedValueOnce({ lastSequence: 1 })
          .mockResolvedValueOnce({ lastSequence: 2 }),
      },
      sale: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };

    const prisma = {
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)),
      customerInvoice: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'FAC-1',
            invoiceNumber: 'FAC-DLA-2026-000001',
            orderId: 'ORD-1',
          },
        ]),
      },
    };

    const paymentReceived = jest.fn().mockResolvedValue(undefined);
    const outboxEnqueue = jest.fn().mockResolvedValue({ id: 'OBX-1' });

    const service = new OrdersService(
      prisma as unknown as PrismaService,
      {} as ProductSpecsService,
      { paymentReceived } as unknown as OrderNotificationsService,
      {} as EntriesService,
      noCosting,
      { enqueue: outboxEnqueue } as unknown as AccountingOutboxService,
    );

    const result = await service.settleReceivables(
      {
        paymentMethod: CustomerPaymentMethod.CASH,
        cashRegisterId: 'CR-1',
        allocations: [
          { orderId: 'ORD-1', amount: 10000 },
          { orderId: 'ORD-2', amount: 3000 },
        ],
      },
      user,
    );

    expect(result.settledCount).toBe(2);
    expect(result.totalSettled).toBe(13000);
    expect(result.invoices).toHaveLength(1);
    expect(tx.financialTransaction.create).toHaveBeenCalledTimes(2);
    // Chaque encaissement reçoit un numéro de reçu définitif et distinct.
    const year = new Intl.DateTimeFormat('en', {
      year: 'numeric',
      timeZone: 'Africa/Douala',
    }).format(new Date());
    expect(
      tx.financialTransaction.update.mock.calls.map(
        ([arg]) => arg.data.receiptNumber,
      ),
    ).toEqual([`RC-DOU-${year}-000001`, `RC-DOU-${year}-000002`]);
    expect(outboxEnqueue).toHaveBeenCalledTimes(2);
    expect(outboxEnqueue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: 'TREASURY_INCOME',
        subsidiaryId: 'branch-1',
        payload: expect.objectContaining({
          accountType: AccountType.CASH_REGISTER,
        }),
      }),
    );
    expect(paymentReceived).toHaveBeenCalledTimes(2);
    expect(tx.sale.createMany).toHaveBeenCalledTimes(2);
  });
});
