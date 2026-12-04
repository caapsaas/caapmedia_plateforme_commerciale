import { ConflictException } from '@nestjs/common';
import { TaxDeclaration, TaxDeclarationType, UserRole } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AccountingOutboxService } from 'src/accounting/outbox/accounting-outbox.service';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  daysUntil,
  declarationDueDate,
  payrollDeclarationAmount,
  settleVat,
} from './declaration-rules';
import { TaxDeclarationPaymentService } from './tax-declaration-payment.service';

describe('declaration rules', () => {
  it('sets CNPS and DGI deadlines in the following month', () => {
    expect(declarationDueDate(TaxDeclarationType.CNPS, 2026, 11)).toEqual(
      new Date(Date.UTC(2026, 11, 7)),
    );
    expect(declarationDueDate(TaxDeclarationType.TVA_NETTE, 2026, 12)).toEqual(
      new Date(Date.UTC(2027, 0, 15)),
    );
  });

  it('counts days left before the deadline', () => {
    const due = new Date(Date.UTC(2026, 11, 15));
    expect(daysUntil(due, new Date(Date.UTC(2026, 11, 10, 9)))).toBe(5);
    expect(daysUntil(due, new Date(Date.UTC(2026, 11, 16)))).toBe(-1);
  });

  it('pays net VAT and carries an excess forward', () => {
    expect(
      settleVat({
        vatCollected: 100000,
        vatDeductible: 30000,
        creditBroughtForward: 10000,
      }),
    ).toEqual({
      netDue: 60000,
      creditCarriedForward: 0,
      deductibleUsed: 40000,
    });
    expect(
      settleVat({
        vatCollected: 20000,
        vatDeductible: 50000,
        creditBroughtForward: 0,
      }),
    ).toEqual({
      netDue: 0,
      creditCarriedForward: 30000,
      deductibleUsed: 20000,
    });
  });

  it('groups IRPP and CAC in one declaration', () => {
    const charges = [
      { chargeType: 'IRPP', grossAmount: 10000 },
      { chargeType: 'CAC', grossAmount: 1000 },
      { chargeType: 'CNPS', grossAmount: 30400 },
    ];
    expect(payrollDeclarationAmount(TaxDeclarationType.IRPP_CAC, charges)).toBe(
      11000,
    );
  });
});

const user = {
  id: 'U1',
  subsidiaryId: 'A',
  role: UserRole.FINANCIAL_DIRECTOR,
  roles: [UserRole.FINANCIAL_DIRECTOR],
  activeRole: UserRole.FINANCIAL_DIRECTOR,
} as JwtUser;

function declaration(overrides: Partial<TaxDeclaration> = {}): TaxDeclaration {
  return {
    id: 'D1',
    subsidiaryId: 'A',
    type: TaxDeclarationType.TVA_NETTE,
    year: 2026,
    month: 11,
    calculatedAmount: new Decimal(60000),
    vatCollected: new Decimal(100000),
    vatDeductible: new Decimal(40000),
    vatCreditBroughtForward: new Decimal(0),
    declarationNumber: 'DGI-1',
    approvedAt: new Date(),
    paidAt: null,
    ...overrides,
  } as TaxDeclaration;
}

function setup(charges: unknown[] = []) {
  const enqueue = jest.fn();
  const tx = {
    taxDeclaration: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
    treasuryAccount: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'T1',
        subsidiaryId: 'A',
        accountName: 'Banque',
        balance: new Decimal(500000),
        accountType: 'BANQUE',
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ balance: new Decimal(440000) }),
    },
    financialTransaction: {
      create: jest.fn().mockResolvedValue({ id: 'FT1' }),
    },
    payrollChargePayment: {
      findMany: jest.fn().mockResolvedValue(charges),
      update: jest.fn(),
    },
  };
  const prisma = {
    $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
  } as unknown as PrismaService;
  const service = new TaxDeclarationPaymentService(prisma, {
    enqueue,
  } as unknown as AccountingOutboxService);
  return { service, tx, enqueue };
}

const payment = { treasuryAccountId: 'T1', transactionDate: '2026-12-14' };

describe('TaxDeclarationPaymentService.pay', () => {
  it('refuses a declaration that is not approved', async () => {
    const { service } = setup();
    await expect(
      service.pay(user, declaration({ approvedAt: null }), payment),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('pays net VAT from the treasury and books the settlement', async () => {
    const { service, tx, enqueue } = setup();
    await service.pay(user, declaration(), payment);
    expect(tx.treasuryAccount.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { balance: { decrement: 60000 } } }),
    );
    expect(enqueue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventType: 'TAX_DECLARATION_PAYMENT',
        payload: expect.objectContaining({
          amount: 60000,
          vatCollected: 100000,
          deductibleUsed: 40000,
        }) as unknown,
      }),
    );
  });

  it('settles the payroll charges of the month for a CNPS declaration', async () => {
    const { service, tx, enqueue } = setup([
      {
        id: 'C1',
        chargeType: 'CNPS',
        month: '2026-11',
        grossAmount: new Decimal(30400),
        paidAmount: new Decimal(0),
      },
    ]);
    await service.pay(
      user,
      declaration({
        type: TaxDeclarationType.CNPS,
        calculatedAmount: new Decimal(30400),
        vatCollected: new Decimal(0),
        vatDeductible: new Decimal(0),
      }),
      payment,
    );
    expect(tx.payrollChargePayment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'C1' } }),
    );
    expect(enqueue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'CHARGE_PAYMENT_ENTRY' }),
    );
    expect(enqueue).not.toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'TAX_DECLARATION_PAYMENT' }),
    );
  });
});
