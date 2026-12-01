import { ForbiddenException } from '@nestjs/common';
import { ItemType, UserRole } from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { ProductImageStorage } from './product-image-storage';
import { ProductsService } from './products.service';

const staff = (role: UserRole, subsidiaryId = 'douala') =>
  ({ id: 'u', role, roles: [role], activeRole: role, subsidiaryId }) as JwtUser;

describe('Pricing tier subsidiary scope', () => {
  function setup() {
    const productPricingTier = {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    };
    const prisma = {
      item: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'service', type: ItemType.SERVICE }),
      },
      productPricingTier,
      $transaction: jest.fn((run: (tx: unknown) => unknown) =>
        run({ productPricingTier }),
      ),
    };
    const service = new ProductsService(
      prisma as unknown as PrismaService,
      {} as ProductImageStorage,
    );
    return { productPricingTier, service };
  }

  it.each([
    [UserRole.COMMERCIAL, 'kribi', 'douala'],
    [UserRole.ADMIN, null, 'douala'],
    [UserRole.SUPER_ADMIN, 'kribi', 'kribi'],
    [UserRole.SUPER_ADMIN, null, null],
  ])('%s requesting %s writes to %s', async (role, requested, expected) => {
    const { productPricingTier, service } = setup();
    await service.replacePricingTiers(
      'service',
      [],
      staff(role),
      requested as string | null,
    );
    expect(productPricingTier.deleteMany).toHaveBeenCalledWith({
      where: { itemId: 'service', subsidiaryId: expected },
    });
  });

  it('ignores another subsidiary when staff read tiers', async () => {
    const { productPricingTier, service } = setup();
    await service.getPricingTiers(
      'service',
      staff(UserRole.COMMERCIAL),
      'kribi',
    );
    expect(productPricingTier.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ subsidiaryId: 'douala' }, { subsidiaryId: null }],
        }) as unknown,
      }),
    );
  });

  it('rejects staff without a subsidiary', async () => {
    const { service } = setup();
    await expect(
      service.getPricingTiers('service', staff(UserRole.ADMIN, '')),
    ).rejects.toThrow(ForbiddenException);
  });
});
