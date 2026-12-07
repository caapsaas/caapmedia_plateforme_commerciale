import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PayrollChargePaymentStatus,
  Prisma,
  TaxDeclaration,
  TaxDeclarationStatus,
  TaxDeclarationType,
  TransactionStatus,
  TransactionType,
  TreasuryAccount,
} from '@prisma/client';
import { AccountingOutboxService } from 'src/accounting/outbox/accounting-outbox.service';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  PAYROLL_CHARGE_TYPES,
  settleVat,
  TREASURY_TYPE_BY_DECLARATION,
} from './declaration-rules';
import { PayDeclarationDto } from './dto/tax-declaration.dto';

type Tx = Prisma.TransactionClient;

const periodKey = (declaration: TaxDeclaration) =>
  `${declaration.year}-${String(declaration.month).padStart(2, '0')}`;

/**
 * Paiement d'une déclaration approuvée : débite la trésorerie, solde les
 * charges de paie concernées ou la TVA du mois, et passe les écritures.
 */
@Injectable()
export class TaxDeclarationPaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingOutbox: AccountingOutboxService,
  ) {}

  async pay(
    user: JwtUser,
    declaration: TaxDeclaration,
    dto: PayDeclarationDto,
  ) {
    if (!declaration.approvedAt || declaration.paidAt) {
      throw new ConflictException(
        'Seule une déclaration approuvée et non réglée peut être payée.',
      );
    }
    const penalty = dto.penaltyAmount ?? 0;
    const totalDue = Number(declaration.calculatedAmount) + penalty;
    const paidAt = new Date(dto.transactionDate);
    return this.prisma.$transaction(async (tx) => {
      const claim = await tx.taxDeclaration.updateMany({
        where: { id: declaration.id, paidAt: null },
        data: {
          status: TaxDeclarationStatus.PAID,
          paidAt,
          paidById: user.id,
          penaltyAmount: penalty,
          totalDue,
        },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Cette déclaration vient d’être réglée.');
      }
      const treasury =
        totalDue > 0
          ? await this.loadTreasury(tx, declaration, dto)
          : undefined;
      const transactionId = treasury
        ? await this.debitTreasury(
            tx,
            user,
            declaration,
            treasury,
            totalDue,
            dto,
          )
        : undefined;
      await this.book(tx, user, declaration, {
        penalty,
        paidAt,
        treasury,
        transactionId,
      });
      return tx.taxDeclaration.update({
        where: { id: declaration.id },
        data: { financialTransactionId: transactionId },
      });
    });
  }

  private async loadTreasury(
    tx: Tx,
    declaration: TaxDeclaration,
    dto: PayDeclarationDto,
  ): Promise<TreasuryAccount> {
    if (!dto.treasuryAccountId) {
      throw new BadRequestException('Choisissez le compte de paiement.');
    }
    const treasury = await tx.treasuryAccount.findUnique({
      where: { id: dto.treasuryAccountId },
    });
    if (!treasury || treasury.subsidiaryId !== declaration.subsidiaryId) {
      throw new NotFoundException('Compte de trésorerie introuvable.');
    }
    return treasury;
  }

  private async debitTreasury(
    tx: Tx,
    user: JwtUser,
    declaration: TaxDeclaration,
    treasury: TreasuryAccount,
    amount: number,
    dto: PayDeclarationDto,
  ): Promise<string> {
    const debit = await tx.treasuryAccount.updateMany({
      where: { id: treasury.id, balance: { gte: amount } },
      data: { balance: { decrement: amount } },
    });
    if (debit.count !== 1) {
      throw new BadRequestException(
        `Solde insuffisant dans le compte "${treasury.accountName}".`,
      );
    }
    const { balance } = await tx.treasuryAccount.findUniqueOrThrow({
      where: { id: treasury.id },
      select: { balance: true },
    });
    const transaction = await tx.financialTransaction.create({
      data: {
        transactionDate: new Date(dto.transactionDate),
        description: `Déclaration ${declaration.type} ${periodKey(declaration)}`,
        amount,
        subsidiaryId: declaration.subsidiaryId,
        financialTransactionType: TransactionType.DEPENSE,
        treasuryAccountId: treasury.id,
        sourceAccountId: treasury.id,
        status: TransactionStatus.VALIDE,
        treasuryType: TREASURY_TYPE_BY_DECLARATION[declaration.type],
        reference: dto.reference?.trim() || declaration.declarationNumber,
        relatedDocumentId: declaration.id,
        createdByUserId: user.id,
        approvedByUserId: user.id,
        approvedAt: new Date(),
        balanceBeforeSource: treasury.balance,
        balanceAfterSource: balance,
      },
    });
    return transaction.id;
  }

  private async book(
    tx: Tx,
    user: JwtUser,
    declaration: TaxDeclaration,
    payment: {
      penalty: number;
      paidAt: Date;
      treasury?: TreasuryAccount;
      transactionId?: string;
    },
  ): Promise<void> {
    if (declaration.type !== TaxDeclarationType.TVA_NETTE) {
      await this.settlePayrollCharges(tx, user, declaration, payment);
    }
    const vat =
      declaration.type === TaxDeclarationType.TVA_NETTE
        ? settleVat({
            vatCollected: Number(declaration.vatCollected),
            vatDeductible: Number(declaration.vatDeductible),
            creditBroughtForward: Number(declaration.vatCreditBroughtForward),
          })
        : undefined;
    const amount = (vat?.netDue ?? 0) + payment.penalty;
    if (!vat?.deductibleUsed && amount === 0) return;
    await this.accountingOutbox.enqueue(tx, {
      eventType: 'TAX_DECLARATION_PAYMENT',
      subsidiaryId: declaration.subsidiaryId,
      payload: {
        userId: user.id,
        operationDate: payment.paidAt.toISOString(),
        amount,
        vatCollected: vat ? Number(declaration.vatCollected) : 0,
        deductibleUsed: vat?.deductibleUsed ?? 0,
        penaltyAmount: payment.penalty,
        accountType: payment.treasury?.accountType,
        treasuryAccountId: payment.treasury?.id,
        description: `Déclaration ${declaration.type} ${periodKey(declaration)}`,
        sourceId: declaration.id,
      },
    });
  }

  /** Les charges de paie du mois sont soldées une à une (écriture existante). */
  private async settlePayrollCharges(
    tx: Tx,
    user: JwtUser,
    declaration: TaxDeclaration,
    payment: {
      paidAt: Date;
      transactionId?: string;
      treasury?: TreasuryAccount;
    },
  ): Promise<void> {
    const charges = await tx.payrollChargePayment.findMany({
      where: {
        subsidiaryId: declaration.subsidiaryId,
        month: periodKey(declaration),
        chargeType: { in: PAYROLL_CHARGE_TYPES[declaration.type] ?? [] },
        status: { not: PayrollChargePaymentStatus.PAID },
      },
    });
    for (const charge of charges) {
      const remaining = Number(charge.grossAmount) - Number(charge.paidAmount);
      await tx.payrollChargePayment.update({
        where: { id: charge.id },
        data: {
          status: PayrollChargePaymentStatus.PAID,
          paidAmount: charge.grossAmount,
          paymentDate: payment.paidAt,
          bankTransferId: payment.transactionId,
          declarationNumber: declaration.declarationNumber,
        },
      });
      if (remaining <= 0) continue;
      await this.accountingOutbox.enqueue(tx, {
        eventType: 'CHARGE_PAYMENT_ENTRY',
        subsidiaryId: declaration.subsidiaryId,
        payload: {
          userId: user.id,
          operationDate: payment.paidAt.toISOString(),
          amount: remaining,
          description: `Paiement ${charge.chargeType} - ${charge.month}`,
          sourceId: charge.id,
          accountType: payment.treasury?.accountType,
          treasuryAccountId: payment.treasury?.id,
        },
      });
    }
  }
}
