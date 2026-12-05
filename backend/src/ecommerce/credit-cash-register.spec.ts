import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  AccountType,
  TransactionStatus,
  TransactionType,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { creditCashRegister } from './credit-cash-register';

describe('creditCashRegister', () => {
  const user = { id: 'cashier-1', subsidiaryId: 'sub-1' };

  function buildTx(updatedCount = 1, balance = 15000) {
    return {
      treasuryAccount: {
        updateMany: jest.fn().mockResolvedValue({ count: updatedCount }),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({ balance: new Decimal(balance) }),
      },
      financialTransaction: {
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'TRX-1',
          ...data,
        })),
      },
      order: {
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({ customerId: 'cus-1', customerName: 'Client A' }),
      },
    };
  }

  it('rejects callers missing user id or subsidiaryId', async () => {
    const tx = buildTx();
    await expect(
      creditCashRegister(
        tx as never,
        { id: 'cashier-1' },
        'CR-1',
        'ORD-1',
        new Decimal(5000),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when cash register does not belong to cashier/subsidiary', async () => {
    const tx = buildTx(0);
    await expect(
      creditCashRegister(
        tx as never,
        user,
        'CR-OTHER',
        'ORD-1',
        new Decimal(5000),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('creates RECETTE transaction and enqueues TREASURY_INCOME into accounting outbox', async () => {
    const tx = buildTx(1, 25000);
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'OBX-1' }) };

    const result = await creditCashRegister(
      tx as never,
      user,
      'CR-1',
      'ORD-42',
      new Decimal(10000),
      outbox,
    );

    expect(tx.financialTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        relatedDocumentId: 'ORD-42',
        treasuryAccountId: 'CR-1',
        financialTransactionType: TransactionType.RECETTE,
        status: TransactionStatus.VALIDE,
        createdByUserId: 'cashier-1',
        subsidiaryId: 'sub-1',
      }),
    });
    expect(outbox.enqueue).toHaveBeenCalledWith(tx, {
      eventType: 'TREASURY_INCOME',
      subsidiaryId: 'sub-1',
      payload: expect.objectContaining({
        userId: 'cashier-1',
        amount: 10000,
        sourceId: result.id,
        accountType: AccountType.CASH_REGISTER,
        thirdParty: { type: 'CUSTOMER', id: 'cus-1', name: 'Client A' },
      }),
    });
  });

  it('completes cleanly when no accounting outbox is passed', async () => {
    const tx = buildTx(1, 5000);
    const result = await creditCashRegister(
      tx as never,
      user,
      'CR-1',
      'ORD-9',
      new Decimal(5000),
    );
    expect(result.id).toBe('TRX-1');
  });
});
