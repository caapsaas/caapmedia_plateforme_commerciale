import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { JwtUser } from '../../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../../common/utils/prisma/prisma.service';
import { ProductionWorkflowsController } from './production-workflows.controller';
import { ProductionWorkflowsService } from './production-workflows.service';

const admin: JwtUser = {
  id: 'u',
  email: 'admin@test.local',
  role: UserRole.ADMIN,
  activeRole: UserRole.ADMIN,
  roles: [UserRole.ADMIN],
  subsidiaryId: 'A',
};
const superAdmin: JwtUser = {
  ...admin,
  role: UserRole.SUPER_ADMIN,
  activeRole: UserRole.SUPER_ADMIN,
  roles: [UserRole.SUPER_ADMIN],
};
const dto = { name: 'Flyers', steps: [{ equipmentId: 'EQP-1', stepOrder: 1 }] };

function setup(machinesFound: number, owner: string | null = null) {
  const prisma = {
    equipment: { count: jest.fn().mockResolvedValue(machinesFound) },
    productionWorkflow: {
      create: jest.fn().mockResolvedValue({ id: 'W' }),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({
        id: 'W',
        subsidiaryId: owner,
        itemId: null,
        steps: [{ equipmentId: 'EQP-1' }],
      }),
    },
  };
  const service = new ProductionWorkflowsService(
    prisma as unknown as PrismaService,
  );
  return { prisma, service };
}

describe('Workflow subsidiary scope', () => {
  it('refuses machines from another subsidiary', async () => {
    const { prisma, service } = setup(0);
    await expect(service.create(dto, admin)).rejects.toThrow(ConflictException);
    expect(prisma.productionWorkflow.create).not.toHaveBeenCalled();
  });

  it('rechecks existing machines when only the subsidiary changes', async () => {
    const { prisma, service } = setup(0);
    await expect(
      service.update('W', { subsidiaryId: 'B' }, superAdmin),
    ).rejects.toThrow(ConflictException);
    expect(prisma.equipment.count).toHaveBeenCalledWith({
      where: { id: { in: ['EQP-1'] }, subsidiaryId: 'B', isActive: true },
    });
  });

  it('always creates an admin workflow in their own subsidiary', async () => {
    const { prisma, service } = setup(1);
    await service.create({ ...dto, subsidiaryId: 'B' }, admin);
    expect(prisma.productionWorkflow.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ subsidiaryId: 'A' }) as unknown,
      }),
    );
  });

  it('does not let an admin without subsidiary create a global workflow', async () => {
    await expect(
      setup(1).service.create(dto, {
        ...admin,
        subsidiaryId: undefined,
      } as unknown as JwtUser),
    ).rejects.toThrow(ForbiddenException);
  });

  it('protects global workflows from subsidiary admins', async () => {
    await expect(
      setup(1).service.update('W', { name: 'X' }, admin),
    ).rejects.toThrow(ForbiddenException);
  });

  it('ignores a foreign subsidiary in the list and hides its workflows', async () => {
    const { prisma, service } = setup(1, 'B');
    await service.findAll('B', admin);
    expect(prisma.productionWorkflow.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ subsidiaryId: null }, { subsidiaryId: 'A' }] },
      }),
    );
    await expect(service.findOne('W', admin)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('resolves with the authenticated subsidiary', async () => {
    const resolve = jest.fn();
    const controller = new ProductionWorkflowsController({
      resolve,
    } as unknown as ProductionWorkflowsService);
    await controller.resolve('ITEM', 'B', { user: admin });
    expect(resolve).toHaveBeenCalledWith('ITEM', 'A');
  });
});
