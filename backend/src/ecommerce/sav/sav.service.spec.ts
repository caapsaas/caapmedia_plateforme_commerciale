import { ConflictException } from '@nestjs/common';
import {
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
  SavIssueType,
  SavResolutionType,
  SavTicketStatus,
  UserRole,
} from '@prisma/client';
import { SystemAuditService as AuditSvc } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { SavService } from './sav.service';

describe('SavService (Lot 4 — SAV & Réimpression)', () => {
  const user: JwtUser = {
    id: 'u-dir',
    email: 'dir@caap.cm',
    role: UserRole.PRODUCTION_DIRECTOR,
    activeRole: UserRole.PRODUCTION_DIRECTOR,
    roles: [UserRole.PRODUCTION_DIRECTOR],
    subsidiaryId: 'sub-1',
  };

  it('rejects opening SAV ticket for orders still in production', async () => {
    const prismaMock = {
      order: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ORD-1',
          subsidiaryId: 'sub-1',
          status: OrderStatus.IN_PRODUCTION,
          productionStatus: ProductionStatus.PRINTING,
          paymentStatus: PaymentStatus.PARTIALLY_PAID,
        }),
      },
    };
    const service = new SavService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditSvc,
    );

    await expect(
      service.create(
        {
          orderId: 'ORD-1',
          issueType: SavIssueType.PRINT_DEFECT,
          reason: 'Bavure encre',
        },
        user,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects a ticket only through the dedicated reject action', async () => {
    const service = new SavService(
      {
        afterSalesTicket: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'SAV-1',
            status: SavTicketStatus.OPEN,
          }),
        },
      } as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditSvc,
    );
    await expect(
      service.advance('SAV-1', { status: SavTicketStatus.REJECTED }, user),
    ).rejects.toThrow(ConflictException);
  });

  it('creates numbered SAV ticket on DELIVERED order and closes back cleanly', async () => {
    const txMock = {
      subsidiary: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ code: 'DLA', subsidiaryName: 'Douala' }),
      },
      afterSalesTicket: {
        create: jest.fn().mockResolvedValue({
          id: 'SAV-1',
          ticketNumber: 'SAV-DLA-2026-0007',
          orderId: 'ORD-1',
          subsidiaryId: 'sub-1',
          status: SavTicketStatus.OPEN,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'SAV-1',
          ticketNumber: 'SAV-DLA-2026-0007',
          orderId: 'ORD-1',
          subsidiaryId: 'sub-1',
          status: SavTicketStatus.CLOSED,
        }),
        count: jest.fn(({ where }: { where?: { orderId?: string } }) =>
          Promise.resolve(where?.orderId ? 0 : 6),
        ),
      },
      order: {
        update: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({
          status: OrderStatus.SAV,
          paymentStatus: PaymentStatus.PAID,
        }),
      },
      orderProductionHistory: { create: jest.fn() },
      recordSequence: {
        upsert: jest.fn().mockResolvedValue({ lastSequence: 7 }),
      },
    };

    const prismaMock = {
      order: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ORD-1',
          subsidiaryId: 'sub-1',
          status: OrderStatus.DELIVERED,
          productionStatus: ProductionStatus.READY_FOR_DELIVERY,
          paymentStatus: PaymentStatus.PAID,
          customerName: 'Client A',
          salesRepId: 'u-com',
        }),
      },
      afterSalesTicket: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'SAV-1',
            ticketNumber: 'SAV-DLA-2026-0007',
            orderId: 'ORD-1',
            subsidiaryId: 'sub-1',
            status: SavTicketStatus.IN_REPRINT,
            reprintProductionStatus: ProductionStatus.PRINTING,
            notes: null,
            resolvedAt: null,
          })
          .mockResolvedValueOnce({
            id: 'SAV-1',
            ticketNumber: 'SAV-DLA-2026-0007',
            orderId: 'ORD-1',
            subsidiaryId: 'sub-1',
            status: SavTicketStatus.READY_FOR_DELIVERY,
            reprintProductionStatus: ProductionStatus.READY_FOR_DELIVERY,
            notes: null,
            resolvedAt: null,
          }),
      },
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(txMock)),
    };

    const service = new SavService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditSvc,
    );

    const created = await service.create(
      {
        orderId: 'ORD-1',
        issueType: SavIssueType.PRINT_DEFECT,
        resolutionType: SavResolutionType.FREE_REPRINT,
        reason: 'Bande abîmée au transport',
      },
      user,
    );
    expect(created.ticketNumber).toBe('SAV-DLA-2026-0007');
    expect(txMock.order.update).toHaveBeenCalledWith({
      where: { id: 'ORD-1' },
      data: { status: OrderStatus.SAV },
    });

    await service.advance(
      'SAV-1',
      { status: SavTicketStatus.READY_FOR_DELIVERY },
      user,
    );

    await service.advance('SAV-1', { status: SavTicketStatus.CLOSED }, user);
    expect(txMock.order.update).toHaveBeenLastCalledWith({
      where: { id: 'ORD-1' },
      data: { status: OrderStatus.COMPLETED },
    });
  });
});
