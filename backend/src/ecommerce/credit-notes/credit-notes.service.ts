import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AccountType,
  CreditNoteSettlementMode,
  CreditNoteStatus,
  CreditNoteType,
  CustomerInvoiceStatus,
  FiscalDocType,
  NotificationType,
  PaymentStatus,
  Prisma,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AccountingOutboxService } from '../../accounting/outbox/accounting-outbox.service';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { getActiveRole } from '../../common/auth/role/role-identity';
import { ID_PREFIXES } from '../../common/constants/id-prefixes.const';
import { paginate } from '../../common/pagination/pagination';
import { generateId } from '../../common/utils/generate-id.util';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import {
  resolveScopeContext,
  withSubsidiaryScope,
} from '../../common/utils/subsidiary-scope';
import { NotificationDispatcherService } from '../../notifications/notification-dispatcher.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { nextFiscalNumber } from '../invoices/fiscal-number';
import { getNetToPay } from '../taxes/withholdings';
import {
  ApproveCreditNoteDto,
  CreateCreditNoteDto,
  FindCreditNotesDto,
} from './dto/credit-note.dto';

const creditNoteInclude = {
  items: true,
  invoice: {
    select: {
      id: true,
      invoiceNumber: true,
      orderId: true,
      customerName: true,
      customerCompany: true,
      customerNiu: true,
      customerRccm: true,
      customerAddress: true,
      subsidiarySnapshot: true,
      totalTtc: true,
      netToPay: true,
      applyTax: true,
      taxRate: true,
    },
  },
} satisfies Prisma.CustomerCreditNoteInclude;

export type CreditNoteWithDetails = Prisma.CustomerCreditNoteGetPayload<{
  include: typeof creditNoteInclude;
}>;

