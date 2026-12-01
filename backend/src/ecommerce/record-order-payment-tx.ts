import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  CustomerPaymentMethod,
  Prisma,
  TransactionStatus,
  TransactionType,
} from '@prisma/client';
import type { AccountingOutboxService } from '../accounting/outbox/accounting-outbox.service';
import { creditCashRegister } from './credit-cash-register';

export const BANKING_PAYMENT_METHODS: CustomerPaymentMethod[] = [
  CustomerPaymentMethod.BANK_TRANSFER,
  CustomerPaymentMethod.CARD,
  CustomerPaymentMethod.CHECK,
];

export const MOBILE_PAYMENT_METHODS: CustomerPaymentMethod[] = [
  CustomerPaymentMethod.MOBILE_MONEY,
  CustomerPaymentMethod.PAYCAAP,
  CustomerPaymentMethod.ORANGE_MONEY,
  CustomerPaymentMethod.WAVE,
];

export interface RecordTreasuryReceiptInput {
  user: { id: string; subsidiaryId?: string };
  orderId: string;
  customerName: string;
  paymentMethod: CustomerPaymentMethod;
  amount: Prisma.Decimal;
  bankAccountId?: string;
  cashRegisterId?: string;
  transactionReference?: string;
  outbox?: Pick<AccountingOutboxService, 'enqueue'>;
}

/**
 * Enregistre le mouvement de trésorerie correspondant à un encaissement client
 * (espèces en caisse affectée, virement/chèque/carte en attente de validation
 * ou paiement mobile tracé si un compte destination est fourni) et pose
 * l'intention comptable `TREASURY_INCOME` pour les recettes immédiatement valides.
 */
export async function recordOrderTreasuryReceipt(
  tx: Prisma.TransactionClient,
  input: RecordTreasuryReceiptInput,
) {
  const {
    user,
    orderId,
    customerName,
    paymentMethod,
    amount,
    bankAccountId,
    cashRegisterId,
    transactionReference,
    outbox,
  } = input;

  if (!user.subsidiaryId) {
    throw new ForbiddenException(
      'Filiale requise pour enregistrer un encaissement.',
    );
  }

  const isBanking = BANKING_PAYMENT_METHODS.includes(paymentMethod);
  const isMobile = MOBILE_PAYMENT_METHODS.includes(paymentMethod);

  if (paymentMethod === CustomerPaymentMethod.CASH) {
    if (!cashRegisterId) {
      throw new BadRequestException(
        'Une caisse doit être sélectionnée pour un paiement en espèces.',
      );
    }
    return creditCashRegister(
      tx,
      user,
      cashRegisterId,
      orderId,
      amount,
      outbox,
    );
  }

  if (isBanking) {
    if (!bankAccountId) {
      throw new BadRequestException(
        'Un compte bancaire doit être sélectionné pour ce mode de paiement.',
      );
    }
    const bankAccount = await tx.treasuryAccount.findFirst({
      where: {
        id: bankAccountId,
        subsidiaryId: user.subsidiaryId,
        accountType: AccountType.BANQUE,
      },
    });
    if (!bankAccount) {
      throw new NotFoundException(
        `Compte bancaire ${bankAccountId} introuvable pour cette filiale.`,
      );
    }

    return tx.financialTransaction.create({
      data: {
        transactionDate: new Date(),
        description: `Encaissement ${paymentMethod} — Commande ${orderId}${customerName ? ` — ${customerName}` : ''}`,
        amount,
        relatedDocumentId: orderId,
        subsidiaryId: user.subsidiaryId,
        financialTransactionType: TransactionType.RECETTE,
        treasuryAccountId: bankAccountId,
        status: TransactionStatus.EN_ATTENTE,
        ...(user.id ? { createdByUserId: user.id } : {}),
        reference: transactionReference || null,
      },
    });
  }

  if (isMobile && bankAccountId) {
    const account = await tx.treasuryAccount.findFirst({
      where: {
        id: bankAccountId,
        subsidiaryId: user.subsidiaryId,
        accountType: {
          in: [
            AccountType.BANQUE,
            AccountType.CAISSE,
            AccountType.CASH_REGISTER,
          ],
        },
      },
    });
    if (!account) {
      throw new NotFoundException(
        `Compte de trésorerie ${bankAccountId} introuvable pour cette filiale.`,
      );
    }

    const immediateCredit =
      account.accountType === AccountType.CAISSE ||
      account.accountType === AccountType.CASH_REGISTER;
    if (
      account.accountType === AccountType.CASH_REGISTER &&
      account.cashierId !== user.id
    ) {
      throw new ForbiddenException('Cette caisse ne vous est pas affectée.');
    }

    let balanceAfter: Prisma.Decimal | undefined;
    if (immediateCredit) {
      const updated = await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { balance: { increment: amount } },
        select: { balance: true },
      });
      balanceAfter = updated.balance;
    }

    const description = `Encaissement ${paymentMethod} — Commande ${orderId}${customerName ? ` — ${customerName}` : ''}`;
    const transaction = await tx.financialTransaction.create({
      data: {
        transactionDate: new Date(),
        description,
        amount,
        relatedDocumentId: orderId,
        subsidiaryId: user.subsidiaryId,
        financialTransactionType: TransactionType.RECETTE,
        treasuryAccountId: account.id,
        status: immediateCredit
          ? TransactionStatus.VALIDE
          : TransactionStatus.EN_ATTENTE,
        ...(user.id ? { createdByUserId: user.id } : {}),
        reference: transactionReference || paymentMethod,
        ...(balanceAfter !== undefined
          ? { balanceAfterSource: balanceAfter }
          : {}),
      },
    });

    if (immediateCredit && outbox) {
      await outbox.enqueue(tx, {
        eventType: 'TREASURY_INCOME',
        subsidiaryId: user.subsidiaryId,
        payload: {
          userId: user.id,
          operationDate: transaction.transactionDate.toISOString(),
          amount: Number(amount),
          description,
          sourceId: transaction.id,
          accountType: account.accountType,
        },
      });
    }

    return transaction;
  }

  return null;
}
