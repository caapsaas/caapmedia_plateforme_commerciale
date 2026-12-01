/* eslint-disable @typescript-eslint/unbound-method -- The guard reads handler metadata. */
import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FiscalDocType, Prisma, UserRole } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AccountingOutboxService } from '../../accounting/outbox/accounting-outbox.service';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { RoleGuard } from '../../common/auth/role/role.guard';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { nextFiscalNumber } from './fiscal-number';
import { InvoicePdfService } from './invoice-pdf.service';
import { InvoicesController } from './invoices.controller';
import { InvoicesService, type InvoiceWithDetails } from './invoices.service';

const d = (value: Decimal.Value) => new Decimal(value);
const asUser = (role: UserRole) =>
  ({
    id: 'staff',
    email: 'staff@example.test',
    subsidiaryId: 'A',
    activeRole: role,
    roles: [role],
  }) as JwtUser;

// Commande issue d'une proforma : lignes TTC, sous-total HT.
const order = {
  id: 'ORD-1',
  customerName: 'Client',
  status: 'IN_PRODUCTION',
  marginStatus: 'OK',
  paymentStatus: 'PARTIALLY_PAID',
  paymentDueDate: new Date('2026-12-31'),
  subtotal: d(100),
  taxAmount: d('19.25'),
  totalAmount: d('119.25'),
  taxRateValue: d('0.19'),
  applyTax: true,
  airRate: d('0.05'),
  airAmount: d(5),
  vatWithholdingRate: d(0),
  vatWithheldAmount: d(0),
  amountPaid: d(50),
  customerInvoice: null,
  orderItems: [1, 2, 3].map((id) => ({
    productId: `S${id}`,
    product: { name: `Service ${id}` },
    quantity: 1,
    total: d('39.75'),
    specValues: null,
  })),
  customer: { id: 'C1', clientType: 'B2C', isTvaExempt: false },
  subsidiary: {
    id: 'A',
    subsidiaryName: 'Douala',
    code: 'DOU',
    niu: 'M1',
    rccm: 'RC1',
    shareCapital: d(1000),
  },
};

function setup(overrides: Record<string, unknown> | null = {}) {
  const create = jest.fn(
    ({ data }: { data: { items: { create: object[] } } }) =>
      Promise.resolve({
        ...data,
        items: data.items.create,
        order: {
          amountPaid: order.amountPaid,
          paymentStatus: order.paymentStatus,
        },
      }),
  );
  const upsert = jest.fn().mockResolvedValue({ lastSequence: 7 });
  const findFirst = jest
    .fn()
    .mockResolvedValue(overrides && { ...order, ...overrides });
  const tx = {
    order: { findFirst },
    customerInvoice: { create },
    fiscalDocumentSequence: { upsert },
  };
  const $transaction = jest.fn((run: (client: typeof tx) => unknown) =>
    run(tx),
  );
  const findInvoice = jest.fn().mockResolvedValue(null);
  const enqueue = jest.fn();
  const log = jest.fn();
  const service = new InvoicesService(
    {
      $transaction,
      customerInvoice: { findFirst: findInvoice },
    } as unknown as PrismaService,
    { enqueue } as unknown as AccountingOutboxService,
    { log } as unknown as SystemAuditService,
  );
  return {
    service,
    create,
    upsert,
    findFirst,
    $transaction,
    findInvoice,
    enqueue,
    log,
  };
}

