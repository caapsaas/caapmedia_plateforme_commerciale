import { BadRequestException, ConflictException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { MaintenanceRecordService } from './maintenance_record.service';

const user = {
  id: 'u',
  email: 'u@example.test',
  activeRole: UserRole.ADMIN,
  roles: [UserRole.ADMIN],
  subsidiaryId: 'A',
} as JwtUser;

function setup(links: Record<string, string> = {}, attached = 1) {
  const prisma = {
    maintenanceRecord: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'T',
        subsidiaryId: 'A',
        equipmentId: 'EQP-1',
        equipment: { equipmentName: 'Presse', subsidiaryId: 'A' },
        maintenanceCost: 5000,
        expenseRecordId: null,
        needRequestId: null,
        ...links,
      }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'T' }),
      updateMany: jest.fn().mockResolvedValue({ count: attached }),
      update: jest.fn(),
      delete: jest.fn(),
    },
    equipment: {
      findUnique: jest.fn().mockResolvedValue({ subsidiaryId: 'B' }),
    },
    expenseRecord: { create: jest.fn().mockResolvedValue({ id: 'E' }) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
    run(prisma),
  );
  const service = new MaintenanceRecordService(
    prisma as unknown as PrismaService,
  );
  return { prisma, service };
}

describe('Maintenance ticket safeguards', () => {
  it('refuses a machine from another subsidiary', async () => {
    const { prisma, service } = setup();
    await expect(
      service.update('T', { equipmentId: 'EQP-B' }, user),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.maintenanceRecord.update).not.toHaveBeenCalled();
  });

  it.each([{ expenseRecordId: 'E' }, { needRequestId: 'N' }])(
    'neither deletes nor links again a ticket with %j',
    async (links) => {
      const { prisma, service } = setup(links);
      await expect(service.remove('T', user)).rejects.toThrow(
        ConflictException,
      );
      await expect(
        service.linkFinance('T', { kind: 'EXPENSE' }, user),
      ).rejects.toThrow(ConflictException);
      expect(prisma.maintenanceRecord.delete).not.toHaveBeenCalled();
      expect(prisma.expenseRecord.create).not.toHaveBeenCalled();
    },
  );

  it('links once, and fails the transaction when another request wins', async () => {
    await expect(
      setup().service.linkFinance('T', { kind: 'EXPENSE' }, user),
    ).resolves.toEqual({ id: 'T' });
    await expect(
      setup({}, 0).service.linkFinance('T', { kind: 'EXPENSE' }, user),
    ).rejects.toThrow(ConflictException);
  });
});
