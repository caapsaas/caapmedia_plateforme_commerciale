/* eslint-disable @typescript-eslint/unbound-method -- The guard reads handler metadata. */
import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BatStatus, MarginApprovalStatus, UserRole } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { RoleGuard } from '../../common/auth/role/role.guard';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import {
  assertBatValidated,
  assertReadyForProduction,
  buildOrderControls,
  parseProductionSteps,
  resolveProductionCost,
} from './order-controls';
import { OrderControlsController } from './order-controls.controller';
import { OrderControlsService } from './order-controls.service';

const d = (value: number) => new Decimal(value);
const rules = {
  minMarginPercent: d(20),
  maxMarginPercent: d(100),
  enforceMarginBlock: true,
  depositEnabled: true,
  defaultDepositPercent: d(50),
  productionSlaHours: 72,
};
const line = (total: number, cost: number) => ({
  total: d(total),
  productionCost: d(cost),
});

describe('buildOrderControls', () => {
  const build = (
    subtotal: number,
    lines: ReturnType<typeof line>[],
    override: Partial<typeof rules> = {},
  ) =>
    buildOrderControls(
      { ...rules, ...override },
      { subtotal: d(subtotal), totalAmount: d(subtotal), lines },
      new Date('2026-12-01T00:00:00Z'),
    );

  it('requires the deposit and computes the delivery date', () => {
    const controls = build(1500, [line(1500, 1000)]);
    expect(controls.requiredDepositAmount.toNumber()).toBe(750);
    expect(controls.promisedDeliveryDate).toEqual(
      new Date('2026-12-04T00:00:00Z'),
    );
    expect(controls.marginStatus).toBe(MarginApprovalStatus.OK);
  });

  it('does not let a profitable line hide a loss-making one', () => {
    const controls = build(3900, [line(3000, 1000), line(900, 1000)]);
    expect(controls.marginStatus).toBe(MarginApprovalStatus.PENDING_APPROVAL);
    expect(controls.marginAlertOverMax).toBe(true);
  });

  it('counts the global discount against the margin', () => {
    expect(build(1100, [line(1500, 1000)]).marginStatus).toBe(
      MarginApprovalStatus.PENDING_APPROVAL,
    );
  });

  it('respects disabled margin and deposit rules', () => {
    const controls = build(900, [line(900, 1000)], {
      enforceMarginBlock: false,
      depositEnabled: false,
    });
    expect(controls.marginStatus).toBe(MarginApprovalStatus.OK);
    expect(controls.requiredDepositAmount.toNumber()).toBe(0);
  });

  it('trusts detailed steps over the submitted summary', () => {
    expect(
      resolveProductionCost([{ calculatedCost: 900 }], {
        totalProductionCost: 1,
      })?.toNumber(),
    ).toBe(900);
  });
});

describe('Production gates', () => {
  const ready = {
    marginStatus: MarginApprovalStatus.OK,
    depositWaived: false,
    amountPaid: d(50),
    requiredDepositAmount: d(50),
  };

  it('accepts a met or waived deposit', () => {
    expect(() => assertReadyForProduction(ready)).not.toThrow();
    expect(() =>
      assertReadyForProduction({
        ...ready,
        amountPaid: d(0),
        depositWaived: true,
      }),
    ).not.toThrow();
  });

  it.each([
    { amountPaid: d(49) },
    { marginStatus: MarginApprovalStatus.PENDING_APPROVAL },
    { marginStatus: MarginApprovalStatus.REJECTED },
  ])('blocks %j', (override) => {
    expect(() => assertReadyForProduction({ ...ready, ...override })).toThrow(
      ConflictException,
    );
  });

  it.each([
    [BatStatus.NONE, true],
    [BatStatus.VALIDATED, true],
    [BatStatus.PENDING_UPLOAD, false],
    [BatStatus.TO_VALIDATE, false],
    [BatStatus.REJECTED, false],
  ])('printing with BAT %s allowed: %s', (batStatus, allowed) => {
    const check = expect(() => assertBatValidated({ batStatus }));
    if (allowed) check.not.toThrow();
    else check.toThrow(ConflictException);
  });

  it.each([{}, [null], [{ equipmentId: 'e', stepOrder: 1 }]])(
    'rejects malformed proforma steps %j',
    (json) => {
      expect(() => parseProductionSteps(json)).toThrow(BadRequestException);
    },
  );
});

