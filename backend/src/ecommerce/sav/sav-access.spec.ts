import { NotFoundException } from '@nestjs/common';
import { SavTicketStatus, UserRole } from '@prisma/client';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { SavService } from './sav.service';

const commercial: JwtUser = {
  id: 'sales-1',
  email: 'sales@test.local',
  role: UserRole.COMMERCIAL,
  activeRole: UserRole.COMMERCIAL,
  roles: [UserRole.COMMERCIAL],
  subsidiaryId: 'A',
};

function setup() {
  const prisma = {
    afterSalesTicket: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    order: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const service = new SavService(
    prisma as unknown as PrismaService,
    { log: jest.fn() } as unknown as SystemAuditService,
  );
  return { prisma, service };
}

describe('After-sales access for sales staff', () => {
  const ownOrder = expect.objectContaining({
    where: expect.objectContaining({
      order: { salesRepId: 'sales-1' },
    }) as unknown,
  }) as unknown;

  it('lists and updates only tickets of their own orders', async () => {
    const { prisma, service } = setup();
    await service.findAll(commercial);
    expect(prisma.afterSalesTicket.findMany).toHaveBeenCalledWith(ownOrder);

    await expect(
      service.advance('T', { status: SavTicketStatus.CLOSED }, commercial),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.afterSalesTicket.findFirst).toHaveBeenCalledWith(ownOrder);
  });

  it('opens a ticket only on their own order', async () => {
    const { prisma, service } = setup();
    await expect(
      service.create({ orderId: 'O', reason: 'Défaut' }, commercial),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ salesRepId: 'sales-1' }) as unknown,
      }),
    );
  });

  it('keeps the subsidiary view for the production director', async () => {
    const { prisma, service } = setup();
    await service.findAll({
      ...commercial,
      role: UserRole.PRODUCTION_DIRECTOR,
      activeRole: UserRole.PRODUCTION_DIRECTOR,
      roles: [UserRole.PRODUCTION_DIRECTOR],
    });
    expect(prisma.afterSalesTicket.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({
          order: expect.anything() as unknown,
        }) as unknown,
      }),
    );
  });
});