@Injectable()
export class CreditNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: SystemAuditService,
    @Optional() private readonly outbox?: AccountingOutboxService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly dispatcher?: NotificationDispatcherService,
  ) {}

  async create(dto: CreateCreditNoteDto, user: JwtUser) {
    const scope = resolveScopeContext(user);
    return this.prisma.$transaction(
      async (tx) => {
        const invoice = await tx.customerInvoice.findFirst({
          where: withSubsidiaryScope({ id: dto.invoiceId }, scope),
          include: {
            items: true,
            subsidiary: { select: { id: true, code: true } },
            creditNotes: {
              where: {
                status: {
                  in: [CreditNoteStatus.APPROVED, CreditNoteStatus.ISSUED],
                },
              },
              select: { totalCredit: true },
            },
          },
        });
        if (!invoice) {
          throw new NotFoundException('Facture introuvable.');
        }
        if (!invoice.subsidiary.code) {
          throw new BadRequestException(
            'Renseignez le code court de la filiale avant d’émettre un avoir.',
          );
        }

        const alreadyCredited = invoice.creditNotes.reduce(
          (sum, cn) => sum.add(cn.totalCredit),
          new Decimal(0),
        );
        const remainingInvoiceTtc = invoice.totalTtc.sub(alreadyCredited);
        if (remainingInvoiceTtc.lte(0)) {
          throw new ConflictException(
            'Cette facture a déjà fait l’objet d’un avoir total.',
          );
        }

        const computed = this.computeAmounts(dto, invoice, remainingInvoiceTtc);
        const creditNoteNumber = await nextFiscalNumber(
          tx,
          { id: invoice.subsidiary.id, code: invoice.subsidiary.code },
          FiscalDocType.CREDIT_NOTE,
          new Date(),
        );

        const created = await tx.customerCreditNote.create({
          data: {
            id: generateId(ID_PREFIXES.CUSTOMERCREDITNOTE),
            creditNoteNumber,
            invoiceId: invoice.id,
            orderId: invoice.orderId,
            customerId: invoice.customerId,
            subsidiaryId: invoice.subsidiaryId,
            type: dto.type,
            reason: dto.reason.trim(),
            settlementMode: dto.settlementMode,
            status: CreditNoteStatus.DRAFT,
            subtotal: computed.subtotal,
            taxAmount: computed.taxAmount,
            airAmount: computed.airAmount,
            tvaRetainedAmount: computed.tvaRetainedAmount,
            totalCredit: computed.totalCredit,
            isLocked: false,
            createdById: user.id,
            items: { create: computed.items },
          },
          include: creditNoteInclude,
        });

        await this.audit.log(
          {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: getActiveRole(user),
            subsidiaryId: invoice.subsidiaryId,
            action: 'CREDIT_NOTE_CREATED',
            entityType: 'CustomerCreditNote',
            entityId: created.id,
            summary: `Avoir ${creditNoteNumber} créé (${created.totalCredit.toString()} FCFA) sur facture ${invoice.invoiceNumber}`,
          },
          tx,
        );

        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async approve(id: string, dto: ApproveCreditNoteDto, user: JwtUser) {
    const scope = resolveScopeContext(user);
    const issued = await this.prisma.$transaction(
      async (tx) => {
        const note = await tx.customerCreditNote.findFirst({
          where: withSubsidiaryScope({ id }, scope),
          include: {
            invoice: {
              include: {
                creditNotes: {
                  where: { status: CreditNoteStatus.ISSUED },
                  select: { totalCredit: true, settlementMode: true },
                },
              },
            },
            order: true,
          },
        });
        if (!note) {
          throw new NotFoundException('Facture d’avoir introuvable.');
        }
        if (note.status !== CreditNoteStatus.DRAFT || note.isLocked) {
          throw new ConflictException(
            'Cet avoir est déjà validé et verrouillé.',
          );
        }

        const alreadyCredited = note.invoice.creditNotes.reduce(
          (sum, c) => sum.add(c.totalCredit),
          new Decimal(0),
        );
        const totalCreditedAfter = alreadyCredited.add(note.totalCredit);
        if (totalCreditedAfter.greaterThan(note.invoice.totalTtc.add('0.05'))) {
          throw new ConflictException(
            'Le cumul des avoirs dépasse le montant total TTC de la facture.',
          );
        }

        let treasuryTransactionId: string | null = null;
        if (
          note.settlementMode === CreditNoteSettlementMode.REFUND &&
          dto.treasuryAccountId
        ) {
          treasuryTransactionId = await this.createRefundTransaction(
            tx,
            note,
            dto.treasuryAccountId,
            user,
          );
        }

        const now = new Date();
        const updated = await tx.customerCreditNote.update({
          where: { id: note.id },
          data: {
            status: CreditNoteStatus.ISSUED,
            isLocked: true,
            approvedById: user.id,
            approvedAt: now,
            ...(treasuryTransactionId ? { treasuryTransactionId } : {}),
          },
          include: creditNoteInclude,
        });

        // Met à jour la facture d'origine en CREDITED si l'avoir la solde intégralement
        if (
          note.type === CreditNoteType.FULL_CANCELLATION ||
          totalCreditedAfter.greaterThanOrEqualTo(
            note.invoice.totalTtc.sub('0.05'),
          )
        ) {
          await tx.customerInvoice.update({
            where: { id: note.invoiceId },
            data: { status: CustomerInvoiceStatus.CREDITED },
          });
        }

        // Si l'avoir vient en déduction de créance, recalcule le statut de paiement de la commande
        if (
          note.settlementMode === CreditNoteSettlementMode.REDUCE_RECEIVABLE
        ) {
          const reduceCredits = note.invoice.creditNotes
            .filter(
              (c) =>
                c.settlementMode === CreditNoteSettlementMode.REDUCE_RECEIVABLE,
            )
            .reduce((sum, c) => sum.add(c.totalCredit), new Decimal(0))
            .add(note.totalCredit);
          const orderNetToPay = getNetToPay(note.order);
          if (
            note.order.amountPaid
              .add(reduceCredits)
              .greaterThanOrEqualTo(orderNetToPay.sub('0.05'))
          ) {
            await tx.order.update({
              where: { id: note.orderId },
              data: { paymentStatus: PaymentStatus.PAID },
            });
          }
        }

        if (this.outbox) {
          await this.outbox.enqueue(tx, {
            eventType: 'CUSTOMER_CREDIT_NOTE',
            subsidiaryId: note.subsidiaryId,
            payload: {
              userId: user.id,
              operationDate: now.toISOString(),
              amount: note.totalCredit.toNumber(),
              taxAmount: note.taxAmount.toNumber(),
              airAmount: note.airAmount.toNumber(),
              tvaRetainedAmount: note.tvaRetainedAmount.toNumber(),
              description: `Avoir client ${note.creditNoteNumber} (${note.invoice.invoiceNumber})`,
              sourceId: note.id,
              thirdParty: {
                type: 'CUSTOMER',
                id: note.customerId,
                name: note.invoice.customerName,
              },
            },
          });
        }

        await this.audit.log(
          {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: getActiveRole(user),
            subsidiaryId: note.subsidiaryId,
            action: 'CREDIT_NOTE_APPROVED',
            entityType: 'CustomerCreditNote',
            entityId: note.id,
            summary: `Avoir ${note.creditNoteNumber} approuvé et verrouillé (${note.totalCredit.toString()} FCFA)`,
          },
          tx,
        );

        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.notifyCreditNoteIssued(issued);
    return issued;
  }

  private async notifyCreditNoteIssued(note: CreditNoteWithDetails) {
    if (!this.notifications && !this.dispatcher) return;
    try {
      const contact = this.prisma.contact?.findUnique
        ? await this.prisma.contact.findUnique({
            where: { id: note.customerId },
            select: { id: true, contactName: true, email: true, phone: true },
          })
        : null;
      if (this.dispatcher && contact) {
        await this.dispatcher.notifyCustomerMilestone({
          contactId: contact.id,
          recipientName: contact.contactName,
          email: contact.email,
          phone: contact.phone,
          orderId: note.orderId,
          type: NotificationType.CREDIT_NOTE_ISSUED,
          title: `Avoir ${note.creditNoteNumber} émis`,
          message: `Votre facture d’avoir ${note.creditNoteNumber} d’un montant de ${note.totalCredit.toString()} FCFA sur la facture ${note.invoice.invoiceNumber} a été validée.`,
          event: 'credit_note.issued',
          ctaLabel: 'Consulter mon espace client',
          ctaPath: '/account',
          extraData: {
            creditNoteId: note.id,
            creditNoteNumber: note.creditNoteNumber,
            invoiceNumber: note.invoice.invoiceNumber,
          },
        });
      }
      if (this.notifications) {
        await Promise.all([
          this.notifications.notifyUsersByRole(
            note.subsidiaryId,
            UserRole.CAISSIER,
            {
              title: 'Facture d’avoir validée',
              message: `L’avoir ${note.creditNoteNumber} (${note.invoice.invoiceNumber}) de ${note.totalCredit.toString()} FCFA a été approuvé.`,
              type: NotificationType.CREDIT_NOTE_ISSUED,
              orderId: note.orderId,
              data: {
                event: 'credit_note.issued',
                creditNoteId: note.id,
                orderId: note.orderId,
                subsidiaryId: note.subsidiaryId,
              },
            },
          ),
          this.notifications.notifyUsersByRole(
            note.subsidiaryId,
            UserRole.FINANCIAL_DIRECTOR,
            {
              title: 'Facture d’avoir validée',
              message: `L’avoir ${note.creditNoteNumber} (${note.invoice.invoiceNumber}) de ${note.totalCredit.toString()} FCFA a été approuvé.`,
              type: NotificationType.CREDIT_NOTE_ISSUED,
              orderId: note.orderId,
              data: {
                event: 'credit_note.issued',
                creditNoteId: note.id,
                orderId: note.orderId,
                subsidiaryId: note.subsidiaryId,
              },
            },
          ),
        ]);
      }
    } catch {
      // Ne jamais faire échouer l'approbation sur erreur de notification.
    }
  }

  async findAll(user: JwtUser, query: FindCreditNotesDto) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    return paginate<CreditNoteWithDetails>(
      this.prisma.customerCreditNote as never,
      {
        where: {
          ...this.readScope(user),
          ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
          ...(query.orderId ? { orderId: query.orderId } : {}),
          ...(query.search
            ? {
                OR: [
                  { creditNoteNumber: contains },
                  { reason: contains },
                  { invoice: { invoiceNumber: contains } },
                ],
              }
            : {}),
        },
        include: creditNoteInclude,
        orderBy: { createdAt: 'desc' },
      },
      query,
    );
  }

  async findOne(id: string, user: JwtUser) {
    const note = await this.prisma.customerCreditNote.findFirst({
      where: { id, ...this.readScope(user) },
      include: creditNoteInclude,
    });
    if (!note) throw new NotFoundException('Facture d’avoir introuvable.');
    return note;
  }

  private readScope(user: JwtUser): Prisma.CustomerCreditNoteWhereInput {
    return withSubsidiaryScope(
      getActiveRole(user) === UserRole.COMMERCIAL
        ? { order: { salesRepId: user.id } }
        : {},
      resolveScopeContext(user),
    );
  }

  private async createRefundTransaction(
    tx: Prisma.TransactionClient,
    note: {
      id: string;
      creditNoteNumber: string;
      orderId: string;
      subsidiaryId: string;
      totalCredit: Decimal;
      airAmount: Decimal;
      tvaRetainedAmount: Decimal;
    },
    treasuryAccountId: string,
    user: JwtUser,
  ): Promise<string> {
    const account = await tx.treasuryAccount.findFirst({
      where: { id: treasuryAccountId, subsidiaryId: note.subsidiaryId },
    });
    if (!account) {
      throw new NotFoundException('Compte de trésorerie introuvable.');
    }

    const refundAmount = Decimal.max(
      0,
      note.totalCredit.sub(note.airAmount).sub(note.tvaRetainedAmount),
    ).toDecimalPlaces(2);
    const isCashImmediate =
      account.accountType === AccountType.CASH_REGISTER ||
      account.accountType === AccountType.CAISSE ||
      account.accountType === AccountType.EXPENSE_BOX;

    if (
      account.accountType === AccountType.CASH_REGISTER &&
      account.cashierId !== user.id &&
      getActiveRole(user) !== UserRole.ADMIN &&
      getActiveRole(user) !== UserRole.FINANCIAL_DIRECTOR
    ) {
      throw new ForbiddenException('Caisse non autorisée.');
    }

    let balanceAfter: Decimal | undefined;
    if (isCashImmediate) {
      if (account.balance.lessThan(refundAmount)) {
        throw new BadRequestException(
          `Solde insuffisant sur ${account.accountName} pour rembourser ${refundAmount.toString()} FCFA.`,
        );
      }
      const updatedAcc = await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { balance: { decrement: refundAmount } },
        select: { balance: true },
      });
      balanceAfter = updatedAcc.balance;
    }

    const description = `Remboursement avoir ${note.creditNoteNumber} (Cmd ${note.orderId})`;
    const transaction = await tx.financialTransaction.create({
      data: {
        transactionDate: new Date(),
        description,
        amount: refundAmount,
        relatedDocumentId: note.orderId,
        subsidiaryId: note.subsidiaryId,
        financialTransactionType: TransactionType.DEPENSE,
        treasuryAccountId: account.id,
        status: isCashImmediate
          ? TransactionStatus.VALIDE
          : TransactionStatus.EN_ATTENTE,
        createdByUserId: user.id,
        reference: note.creditNoteNumber,
        ...(balanceAfter !== undefined
          ? { balanceAfterSource: balanceAfter }
          : {}),
      },
    });

    if (isCashImmediate && this.outbox) {
      await this.outbox.enqueue(tx, {
        eventType: 'TREASURY_EXPENSE',
        subsidiaryId: note.subsidiaryId,
        payload: {
          userId: user.id,
          operationDate: transaction.transactionDate.toISOString(),
          amount: refundAmount.toNumber(),
          description,
          sourceId: transaction.id,
          accountType: account.accountType,
        },
      });
    }

    return transaction.id;
  }

  private computeAmounts(
    dto: CreateCreditNoteDto,
    invoice: {
      totalTtc: Decimal;
      subtotal: Decimal;
      taxAmount: Decimal;
      airAmount: Decimal;
      tvaRetainedAmount: Decimal;
      taxRate: Decimal;
      applyTax: boolean;
      items: Array<{
        id: string;
        productId: string | null;
        description: string;
        quantity: number;
        unitPrice: Decimal;
        total: Decimal;
      }>;
    },
    remainingInvoiceTtc: Decimal,
  ) {
    const ratioForTtc = (targetTtc: Decimal) =>
      invoice.totalTtc.gt(0) ? targetTtc.div(invoice.totalTtc) : new Decimal(0);

    if (dto.type === CreditNoteType.FULL_CANCELLATION) {
      const ratio = ratioForTtc(remainingInvoiceTtc);
      return {
        subtotal: invoice.subtotal.mul(ratio).toDecimalPlaces(2),
        taxAmount: invoice.taxAmount.mul(ratio).toDecimalPlaces(2),
        airAmount: invoice.airAmount.mul(ratio).toDecimalPlaces(2),
        tvaRetainedAmount: invoice.tvaRetainedAmount
          .mul(ratio)
          .toDecimalPlaces(2),
        totalCredit: remainingInvoiceTtc.toDecimalPlaces(2),
        items: invoice.items.map((item) => ({
          invoiceItemId: item.id,
          productId: item.productId,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })),
      };
    }

    if (dto.type === CreditNoteType.PARTIAL_RETURN) {
      if (!dto.items?.length) {
        throw new BadRequestException(
          'Sélectionnez au moins un article pour un avoir sur retour partiel.',
        );
      }
      const itemMap = new Map(invoice.items.map((it) => [it.id, it]));
      let subtotal = new Decimal(0);
      const itemsData = dto.items.map((input) => {
        const source = input.invoiceItemId
          ? itemMap.get(input.invoiceItemId)
          : undefined;
        if (input.invoiceItemId && !source) {
          throw new BadRequestException('Article de facture introuvable.');
        }
        if (source && input.quantity > source.quantity) {
          throw new BadRequestException(
            `La quantité retournée pour "${source.description}" dépasse celle facturée.`,
          );
        }
        const unitPrice = new Decimal(input.unitPrice);
        const lineTotal = unitPrice.mul(input.quantity).toDecimalPlaces(2);
        subtotal = subtotal.add(lineTotal);
        return {
          invoiceItemId: source?.id ?? null,
          productId: source?.productId ?? null,
          description: (
            input.description ??
            source?.description ??
            'Article retourné'
          ).slice(0, 255),
          quantity: input.quantity,
          unitPrice,
          total: lineTotal,
        };
      });

      const vatRate = invoice.applyTax ? invoice.taxRate : new Decimal(0);
      const taxAmount = subtotal.mul(vatRate).toDecimalPlaces(2);
      const totalCredit = subtotal.add(taxAmount).toDecimalPlaces(2);
      if (totalCredit.greaterThan(remainingInvoiceTtc.add('0.05'))) {
        throw new BadRequestException(
          'Le montant de l’avoir dépasse le reste disponible sur la facture.',
        );
      }
      const ratio = ratioForTtc(totalCredit);
      return {
        subtotal: subtotal.toDecimalPlaces(2),
        taxAmount,
        airAmount: invoice.airAmount.mul(ratio).toDecimalPlaces(2),
        tvaRetainedAmount: invoice.tvaRetainedAmount
          .mul(ratio)
          .toDecimalPlaces(2),
        totalCredit,
        items: itemsData,
      };
    }

    // COMMERCIAL_DISCOUNT
    if (!dto.amount || dto.amount <= 0) {
      throw new BadRequestException(
        'Indiquez le montant TTC du rabais commercial.',
      );
    }
    const totalCredit = new Decimal(dto.amount).toDecimalPlaces(2);
    if (totalCredit.greaterThan(remainingInvoiceTtc.add('0.05'))) {
      throw new BadRequestException(
        'Le montant de l’avoir dépasse le reste disponible sur la facture.',
      );
    }
    const ratio = ratioForTtc(totalCredit);
    const subtotal = invoice.subtotal.mul(ratio).toDecimalPlaces(2);
    const taxAmount = totalCredit.sub(subtotal).toDecimalPlaces(2);
    return {
      subtotal,
      taxAmount: Decimal.max(0, taxAmount),
      airAmount: invoice.airAmount.mul(ratio).toDecimalPlaces(2),
      tvaRetainedAmount: invoice.tvaRetainedAmount
        .mul(ratio)
        .toDecimalPlaces(2),
      totalCredit,
      items: [
        {
          description: `Rabais / Geste commercial : ${dto.reason.trim()}`.slice(
            0,
            255,
          ),
          quantity: 1,
          unitPrice: subtotal,
          total: subtotal,
        },
      ],
    };
  }
}
