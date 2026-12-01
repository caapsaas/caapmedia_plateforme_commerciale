import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  CreditNoteSettlementMode,
  CreditNoteStatus,
  CreditNoteType,
  CustomerInvoiceStatus,
  PaymentStatus,
  UserRole,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AccountingOutboxService } from '../../accounting/outbox/accounting-outbox.service';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { CreditNotesService } from './credit-notes.service';

const admin: JwtUser = {
  id: 'usr-admin',
  email: 'admin@test.com',
  subsidiaryId: 'sub-1',
  userRole: UserRole.ADMIN,
  activeRole: UserRole.ADMIN,
  roles: [UserRole.ADMIN],
};

function makeInvoice() {
  return {
    id: 'FAC-1',
    invoiceNumber: 'FAC-HQ-2026-000001',
    orderId: 'ORD-1',
    customerId: 'CNT-1',
    subsidiaryId: 'sub-1',
    subtotal: new Decimal(10000),
    taxRate: new Decimal('0.1925'),
    taxAmount: new Decimal(1925),
    applyTax: true,
    airAmount: new Decimal(0),
    tvaRetainedAmount: new Decimal(0),
    totalTtc: new Decimal(11925),
    netToPay: new Decimal(11925),
    subsidiary: { id: 'sub-1', code: 'HQ' },
    creditNotes: [],
    items: [
      {
        id: 'ci-1',
        productId: 'PRD-1',
        description: 'Bannière PVC',
        quantity: 2,
        unitPrice: new Decimal(5000),
        total: new Decimal(10000),
      },
    ],
  };
}

describe('CreditNotesService', () => {
  it('creates a DRAFT full cancellation credit note with sequential AVO number', async () => {
    const invoice = makeInvoice();
    const tx = {
      customerInvoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
      fiscalDocumentSequence: {
        upsert: jest.fn().mockResolvedValue({ lastSequence: 1 }),
      },
      customerCreditNote: {
        create: jest.fn().mockImplementation(({ data }: any) => ({
          ...data,
          items: invoice.items,
          invoice,
        })),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: any) => fn(tx)),
    } as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as SystemAuditService;
    const outbox = { enqueue: jest.fn() } as unknown as AccountingOutboxService;

    const service = new CreditNotesService(prisma, audit, outbox);
    const created = await service.create(
      {
        invoiceId: 'FAC-1',
        type: CreditNoteType.FULL_CANCELLATION,
        reason: 'Erreur de maquette validée',
        settlementMode: CreditNoteSettlementMode.REDUCE_RECEIVABLE,
      },
      admin,
    );

    expect(created.creditNoteNumber).toBe('AVO-HQ-2026-000001');
    expect(created.status).toBe(CreditNoteStatus.DRAFT);
    expect(created.totalCredit).toEqual(new Decimal(11925));
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CREDIT_NOTE_CREATED' }),
      tx,
    );
  });

  it('rejects commercial discount exceeding remaining invoice amount', async () => {
    const invoice = makeInvoice();
    const tx = {
      customerInvoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
    };
    const service = new CreditNotesService(
      {
        $transaction: jest.fn((fn: any) => fn(tx)),
      } as unknown as PrismaService,
      { log: jest.fn() } as unknown as SystemAuditService,
    );

    await expect(
      service.create(
        {
          invoiceId: 'FAC-1',
          type: CreditNoteType.COMMERCIAL_DISCOUNT,
          amount: 15000,
          reason: 'Remise exceptionnelle',
          settlementMode: CreditNoteSettlementMode.REDUCE_RECEIVABLE,
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('approves credit note, marks invoice CREDITED, updates unpaid order and enqueues CUSTOMER_CREDIT_NOTE', async () => {
    const draft = {
      id: 'AVO-1',
      creditNoteNumber: 'AVO-HQ-2026-000001',
      invoiceId: 'FAC-1',
      orderId: 'ORD-1',
      customerId: 'CNT-1',
      subsidiaryId: 'sub-1',
      type: CreditNoteType.FULL_CANCELLATION,
      reason: 'Annulation totale',
      settlementMode: CreditNoteSettlementMode.REDUCE_RECEIVABLE,
      status: CreditNoteStatus.DRAFT,
      isLocked: false,
      subtotal: new Decimal(10000),
      taxAmount: new Decimal(1925),
      airAmount: new Decimal(0),
      tvaRetainedAmount: new Decimal(0),
      totalCredit: new Decimal(11925),
      invoice: {
        ...makeInvoice(),
        creditNotes: [],
      },
      order: {
        id: 'ORD-1',
        totalAmount: new Decimal(11925),
        airAmount: new Decimal(0),
        vatWithheldAmount: new Decimal(0),
        amountPaid: new Decimal(0),
      },
    };
    const tx = {
      customerCreditNote: {
        findFirst: jest.fn().mockResolvedValue(draft),
        update: jest.fn().mockImplementation(({ data }: any) => ({
          ...draft,
          ...data,
        })),
      },
      customerInvoice: { update: jest.fn() },
      order: { update: jest.fn() },
    };
    const enqueue = jest.fn();
    const audit = { log: jest.fn() } as unknown as SystemAuditService;
    const service = new CreditNotesService(
      {
        $transaction: jest.fn((fn: any) => fn(tx)),
      } as unknown as PrismaService,
      audit,
      { enqueue } as unknown as AccountingOutboxService,
    );

    const approved = await service.approve('AVO-1', {}, admin);

    expect(approved.status).toBe(CreditNoteStatus.ISSUED);
    expect(approved.isLocked).toBe(true);
    expect(tx.customerInvoice.update).toHaveBeenCalledWith({
      where: { id: 'FAC-1' },
      data: { status: CustomerInvoiceStatus.CREDITED },
    });
    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id: 'ORD-1' },
      data: { paymentStatus: PaymentStatus.PAID },
    });
    expect(enqueue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: 'CUSTOMER_CREDIT_NOTE',
        subsidiaryId: 'sub-1',
        payload: expect.objectContaining({
          amount: 11925,
          taxAmount: 1925,
          sourceId: 'AVO-1',
        }),
      }),
    );
  });

  it('prevents approving an already locked credit note', async () => {
    const tx = {
      customerCreditNote: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'AVO-1',
          status: CreditNoteStatus.ISSUED,
          isLocked: true,
          invoice: { ...makeInvoice(), creditNotes: [] },
        }),
      },
    };
    const service = new CreditNotesService(
      {
        $transaction: jest.fn((fn: any) => fn(tx)),
      } as unknown as PrismaService,
      { log: jest.fn() } as unknown as SystemAuditService,
    );

    await expect(service.approve('AVO-1', {}, admin)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
