import { BadRequestException, ConflictException } from '@nestjs/common';
import { CostPostKind, ItemType, Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/utils/prisma/prisma.service';
import { CostPostsService } from './cost-posts.service';

const SUBSIDIARY = 'SUB-DLA';

const post = (overrides: Record<string, unknown>) => ({
  id: 'CPS-1',
  code: null,
  label: 'Poste',
  kind: CostPostKind.FLAT,
  unitLabel: null,
  materialItemId: null,
  equipmentId: null,
  displayOrder: 0,
  isActive: true,
  materialItem: null,
  equipment: null,
  ...overrides,
});

function setup() {
  const prisma = {
    costPost: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      aggregate: jest.fn().mockResolvedValue({ _max: { displayOrder: 4 } }),
      create: jest.fn(({ data }) => Promise.resolve(data)),
      update: jest.fn(({ data }) => Promise.resolve(data)),
    },
    costPostRate: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(({ create }) => Promise.resolve(create)),
    },
    itemStock: { findMany: jest.fn().mockResolvedValue([]) },
    equipementCostConfig: { findMany: jest.fn().mockResolvedValue([]) },
    item: { findUnique: jest.fn() },
    equipment: { count: jest.fn().mockResolvedValue(1) },
  };
  const service = new CostPostsService(prisma as unknown as PrismaService);
  return { prisma, service };
}

describe('CostPostsService', () => {
  it('returns the active subsidiary rate and the reference cost of materials and machines', async () => {
    const { prisma, service } = setup();
    prisma.costPost.findMany.mockResolvedValue([
      post({ id: 'CPS-PLATE', kind: CostPostKind.PER_UNIT }),
      post({
        id: 'CPS-PAPER',
        kind: CostPostKind.MATERIAL,
        materialItemId: 'ITM-1',
      }),
      post({
        id: 'CPS-PRESS',
        kind: CostPostKind.MACHINE,
        equipmentId: 'EQP-1',
      }),
    ]);
    prisma.costPostRate.findMany.mockResolvedValue([
      { costPostId: 'CPS-PLATE', rate: new Prisma.Decimal(15000) },
    ]);
    prisma.itemStock.findMany.mockResolvedValue([
      { itemId: 'ITM-1', averageCost: new Prisma.Decimal('42.5') },
    ]);
    prisma.equipementCostConfig.findMany.mockResolvedValue([
      { equipmentId: 'EQP-1', hourlyRate: new Prisma.Decimal(8000) },
    ]);

    const views = await service.findAll(SUBSIDIARY, false);

    const [rateQuery] = prisma.costPostRate.findMany.mock.calls[0] as [
      { where: { subsidiaryId: string } },
    ];
    expect(rateQuery.where.subsidiaryId).toBe(SUBSIDIARY);
    expect(views.map((v) => [v.id, v.rate, v.referenceCost])).toEqual([
      ['CPS-PLATE', 15000, null],
      ['CPS-PAPER', null, 42.5],
      ['CPS-PRESS', null, 8000],
    ]);
  });

  it('creates a post at the end of the list and drops a link that does not match its kind', async () => {
    const { prisma, service } = setup();
    const created = await service.create({
      label: '  Pelliculage ',
      kind: CostPostKind.PER_PIECE,
      code: ' ',
      equipmentId: 'EQP-1',
    });
    expect(created).toMatchObject({
      label: 'Pelliculage',
      code: null,
      equipmentId: null,
      materialItemId: null,
      displayOrder: 5,
    });
    expect(prisma.equipment.count).not.toHaveBeenCalled();
  });

  it('requires a machine for a machine post', async () => {
    const { service } = setup();
    await expect(
      service.create({ label: 'Impression', kind: CostPostKind.MACHINE }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only accepts a stocked article as material', async () => {
    const { prisma, service } = setup();
    prisma.item.findUnique.mockResolvedValue({ type: ItemType.SERVICE });
    await expect(
      service.create({
        label: 'Papier',
        kind: CostPostKind.MATERIAL,
        materialItemId: 'ITM-SERVICE',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a code already used by another post', async () => {
    const { prisma, service } = setup();
    prisma.costPost.count.mockResolvedValue(1);
    await expect(
      service.create({
        label: 'Plaques',
        kind: CostPostKind.PER_UNIT,
        code: 'PLQ',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('stores a rate for the given subsidiary only on rated kinds', async () => {
    const { prisma, service } = setup();
    prisma.costPost.findUnique.mockResolvedValue(
      post({ kind: CostPostKind.PER_UNIT }),
    );
    await expect(
      service.setRate('CPS-1', SUBSIDIARY, { rate: 15000 }),
    ).resolves.toEqual({
      costPostId: 'CPS-1',
      subsidiaryId: SUBSIDIARY,
      rate: 15000,
    });

    prisma.costPost.findUnique.mockResolvedValue(
      post({ kind: CostPostKind.MATERIAL }),
    );
    await expect(
      service.setRate('CPS-1', SUBSIDIARY, { rate: 10 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a reorder that names unknown posts', async () => {
    const { prisma, service } = setup();
    prisma.costPost.count.mockResolvedValue(1);
    await expect(service.reorder(['CPS-1', 'CPS-X'])).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
