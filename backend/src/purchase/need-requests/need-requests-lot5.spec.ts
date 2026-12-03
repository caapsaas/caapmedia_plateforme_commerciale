import {
  ExpenseCategory,
  ExpenseStatus,
  ItemType,
  NeedRequestStatus,
  UserRole,
} from '@prisma/client';
import { AccountingOutboxService } from '../../accounting/outbox/accounting-outbox.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { NeedRequestsService } from './need-requests.service';

describe('NeedRequestsService (Lot 5 — Convert to Expense & Purchase Order)', () => {
  const daf: JwtUser = {
    id: 'u-daf',
    email: 'daf@caap.cm',
    role: UserRole.FINANCIAL_DIRECTOR,
    activeRole: UserRole.FINANCIAL_DIRECTOR,
    roles: [UserRole.FINANCIAL_DIRECTOR],
    subsidiaryId: 'sub-1',
  };

  const achats: JwtUser = {
    ...daf,
    id: 'u-achats',
    email: 'achats@caap.cm',
    role: UserRole.PURCHASING_MANAGER,
    activeRole: UserRole.PURCHASING_MANAGER,
    roles: [UserRole.PURCHASING_MANAGER],
  };

  const notifications = {
    createNotification: jest.fn().mockResolvedValue({ id: 'not-1' }),
    publish: jest.fn(),
  };

  it('converts an APPROVED NeedRequest into an APPROVED ExpenseRecord', async () => {
    const tx = {
      needRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'NR-1',
          title: 'Encre urgente',
          description: 'Achat encre solvant',
          estimatedBudget: 45000,
          status: NeedRequestStatus.APPROVED,
          subsidiaryId: 'sub-1',
          requesterId: 'u-com',
          payment: null,
          expenseRecordId: null,
          purchaseOrder: null,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'NR-1',
          status: NeedRequestStatus.CONVERTED_TO_EXPENSE,
          expenseRecordId: 'EXP-1',
        }),
      },
      expenseRecord: {
        create: jest.fn().mockResolvedValue({ id: 'EXP-1', amount: 45000 }),
      },
    };
    const prisma = {
      $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const service = new NeedRequestsService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
      { enqueue: jest.fn() } as unknown as AccountingOutboxService,
    );

    const res = await service.convertToExpense(daf, 'NR-1', {
      category: ExpenseCategory.SUPPLIES,
    });
    expect(res.status).toBe(NeedRequestStatus.CONVERTED_TO_EXPENSE);
    expect(tx.expenseRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 45000,
          status: ExpenseStatus.APPROVED,
          category: ExpenseCategory.SUPPLIES,
        }),
      }),
    );
  });

  it('converts an APPROVED NeedRequest into a PurchaseOrder linked via needRequestId', async () => {
    const tx = {
      needRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'NR-2',
          title: 'Rouleaux vinyle',
          description: 'Stock chantier',
          estimatedBudget: 120000,
          status: NeedRequestStatus.APPROVED,
          subsidiaryId: 'sub-1',
          requesterId: 'u-com',
          payment: null,
          expenseRecordId: null,
          purchaseOrder: null,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'NR-2',
          status: NeedRequestStatus.CONVERTED_TO_PO,
          purchaseOrder: { id: 'PO-99', totalAmount: 100000 },
        }),
      },
      supplier: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'SUP-1',
          supplierName: 'Fournisseur Vinyle',
          subsidiaryId: 'sub-1',
        }),
      },
      item: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'PRD-1', name: 'Vinyle M1', type: ItemType.STOCK_PRODUCT },
          ]),
      },
      purchaseOrder: {
        create: jest.fn().mockResolvedValue({ id: 'PO-99' }),
      },
      supplierDebt: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const service = new NeedRequestsService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
      { enqueue: jest.fn() } as unknown as AccountingOutboxService,
    );

    const res = await service.convertToPurchaseOrder(achats, 'NR-2', {
      supplierId: 'SUP-1',
      expectedDeliveryDate: '2026-12-15',
      items: [{ productId: 'PRD-1', quantity: 10, purchasePrice: 10000 }],
    });

    expect(res.status).toBe(NeedRequestStatus.CONVERTED_TO_PO);
    expect(tx.purchaseOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          needRequestId: 'NR-2',
          supplierId: 'SUP-1',
        }),
      }),
    );
    expect(tx.supplierDebt.create).toHaveBeenCalled();
  });
});
