import { BadRequestException, ConflictException } from '@nestjs/common';
import { TaxKind, UserRole } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { TaxRegimesService } from './tax-regimes.service';
import { resolveVat } from './tax-settings';
import { TaxesService } from './taxes.service';

const rate = (kind: TaxKind, value: string) => ({
  id: kind,
  kind,
  taxRatesName: kind,
  rate: new Decimal(value),
  isDefault: kind !== TaxKind.AIR,
});
const asUser = (role: UserRole) =>
  ({ id: 'u', roles: [role], activeRole: role, subsidiaryId: 'A' }) as JwtUser;

describe('resolveVat', () => {
  const resolve = (isEnabled: boolean | null, requested?: boolean) => {
    const findFirstOrThrow = jest
      .fn()
      .mockResolvedValue(rate(TaxKind.VAT, '0.1'));
    const client = {
      taxRate: { findFirstOrThrow },
      subsidiaryTaxSetting: {
        findUnique: jest
          .fn()
          .mockResolvedValue(isEnabled === null ? null : { isEnabled }),
      },
    } as unknown as Parameters<typeof resolveVat>[0];
    return { findFirstOrThrow, result: resolveVat(client, 'A', requested) };
  };

  it.each([
    [null, undefined, true],
    [null, false, false],
    [true, true, true],
    [false, undefined, false],
    [false, false, false],
  ])('enabled=%s requested=%s applies=%s', async (enabled, asked, applied) => {
    const vat = await resolve(enabled, asked).result;
    expect(vat.applyTax).toBe(applied);
    expect(vat.rate.toNumber()).toBe(applied ? 0.1 : 0);
  });

  it('refuses VAT explicitly requested while disabled', async () => {
    await expect(resolve(false, true).result).rejects.toThrow(
      ConflictException,
    );
  });

  it('only ever looks for a VAT rate', async () => {
    const { findFirstOrThrow, result } = resolve(null);
    await result;
    expect(findFirstOrThrow).toHaveBeenCalledWith({
      where: { kind: TaxKind.VAT, isDefault: true },
    });
  });
});

describe('TaxesService', () => {
  function setup(regime: unknown = null) {
    const prisma = {
      subsidiary: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          taxSettings: [{ kind: TaxKind.AIR, isEnabled: true }],
          taxRegimeConfig: regime,
        }),
      },
      taxRate: {
        findMany: jest.fn().mockResolvedValue([rate(TaxKind.VAT, '0.1')]),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue(rate(TaxKind.AIR, '0.02')),
        delete: jest.fn(),
      },
      order: { count: jest.fn().mockResolvedValue(0) },
      taxRegime: { count: jest.fn().mockResolvedValue(1) },
      subsidiaryTaxSetting: { upsert: jest.fn() },
    };
    return {
      prisma,
      service: new TaxesService(prisma as unknown as PrismaService),
    };
  }

  it('derives AIR from the regime and reports missing rates', async () => {
    const { service } = setup({ airTaxRate: rate(TaxKind.AIR, '0.02') });
    const settings = await service.findSettings(asUser(UserRole.COMMERCIAL));
    expect(settings).toEqual([
      { kind: 'VAT', isEnabled: true, taxName: 'VAT', rate: 0.1 },
      { kind: 'AIR', isEnabled: true, taxName: 'AIR', rate: 0.02 },
      { kind: 'VAT_WITHHOLDING', isEnabled: false, taxName: null, rate: null },
    ]);
  });

  it('has no fallback AIR rate without a regime', async () => {
    const settings = await setup().service.findSettings(asUser(UserRole.ADMIN));
    expect(settings.find((s) => s.kind === TaxKind.AIR)?.rate).toBeNull();
  });

  it.each([
    [UserRole.ADMIN, 'A'],
    [UserRole.SUPER_ADMIN, 'B'],
  ])('%s asking for B updates %s', async (role, subsidiaryId) => {
    const { prisma, service } = setup();
    await service.updateSetting(
      TaxKind.AIR,
      { isEnabled: false, subsidiaryId: 'B' },
      asUser(role),
    );
    expect(prisma.subsidiaryTaxSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { subsidiaryId_kind: { subsidiaryId, kind: TaxKind.AIR } },
      }),
    );
  });

  it('rejects a default AIR rate and deleting a used rate', async () => {
    const { prisma, service } = setup();
    await expect(
      service.create({
        taxRatesName: 'AIR',
        kind: TaxKind.AIR,
        rate: 0.02,
        isDefault: true,
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(service.remove('AIR')).rejects.toThrow(ConflictException);
    expect(prisma.taxRate.delete).not.toHaveBeenCalled();
  });
});

describe('TaxRegimesService', () => {
  function setup(used: number) {
    const update = jest.fn();
    const service = new TaxRegimesService({
      taxRegime: {
        findUnique: jest.fn().mockResolvedValue({ code: 'REEL' }),
        update,
      },
      subsidiary: { count: jest.fn().mockResolvedValue(used) },
      taxRate: {
        findUnique: jest.fn().mockResolvedValue(rate(TaxKind.VAT, '0.1')),
      },
    } as unknown as PrismaService);
    return { service, update };
  }

  it('keeps a regime active while a subsidiary uses it', async () => {
    const { service, update } = setup(1);
    await expect(service.update('REEL', { isActive: false })).rejects.toThrow(
      ConflictException,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a VAT rate as an AIR rate', async () => {
    const { service, update } = setup(0);
    await expect(
      service.update('REEL', { airTaxRateId: 'VAT' }),
    ).rejects.toThrow(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });
});