describe('Invoice issuing', () => {
  const admin = asUser(UserRole.ADMIN);

  it('freezes exact pre-tax lines, the real VAT rate and the net to pay', async () => {
    const { service, findFirst } = setup();
    const invoice = await service.issueFromOrder('ORD-1', admin);
    expect(invoice.invoiceNumber).toMatch(/^FAC-DOU-\d{4}-000007$/);
    expect(invoice.items.map((item) => item.total.toString())).toEqual([
      '33.33',
      '33.33',
      '33.34',
    ]);
    expect(invoice.taxRate.toString()).toBe('0.1925');
    expect(invoice.netToPay.toString()).toBe('114.25');
    expect(invoice.status).toBe('PARTIALLY_PAID');
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ORD-1', subsidiaryId: 'A' } }),
    );
  });

  it('posts one sale with its VAT and audits it in the same transaction', async () => {
    const { service, enqueue, log, $transaction } = setup();
    await service.issueFromOrder('ORD-1', admin);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: 'SALE_PAID',
        payload: expect.objectContaining({
          amount: 119.25,
          taxAmount: 19.25,
        }) as unknown,
      }),
    );
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'INVOICE_ISSUED' }),
      expect.anything(),
    );
    expect($transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
  });

  it.each([
    [null, NotFoundException],
    [{ customerInvoice: { id: 'FAC' } }, ConflictException],
    [{ status: 'CANCELLED' }, ConflictException],
    [{ marginStatus: 'PENDING_APPROVAL' }, ConflictException],
    [{ totalAmount: d(0) }, BadRequestException],
    [{ subsidiary: { ...order.subsidiary, code: null } }, BadRequestException],
    [
      { customer: { ...order.customer, clientType: 'B2B' } },
      BadRequestException,
    ],
  ])('refuses case %# without using a number', async (override, error) => {
    const { service, upsert, create } = setup(override);
    await expect(service.issueFromOrder('ORD-1', admin)).rejects.toThrow(error);
    expect(upsert).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it.each(['P2002', 'P2034'])(
    'reports a concurrent issue (%s)',
    async (code) => {
      const { service, $transaction } = setup();
      $transaction.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('race', {
          code,
          clientVersion: 'test',
        }) as never,
      );
      await expect(service.issueFromOrder('ORD-1', admin)).rejects.toThrow(
        ConflictException,
      );
    },
  );

  it('limits sales staff to the invoices of their own orders', async () => {
    const { service, findInvoice } = setup();
    await expect(
      service.findOne('FAC', asUser(UserRole.COMMERCIAL)),
    ).rejects.toThrow(NotFoundException);
    expect(findInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'FAC', subsidiaryId: 'A', order: { salesRepId: 'staff' } },
      }),
    );
  });

  it('renders a PDF, including over several pages', async () => {
    const invoice = await setup().service.issueFromOrder('ORD-1', admin);
    const long = {
      ...invoice,
      items: Array.from({ length: 60 }, () => invoice.items[0]),
    } as InvoiceWithDetails;
    for (const document of [invoice, long]) {
      const buffer = await new InvoicePdfService().render(document);
      expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    }
  });
});

describe('nextFiscalNumber', () => {
  it('uses the year in Cameroon', async () => {
    const upsert = jest.fn().mockResolvedValue({ lastSequence: 1 });
    const number = await nextFiscalNumber(
      { fiscalDocumentSequence: { upsert } } as unknown as Parameters<
        typeof nextFiscalNumber
      >[0],
      { id: 'A', code: 'DOU' },
      FiscalDocType.INVOICE,
      new Date('2026-12-31T23:30:00Z'),
    );
    expect(number).toBe('FAC-DOU-2027-000001');
  });
});

describe('Invoice permissions', () => {
  const guard = new RoleGuard(new Reflector());
  const access = (handler: object, method: string, role: UserRole) =>
    guard.canActivate({
      getClass: () => InvoicesController,
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({ method, user: asUser(role) }),
      }),
    } as unknown as ExecutionContext);
  const { issue, findAll } = InvoicesController.prototype;

  it('lets sales staff and the super admin read but not issue', () => {
    for (const role of [UserRole.COMMERCIAL, UserRole.SUPER_ADMIN]) {
      expect(access(findAll, 'GET', role)).toBe(true);
      expect(() => access(issue, 'POST', role)).toThrow(ForbiddenException);
    }
    expect(access(issue, 'POST', UserRole.CAISSIER)).toBe(true);
  });
});
