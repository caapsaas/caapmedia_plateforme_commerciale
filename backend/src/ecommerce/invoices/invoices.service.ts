import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  ClientType,
  CustomerInvoiceStatus,
  FiscalDocType,
  MarginApprovalStatus,
  NotificationType,
  OrderStatus,
  PaymentStatus,
  Prisma,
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
import { allocateProportionally } from '../discount.util';
import { getNetToPay } from '../taxes/withholdings';
import { FindInvoicesDto } from './dto/find-invoices.dto';
import { nextFiscalNumber } from './fiscal-number';

const CONCURRENCY_ERRORS = ['P2002', 'P2034'];
const UNAPPROVED_MARGINS: MarginApprovalStatus[] = [
  MarginApprovalStatus.PENDING_APPROVAL,
  MarginApprovalStatus.REJECTED,
];

const orderInclude = {
  orderItems: { include: { product: { select: { name: true } } } },
  customer: true,
  subsidiary: true,
  customerInvoice: { select: { id: true } },
} satisfies Prisma.OrderInclude;
type InvoiceableOrder = Prisma.OrderGetPayload<{
  include: typeof orderInclude;
}>;

const invoiceInclude = {
  items: true,
  order: { select: { amountPaid: true, paymentStatus: true } },
} satisfies Prisma.CustomerInvoiceInclude;
export type InvoiceWithDetails = Prisma.CustomerInvoiceGetPayload<{
  include: typeof invoiceInclude;
}>;

const STATUS_BY_PAYMENT: Record<PaymentStatus, CustomerInvoiceStatus> = {
  UNPAID: CustomerInvoiceStatus.ISSUED,
  PARTIALLY_PAID: CustomerInvoiceStatus.PARTIALLY_PAID,
  PAID: CustomerInvoiceStatus.PAID,
};

