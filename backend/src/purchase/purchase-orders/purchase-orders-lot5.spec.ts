import { ConflictException } from '@nestjs/common';
import {
  DebtStatus,
  PaymentStatus,
  PurchaseNonConformityAction,
  PurchaseNonConformityIssue,
  PurchaseOrderStatus,
  User,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { PurchaseOrdersService } from './purchase-orders.service';
import { AccountingOutboxService } from 'src/accounting/outbox/accounting-outbox.service';

const outbox = { enqueue: jest.fn() };

describe('PurchaseOrdersService (Lot 5 — CMP, Non-Conformities & Close Remainder)', () => {
  const user = {
    id: 'u-achats',
    email: 'achats@caap.cm',
    subsidiaryId: 'sub-1',
    userRole: UserRole.PURCHASING_MANAGER,
    activeRole: UserRole.PURCHASING_MANAGER,
    roles: [UserRole.PURCHASING_MANAGER],
  } as unknown as User;

  it('records non-conformities with optional supplier credit note and updates CMP only on accepted qty', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ userName: 'Paul Achats' }),
      },
      purchaseOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'PO-1',
          subsidiaryId: 'sub-1',
          supplierName: 'Fournisseur Test',
          status: PurchaseOrderStatus.ORDERED,
          purchaseOrderItems: [
            {
              id: 'POI-1',
              productId: 'PRD-1',
              productName: 'Vinyle',
              quantity: 10,
              quantityReceived: 0,
              quantityReturned: 0,
              purchasePrice: 5000,
              purchaseUnitId: null,
            },
          ],
          supplierDebts: [{ id: 'DEB-1', status: DebtStatus.A_PAYER }],
        }),
        update: jest.fn().mockResolvedValue({
          id: 'PO-1',
          totalAmount: 50000,
          amountPaid: 0,
          status: PurchaseOrderStatus.PARTIALLY_RECEIVED,
          purchaseOrderItems: [],
          purchaseOrderHistory: [],
          supplierDebts: [],
        }),
      },
      purchaseOrderItem: {
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'POI-1',
            quantity: 10,
            quantityReceived: 8,
            quantityReturned: 2,
          },
        ]),
      },
      itemStock: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ stock: 2, averageCost: 4000 }),
        upsert: jest.fn(),
      },
      stockMovement: { create: jest.fn() },
      supplierCreditNote: {
        create: jest.fn().mockResolvedValue({ id: 'SCN-1' }),
      },
      purchaseNonConformity: { create: jest.fn() },
      purchaseOrderHistory: { create: jest.fn() },
    };

    const prisma = {
      $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const service = new PurchaseOrdersService(
      prisma as unknown as PrismaService,
      outbox as unknown as AccountingOutboxService,
    );

    const res = await service.receiveItems(
      'PO-1',
      {
        items: [{ purchaseOrderItemId: 'POI-1', quantityReceived: 8 }],
        nonConformities: [
          {
            purchaseOrderItemId: 'POI-1',
            quantityRejected: 2,
            issueType: PurchaseNonConformityIssue.DAMAGED,
            reason: 'Rouleaux déchirés à la livraison',
            actionTaken: PurchaseNonConformityAction.CREDIT_NOTE_REQUESTED,
            createCreditNote: true,
          },
        ],
      },
      user,
    );

    expect(res.status).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED);
    // CMP = (2*4000 + 8*5000) / 10 = 4800 FCFA
    expect(tx.itemStock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          stock: 10,
          averageCost: 4800,
          lastPurchasePrice: 5000,
          totalValue: 48000,
        }),
      }),
    );
    expect(tx.supplierCreditNote.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 10000,
          supplierDebtId: 'DEB-1',
        }),
      }),
    );
    expect(tx.purchaseNonConformity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          supplierCreditNoteId: 'SCN-1',
          quantityRejected: 2,
        }),
      }),
    );
  });

  it('closes remainder on PARTIALLY_RECEIVED order and adjusts totalAmount + supplierDebt', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ userName: 'Paul Achats' }),
      },
      purchaseOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'PO-2',
          subsidiaryId: 'sub-1',
          status: PurchaseOrderStatus.PARTIALLY_RECEIVED,
          amountPaid: 10000,
          purchaseOrderItems: [
            {
              id: 'POI-2',
              quantity: 10,
              quantityReceived: 6,
              purchasePrice: 5000,
            },
          ],
          supplierDebts: [
            { id: 'DEB-2', status: DebtStatus.PARTIELLEMENT_PAYE },
          ],
        }),
        update: jest.fn().mockResolvedValue({
          id: 'PO-2',
          totalAmount: 30000,
          amountPaid: 10000,
          status: PurchaseOrderStatus.CLOSED,
          paymentStatus: PaymentStatus.PARTIALLY_PAID,
          purchaseOrderItems: [],
          purchaseOrderHistory: [],
          supplierDebts: [],
        }),
      },
      supplierDebt: { update: jest.fn() },
      purchaseOrderHistory: { create: jest.fn() },
    };

    const prisma = {
      $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const service = new PurchaseOrdersService(
      prisma as unknown as PrismaService,
      outbox as unknown as AccountingOutboxService,
    );

    const closed = await service.closeRemainder(
      'PO-2',
      { reason: 'Fournisseur en rupture définitive sur le reliquat' },
      user,
    );

    expect(closed.status).toBe(PurchaseOrderStatus.CLOSED);
    expect(tx.supplierDebt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'DEB-2' },
        data: expect.objectContaining({
          status: DebtStatus.PARTIELLEMENT_PAYE,
        }),
      }),
    );

    tx.purchaseOrder.findUnique.mockResolvedValueOnce({
      id: 'PO-2',
      subsidiaryId: 'sub-1',
      status: PurchaseOrderStatus.CLOSED,
      purchaseOrderItems: [],
      supplierDebts: [],
    });
    await expect(
      service.closeRemainder('PO-2', { reason: 'Double clôture' }, user),
    ).rejects.toThrow(ConflictException);
  });
});
