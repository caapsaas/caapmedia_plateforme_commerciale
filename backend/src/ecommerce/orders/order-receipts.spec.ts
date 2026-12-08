import {
  Prisma,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { EntriesService } from '../../accounting/entries/entries.service';
import { OrderNotificationsService } from '../../notifications/order-notifications.service';
import { ProductSpecsService } from '../products/product-specs/product-specs.service';
import { OrderReceiptPdfService } from './order-receipt-pdf.service';
import { OrdersService } from './orders.service';
import { OrderLineCostingService } from '../../crm/quotes/order-line-costing.service';

// Aucune ligne à postes de coût dans ces scénarios.
const noCosting = {
  cost: (lines: unknown[]) => Promise.resolve(lines.map(() => null)),
} as unknown as OrderLineCostingService;

describe('Order partial payment receipts & PDF generation', () => {
  const cashier: JwtUser = {
    id: 'USR-CASHIER-1',
    email: 'fatou@caap.cm',
    role: UserRole.CAISSIER,
    activeRole: UserRole.CAISSIER,
    roles: [UserRole.CAISSIER],
    subsidiaryId: 'SUB-DLA',
  };

  it('produces one numbered receipt per partial payment with cumulative and remaining balances + valid PDF', async () => {
    const order = {
      id: 'ORD-2026-AB12CD',
      subsidiaryId: 'SUB-DLA',
      customerName: 'Société Alpha SARL',
      totalAmount: new Prisma.Decimal(100000),
      airAmount: new Prisma.Decimal(0),
      vatWithheldAmount: new Prisma.Decimal(0),
      subsidiary: {
        subsidiaryName: 'CAAP Douala',
        code: 'DLA',
        address: 'Akwa, Douala',
        phone: '+237 699 00 00 00',
        email: 'douala@caap.cm',
        niu: 'M012345678901A',
        rccm: 'RC/DLA/2020/B/123',
        taxCenter: 'CIME Douala',
      },
      customer: {
        id: 'CON-1',
        contactName: 'Société Alpha SARL',
        phone: '+237 677 11 22 33',
        email: 'alpha@client.cm',
      },
      customerCreditNotes: [],
    };

    const transactions = [
      {
        id: 'TX-1',
        relatedDocumentId: order.id,
        subsidiaryId: 'SUB-DLA',
        financialTransactionType: TransactionType.RECETTE,
        isReversed: false,
        status: TransactionStatus.VALIDE,
        transactionDate: new Date('2026-11-10T09:00:00Z'),
        receiptNumber: 'RC-DLA-2026-000001',
        amount: new Prisma.Decimal(40000),
        reference: 'CASH-01',
        createdByUserId: 'USR-CASHIER-1',
        treasuryAccount: {
          accountName: 'Caisse Comptoir 1',
          accountType: 'CASH_REGISTER',
        },
      },
      {
        id: 'TX-2',
        relatedDocumentId: order.id,
        subsidiaryId: 'SUB-DLA',
        financialTransactionType: TransactionType.RECETTE,
        isReversed: false,
        status: TransactionStatus.VALIDE,
        transactionDate: new Date('2026-11-15T14:30:00Z'),
        receiptNumber: 'RC-DLA-2026-000002',
        amount: new Prisma.Decimal(35000),
        reference: 'OM-9988',
        createdByUserId: 'USR-CASHIER-1',
        treasuryAccount: {
          accountName: 'Caisse Comptoir 1',
          accountType: 'CASH_REGISTER',
        },
      },
      {
        id: 'TX-3',
        relatedDocumentId: order.id,
        subsidiaryId: 'SUB-DLA',
        financialTransactionType: TransactionType.RECETTE,
        isReversed: false,
        status: TransactionStatus.VALIDE,
        transactionDate: new Date('2026-11-20T16:00:00Z'),
        receiptNumber: 'RC-DLA-2026-000003',
        amount: new Prisma.Decimal(25000),
        reference: 'CASH-03',
        createdByUserId: 'USR-CASHIER-1',
        treasuryAccount: {
          accountName: 'Caisse Comptoir 1',
          accountType: 'CASH_REGISTER',
        },
      },
    ];

    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue(order),
      },
      financialTransaction: {
        findMany: jest.fn().mockResolvedValue(transactions),
        findUnique: jest.fn().mockResolvedValue(transactions[1]),
      },
      user: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'USR-CASHIER-1', userName: 'Fatou Caissière' },
          ]),
      },
    };

    const pdfService = new OrderReceiptPdfService();
    const service = new OrdersService(
      prisma as unknown as PrismaService,
      {} as ProductSpecsService,
      {} as OrderNotificationsService,
      {} as EntriesService,
      noCosting,
      undefined,
      pdfService,
    );

    const receipts = await service.getOrderReceipts(order.id, cashier);
    expect(receipts).toHaveLength(3);

    expect(receipts[0]).toMatchObject({
      transactionId: 'TX-1',
      receiptNumber: 'RC-DLA-2026-000001',
      receiptKind: 'ACOMPTE',
      installmentIndex: 1,
      totalInstallments: 3,
      amount: 40000,
      previousPaid: 0,
      cumulativePaid: 40000,
      remainingAfter: 60000,
      cashierName: 'Fatou Caissière',
    });

    expect(receipts[1]).toMatchObject({
      transactionId: 'TX-2',
      receiptNumber: 'RC-DLA-2026-000002',
      receiptKind: 'PARTIEL',
      installmentIndex: 2,
      totalInstallments: 3,
      amount: 35000,
      previousPaid: 40000,
      cumulativePaid: 75000,
      remainingAfter: 25000,
    });

    expect(receipts[2]).toMatchObject({
      transactionId: 'TX-3',
      receiptNumber: 'RC-DLA-2026-000003',
      receiptKind: 'SOLDE',
      installmentIndex: 3,
      totalInstallments: 3,
      amount: 25000,
      previousPaid: 75000,
      cumulativePaid: 100000,
      remainingAfter: 0,
    });

    const { receiptNumber, buffer } = await service.getOrderReceiptPdf(
      'TX-2',
      cashier,
    );
    expect(receiptNumber).toBe('RC-DLA-2026-000002');
    expect(buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(buffer.length).toBeGreaterThan(1000);
  });
});