/** Factures définitives : création unique, aucune modification ni suppression. */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: AccountingOutboxService,
    private readonly audit: SystemAuditService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly dispatcher?: NotificationDispatcherService,
  ) {}

  async issueFromOrder(orderId: string, user: JwtUser) {
    const scope = withSubsidiaryScope(
      { id: orderId },
      resolveScopeContext(user),
    );
    try {
      const invoice = await this.prisma.$transaction(
        async (tx) => {
          const order = await tx.order.findFirst({
            where: scope,
            include: orderInclude,
          });
          if (!order) throw new NotFoundException('Commande introuvable.');
          const code = this.assertInvoiceable(order);
          const created = await this.createInvoice(tx, order, code, user);
          await this.recordIssue(tx, created, user);
          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      await this.notifyInvoiceIssued(invoice);
      return this.present(invoice);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        CONCURRENCY_ERRORS.includes(error.code)
      ) {
        throw new ConflictException(
          'La commande vient de changer ou d’être facturée. Actualisez la page.',
        );
      }
      throw error;
    }
  }

  async findAll(user: JwtUser, query: FindInvoicesDto) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    const result = await paginate<InvoiceWithDetails>(
      this.prisma.customerInvoice as never,
      {
        where: {
          ...this.readScope(user),
          ...(query.orderId ? { orderId: query.orderId } : {}),
          ...(query.search
            ? {
                OR: [
                  { invoiceNumber: contains },
                  { customerName: contains },
                  { customerCompany: contains },
                ],
              }
            : {}),
        },
        include: invoiceInclude,
        orderBy: { issuedAt: 'desc' },
      },
      query,
    );
    return { ...result, data: result.data.map((row) => this.present(row)) };
  }

  async findOne(id: string, user: JwtUser) {
    const invoice = await this.prisma.customerInvoice.findFirst({
      where: { id, ...this.readScope(user) },
      include: invoiceInclude,
    });
    if (!invoice) throw new NotFoundException('Facture introuvable.');
    return this.present(invoice);
  }

  // Un commercial ne consulte que les factures de ses propres commandes.
  private readScope(user: JwtUser): Prisma.CustomerInvoiceWhereInput {
    return withSubsidiaryScope(
      getActiveRole(user) === UserRole.COMMERCIAL
        ? { order: { salesRepId: user.id } }
        : {},
      resolveScopeContext(user),
    );
  }

  /** Les encaissements restent portés par la commande, seule source fiable. */
  private present(invoice: InvoiceWithDetails): InvoiceWithDetails {
    return {
      ...invoice,
      amountPaid: invoice.order.amountPaid,
      status:
        invoice.status === CustomerInvoiceStatus.CREDITED
          ? invoice.status
          : STATUS_BY_PAYMENT[invoice.order.paymentStatus],
    };
  }

  private assertInvoiceable(order: InvoiceableOrder): string {
    if (order.customerInvoice) {
      throw new ConflictException('Cette commande est déjà facturée.');
    }
    if (order.status === OrderStatus.CANCELLED) {
      throw new ConflictException(
        'Une commande annulée ne peut pas être facturée.',
      );
    }
    if (UNAPPROVED_MARGINS.includes(order.marginStatus)) {
      throw new ConflictException(
        'La marge doit être approuvée avant la facturation.',
      );
    }
    if (!order.orderItems.length || order.totalAmount.lte(0)) {
      throw new BadRequestException(
        'La commande doit contenir un article et un montant positif.',
      );
    }
    const { code, niu, rccm } = order.subsidiary;
    if (!code || !niu.trim() || !rccm.trim()) {
      throw new BadRequestException(
        'Renseignez le code, le NIU et le RCCM de la filiale avant de facturer.',
      );
    }
    if (
      order.customer.clientType === ClientType.B2B &&
      !order.customer.niu?.trim()
    ) {
      throw new BadRequestException(
        'Le NIU de ce client professionnel est requis pour facturer.',
      );
    }
    return code;
  }

  private async createInvoice(
    tx: Prisma.TransactionClient,
    order: InvoiceableOrder,
    code: string,
    user: JwtUser,
  ) {
    const { customer, subsidiary } = order;
    const issuedAt = new Date();
    const isTvaExempt = !order.applyTax && customer.isTvaExempt;
    return tx.customerInvoice.create({
      data: {
        id: generateId(ID_PREFIXES.CUSTOMERINVOICE),
        invoiceNumber: await nextFiscalNumber(
          tx,
          { id: subsidiary.id, code },
          FiscalDocType.INVOICE,
          issuedAt,
        ),
        orderId: order.id,
        customerId: customer.id,
        subsidiaryId: subsidiary.id,
        issuedById: user.id,
        issuedAt,
        dueDate: order.paymentDueDate,
        subsidiarySnapshot: {
          name: subsidiary.subsidiaryName,
          legalName: subsidiary.legalName,
          brandName: subsidiary.brandName,
          activityLine1: subsidiary.activityLine1,
          activityLine2: subsidiary.activityLine2,
          documentPhone: subsidiary.documentPhone,
          documentEmail: subsidiary.documentEmail,
          address: subsidiary.address,
          phone: subsidiary.phone,
          email: subsidiary.email,
          niu: subsidiary.niu,
          rccm: subsidiary.rccm,
          taxCenter: subsidiary.taxCenter,
          taxRegime: subsidiary.taxRegime,
          shareCapital: subsidiary.shareCapital.toString(),
          bankName: subsidiary.bankName,
          accountNumber: subsidiary.accountNumber,
        },
        customerName: order.customerName,
        customerCompany: customer.company,
        customerNiu: customer.niu,
        customerRccm: customer.rccm,
        customerAddress: customer.address,
        grossSubtotal: order.subtotal,
        subtotal: order.subtotal,
        applyTax: order.applyTax,
        // Les anciennes commandes portent un taux arrondi à 0.19.
        taxRate: order.applyTax
          ? order.taxAmount.div(order.subtotal).toDecimalPlaces(4)
          : new Decimal(0),
        taxAmount: order.taxAmount,
        isTvaExempt,
        tvaExemptionReason: isTvaExempt ? customer.tvaExemptionReason : null,
        airRate: order.airRate,
        airAmount: order.airAmount,
        tvaRetainedRate: order.vatWithholdingRate,
        tvaRetainedAmount: order.vatWithheldAmount,
        totalTtc: order.totalAmount,
        netToPay: getNetToPay(order),
        amountPaid: order.amountPaid,
        status: STATUS_BY_PAYMENT[order.paymentStatus],
        items: { create: this.buildItems(order) },
      },
      include: invoiceInclude,
    });
  }

  /**
   * Les lignes sont TTC si la commande vient d'une proforma, HT sinon. Répartir
   * le sous-total HT, remises déduites, garantit des lignes toujours exactes.
   */
  private buildItems({ orderItems, subtotal }: InvoiceableOrder) {
    const totals = allocateProportionally(
      subtotal,
      orderItems.map((item) => item.total),
    );
    return orderItems.map((item, index) => ({
      productId: item.productId,
      description: item.product?.name ?? 'Article',
      quantity: item.quantity,
      unitPrice: totals[index].div(item.quantity).toDecimalPlaces(2),
      total: totals[index],
      specValues: item.specValues ?? undefined,
    }));
  }

  private async recordIssue(
    tx: Prisma.TransactionClient,
    invoice: InvoiceWithDetails,
    user: JwtUser,
  ) {
    const { id, invoiceNumber, subsidiaryId } = invoice;
    await this.outbox.enqueue(tx, {
      eventType: 'SALE_PAID',
      subsidiaryId,
      payload: {
        userId: user.id,
        operationDate: invoice.issuedAt.toISOString(),
        amount: invoice.totalTtc.toNumber(),
        taxAmount: invoice.taxAmount.toNumber(),
        airAmount: invoice.airAmount.toNumber(),
        tvaRetainedAmount: invoice.tvaRetainedAmount.toNumber(),
        description: `Facture ${invoiceNumber}`,
        sourceId: id,
        thirdParty: {
          type: 'CUSTOMER',
          id: invoice.customerId,
          name: invoice.customerName,
        },
      },
    });
    await this.audit.log(
      {
        actorId: user.id,
        actorEmail: user.email,
        actorRole: getActiveRole(user),
        subsidiaryId,
        action: 'INVOICE_ISSUED',
        entityType: 'CustomerInvoice',
        entityId: id,
        summary: `Facture ${invoiceNumber} émise pour la commande ${invoice.orderId}`,
      },
      tx,
    );
  }

  private async notifyInvoiceIssued(invoice: InvoiceWithDetails) {
    if (!this.notifications && !this.dispatcher) return;
    try {
      const contact = this.prisma.contact?.findUnique
        ? await this.prisma.contact.findUnique({
            where: { id: invoice.customerId },
            select: { id: true, contactName: true, email: true, phone: true },
          })
        : null;
      if (this.dispatcher && contact) {
        await this.dispatcher.notifyCustomerMilestone({
          contactId: contact.id,
          recipientName: contact.contactName,
          email: contact.email,
          phone: contact.phone,
          orderId: invoice.orderId,
          type: NotificationType.INVOICE_ISSUED,
          title: `Facture ${invoice.invoiceNumber} disponible`,
          message: `Votre facture ${invoice.invoiceNumber} d’un montant net à payer de ${invoice.netToPay.toString()} FCFA a été émise.`,
          event: 'invoice.issued',
          ctaLabel: 'Télécharger ma facture',
          ctaPath: '/account',
          extraData: {
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
          },
        });
      }
      if (this.notifications) {
        await Promise.all([
          this.notifications.notifyUsersByRole(
            invoice.subsidiaryId,
            UserRole.CAISSIER,
            {
              title: 'Facture définitive émise',
              message: `La facture ${invoice.invoiceNumber} (${invoice.customerName}) a été générée.`,
              type: NotificationType.INVOICE_ISSUED,
              orderId: invoice.orderId,
              data: {
                event: 'invoice.issued',
                invoiceId: invoice.id,
                orderId: invoice.orderId,
                subsidiaryId: invoice.subsidiaryId,
              },
            },
          ),
          this.notifications.notifyUsersByRole(
            invoice.subsidiaryId,
            UserRole.COMMERCIAL,
            {
              title: 'Facture définitive émise',
              message: `La facture ${invoice.invoiceNumber} (${invoice.customerName}) a été générée.`,
              type: NotificationType.INVOICE_ISSUED,
              orderId: invoice.orderId,
              data: {
                event: 'invoice.issued',
                invoiceId: invoice.id,
                orderId: invoice.orderId,
                subsidiaryId: invoice.subsidiaryId,
              },
            },
          ),
        ]);
      }
    } catch {
      // Les erreurs de notification ne doivent pas bloquer l'émission de facture.
    }
  }
}
