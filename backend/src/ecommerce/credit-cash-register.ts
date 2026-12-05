import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  AccountType,
  Prisma,
  TransactionStatus,
  TransactionType,
} from '@prisma/client';
import type { AccountingOutboxService } from '../accounting/outbox/accounting-outbox.service';
import { orderCustomerRef } from './order-third-party';

export async function creditCashRegister(
  tx: Prisma.TransactionClient,
  user: { id: string; subsidiaryId?: string },
  cashRegisterId: string,
  orderId: string,
  amount: Prisma.Decimal,
  accountingOutbox?: Pick<AccountingOutboxService, 'enqueue'>,
) {
  if (!user.id || !user.subsidiaryId) {
    throw new ForbiddenException(
      'Caissier et filiale requis pour encaisser en espèces.',
    );
  }

  const account = await tx.treasuryAccount.updateMany({
    where: {
      id: cashRegisterId,
      subsidiaryId: user.subsidiaryId,
      cashierId: user.id,
      accountType: AccountType.CASH_REGISTER,
    },
    data: { balance: { increment: amount } },
  });
  if (!account.count) {
    throw new NotFoundException(
      'Caisse introuvable parmi les caisses qui vous sont affectées.',
    );
  }

  const { balance } = await tx.treasuryAccount.findUniqueOrThrow({
    where: { id: cashRegisterId },
    select: { balance: true },
  });
  const description = `Encaissement en espèces - Commande ${orderId}`;
  const transaction = await tx.financialTransaction.create({
    data: {
      description,
      relatedDocumentId: orderId,
      amount,
      transactionDate: new Date(),
      subsidiaryId: user.subsidiaryId,
      treasuryAccountId: cashRegisterId,
      financialTransactionType: TransactionType.RECETTE,
      status: TransactionStatus.VALIDE,
      createdByUserId: user.id,
      balanceAfterSource: balance,
    },
  });

  if (accountingOutbox) {
    await accountingOutbox.enqueue(tx, {
      eventType: 'TREASURY_INCOME',
      subsidiaryId: user.subsidiaryId,
      payload: {
        userId: user.id,
        operationDate: transaction.transactionDate.toISOString(),
        amount: Number(amount),
        description,
        sourceId: transaction.id,
        accountType: AccountType.CASH_REGISTER,
        thirdParty: await orderCustomerRef(tx, orderId),
      },
    });
  }

  return transaction;
}