describe('OrderControlsService', () => {
  const user = {
    id: 'staff',
    subsidiaryId: 'douala',
    activeRole: UserRole.ADMIN,
    roles: [UserRole.ADMIN],
  } as JwtUser;

  function setup(updated: number, existing = 1) {
    const order = {
      updateMany: jest.fn().mockResolvedValue({ count: updated }),
      count: jest.fn().mockResolvedValue(existing),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ id: 'order', subsidiaryId: 'douala' }),
    };
    const log = jest.fn();
    const service = new OrderControlsService(
      {
        order,
        $transaction: (run: (tx: unknown) => unknown) => run({ order }),
      } as unknown as PrismaService,
      { log } as unknown as SystemAuditService,
    );
    return { service, order, log };
  }

  it('scopes and audits a deposit waiver', async () => {
    const { service, order, log } = setup(1);
    await service.waiveDeposit('order', 'Client B2B', user);
    expect(order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'order',
          subsidiaryId: 'douala',
        }) as unknown,
      }),
    );
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ORDER_DEPOSIT_WAIVED' }),
      expect.anything(),
    );
  });

  it('distinguishes a stale decision from a foreign order', async () => {
    const decision = { approved: true, reason: 'ok' };
    const stale = setup(0);
    await expect(
      stale.service.decideMargin('order', decision, user),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(stale.log).not.toHaveBeenCalled();
    await expect(
      setup(0, 0).service.decideMargin('order', decision, user),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('limits a customer to the exact BAT version of their own order', async () => {
    const { service, order } = setup(1);
    await service.respondToBatAsCustomer(
      'order',
      { approved: true, batFileUrl: '/v1.pdf' },
      { id: 'customer' },
    );
    expect(order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: 'customer',
          batFileUrl: '/v1.pdf',
          batStatus: BatStatus.TO_VALIDATE,
        }) as unknown,
      }),
    );
  });

  it('requires a file, a refusal reason and a staff justification', async () => {
    const { service, order } = setup(1);
    expect(() => service.submitBat('order', undefined, user)).toThrow(
      BadRequestException,
    );
    expect(() =>
      service.respondToBatAsStaff(
        'order',
        { approved: true, batFileUrl: '/v1.pdf' },
        user,
      ),
    ).toThrow(BadRequestException);
    await expect(
      service.respondToBatAsCustomer(
        'order',
        { approved: false, batFileUrl: '/v1.pdf' },
        { id: 'customer' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(order.updateMany).not.toHaveBeenCalled();
  });
});

describe('Order control permissions', () => {
  const guard = new RoleGuard(new Reflector());
  const access = (handler: object, role: UserRole) =>
    guard.canActivate({
      getClass: () => OrderControlsController,
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'PATCH',
          user: { activeRole: role, roles: [role] },
        }),
      }),
    } as unknown as ExecutionContext);
  const { decideMargin, waiveDeposit, submitBat } =
    OrderControlsController.prototype;

  it('opens only margin decisions to the super admin', () => {
    expect(access(decideMargin, UserRole.SUPER_ADMIN)).toBe(true);
    for (const handler of [waiveDeposit, submitBat]) {
      expect(() => access(handler, UserRole.SUPER_ADMIN)).toThrow(
        ForbiddenException,
      );
    }
  });

  it('keeps financial overrides away from sales staff', () => {
    for (const handler of [decideMargin, waiveDeposit]) {
      expect(access(handler, UserRole.FINANCIAL_DIRECTOR)).toBe(true);
      expect(() => access(handler, UserRole.COMMERCIAL)).toThrow(
        ForbiddenException,
      );
    }
  });
});
