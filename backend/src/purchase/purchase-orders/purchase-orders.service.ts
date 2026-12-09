import { MaterialNeedsService } from '../material-needs/material-needs.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { SystemAuditService } from 'src/common/audit/system-audit.service';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import {
  getActiveRole,
  isSuperAdmin as checkSuperAdmin,
} from 'src/common/auth/role/role-identity';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { applyValuedEntry } from '../stock-movements/stock-valuation';
import {
  CreatePurchaseOrderDto,
  UpdatePurchaseOrderStatusDto,
} from './dto/create-purchase-order.dto';
import {
  DebtStatus,
  ItemType,
  PaymentStatus,
  Prisma,
  PurchaseNonConformityAction,
  PurchaseOrderStatus,
  SupplierCreditNoteStatus,
  User,
} from '@prisma/client';
import { paginate } from 'src/common/pagination/pagination';
import {
  endOfDateInput,
  lastCalendarDays,
  startOfDateInput,
} from 'src/common/utils/date-period.util';
import { Decimal } from '@prisma/client/runtime/library';
import {
  FindAllPurchaseOrdersDto,
  OrderPeriod,
} from './dto/find-all-purchase-orders.dto';
import {
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  subMonths,
} from 'date-fns';
import { CloseRemainderDto, ReceiveItemsDto } from './dto/receive-items.dto';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { randomUUID } from 'crypto';
import { AccountingOutboxService } from 'src/accounting/outbox/accounting-outbox.service';
import { resolveVat } from 'src/ecommerce/taxes/tax-settings';
import { vatOnTop } from 'src/ecommerce/taxes/purchase-vat';

/** Taux de TVA figé sur le bon de commande (0 si non assujetti). */
const orderVatRate = (order: {
  applyTax: boolean;
  taxRate: Decimal | null;
}): number => (order.applyTax ? Number(order.taxRate ?? 0) : 0);

// Include partagé entre findAll/findOne — sert aussi à typer précisément
// l'entrée de mapToResponse (voir plus bas) sans recourir à `any`.
const purchaseOrderInclude = {
  supplier: true,
  // Nécessaire pour la colonne "Filiale" (vue consolidée SUPER_ADMIN).
  subsidiary: true,
  purchaseOrderItems: {
    include: {
      purchaseUnit: true,
      product: { include: { baseUnit: true } },
    },
  },
  purchaseOrderHistory: { orderBy: { eventDate: 'desc' as const } },
  nonConformities: { orderBy: { createdAt: 'desc' as const } },
  needRequest: { select: { id: true, title: true } },
  // Nécessaire côté frontend pour retrouver la dette liée (paiement via
  // DebtsService.paySupplierDebt, voir Purchasing.tsx).
  supplierDebts: true,
} satisfies Prisma.PurchaseOrderInclude;

type PurchaseOrderWithRelations = Prisma.PurchaseOrderGetPayload<{
  include: typeof purchaseOrderInclude;
}>;

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingOutbox: AccountingOutboxService,
    @Optional() private readonly audit?: SystemAuditService,
    @Optional() private readonly materialNeeds?: MaterialNeedsService,
  ) {}

  /**
   * Créer un bon de commande fournisseur
   * @param createPurchaseOrderDto Dto de création de bon de commande
   * @param user Utilisateur connecté
   * @returns Bon de commande créé
   */
  async create(
    createPurchaseOrderDto: CreatePurchaseOrderDto,
    authenticatedUser: User,
  ) {
    const { supplierId, expectedDeliveryDate, paymentTerms, items } =
      createPurchaseOrderDto;
    const { subsidiaryId } = authenticatedUser;

    if (!items || items.length === 0) {
      throw new BadRequestException(
        'Un bon de commande doit contenir au moins un article.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // Récupérer le nom complet de l'utilisateur pour l'historique
      const fullUser = await tx.user.findUnique({
        where: { id: authenticatedUser.id },
        select: { userName: true },
      });
      if (!fullUser) {
        throw new NotFoundException('Utilisateur authentifié non trouvé.');
      }
      const userNameForHistory = fullUser.userName;

      // 1. Valider le fournisseur
      const supplier = await tx.supplier.findUnique({
        where: { id: supplierId },
      });

      if (!supplier || supplier.subsidiaryId !== subsidiaryId) {
        throw new NotFoundException(
          `Fournisseur avec l'ID "${supplierId}" non trouvé dans cette filiale.`,
        );
      }

      // 2. Valider les produits et calculer le montant total
      const productIds = items.map((item) => item.productId);
      const products = await tx.item.findMany({
        where: { id: { in: productIds }, type: ItemType.STOCK_PRODUCT },
      });

      if (products.length !== productIds.length) {
        throw new NotFoundException(
          'Un ou plusieurs produits sont introuvables.',
        );
      }

      const subtotal = items.reduce((sum, item) => {
        const itemTotal = new Decimal(item.purchasePrice).mul(item.quantity);
        return sum.add(itemTotal);
      }, new Decimal(0));
      // Prix saisis HT ; la TVA dépend du réglage de la filiale (Configuration).
      const vat = await resolveVat(
        tx,
        subsidiaryId,
        createPurchaseOrderDto.applyTax,
      );
      const amounts = vatOnTop(Number(subtotal), Number(vat.rate));
      const totalAmount = new Decimal(amounts.total);

      // 3. Créer le bon de commande et ses dépendances
      const purchaseOrder = await tx.purchaseOrder.create({
        data: {
          supplierName: supplier.supplierName,
          orderDate: new Date(),
          expectedDeliveryDate: new Date(expectedDeliveryDate),
          totalAmount,
          subtotal: amounts.subtotal,
          taxAmount: amounts.taxAmount,
          applyTax: vat.applyTax,
          taxRate: vat.applyTax ? vat.rate : null,
          vatDeductible: vat.applyTax,
          amountPaid: 0,
          status: PurchaseOrderStatus.ORDERED,
          paymentStatus: PaymentStatus.UNPAID,
          paymentTerms,
          supplier: { connect: { id: supplierId } },
          subsidiary: { connect: { id: subsidiaryId } },
          purchaseOrderItems: {
            create: items.map((item) => ({
              productName:
                products.find((p) => p.id === item.productId)?.name ||
                'Produit inconnu', // Ajout d'une valeur par défaut
              quantity: item.quantity,
              quantityReceived: 0,
              purchasePrice: item.purchasePrice,
              productId: item.productId,
              purchaseUnitId: item.purchaseUnitId,
            })),
          },
          purchaseOrderHistory: {
            create: {
              eventName: `Bon de commande créé par ${userNameForHistory}`,
            },
          },
        },
        include: {
          purchaseOrderItems: true,
          purchaseOrderHistory: true,
        },
      });

      // 4. Une dette fournisseur résulte de tout achat non payé : elle est
      // TOUJOURS créée avec le bon de commande (amountPaid démarre à 0 quel
      // que soit paymentTerms), jamais créée à la main (voir DebtsService —
      // la route de création manuelle a été retirée). paymentTerms reste
      // informatif pour le moment (échéance future, hors périmètre actuel).
      await tx.supplierDebt.create({
        data: {
          supplierName: supplier.supplierName,
          invoiceId: `PO-${purchaseOrder.id.substring(0, 8)}`,
          dueDate: new Date(expectedDeliveryDate),
          amount: totalAmount,
          status: DebtStatus.A_PAYER,
          purchaseOrderId: purchaseOrder.id,
          subsidiaryId: subsidiaryId,
        },
      });

      return purchaseOrder;
    });
  }

  /**
   * Trouver tous les bons de commande
   * @param user Utilisateur connecté
   * @param query Paramètres de recherche
   * @returns Liste des bons de commande
   */
  async findAll(user: User, query: FindAllPurchaseOrdersDto) {
    const {
      subsidiaryId: filterSubsidiaryId,
      supplierId,
      status,
      paymentStatus,
      period,
      startDate,
      endDate,
    } = query;
    const isSuperAdmin =
      (user as unknown as JwtUser).userRole === 'SUPER_ADMIN' ||
      checkSuperAdmin(user as unknown as JwtUser);
    const scope = resolveScopeContext(user as unknown as JwtUser);
    const allowedIds = scope.allowedSubsidiaryIds?.length
      ? scope.allowedSubsidiaryIds
      : [scope.subsidiaryId];
    const where: Prisma.PurchaseOrderWhereInput = isSuperAdmin
      ? filterSubsidiaryId
        ? { subsidiaryId: filterSubsidiaryId }
        : {}
      : { subsidiaryId: { in: allowedIds } };

    if (supplierId) where.supplierId = supplierId;
    if (status) where.status = status;
    if (paymentStatus) where.paymentStatus = paymentStatus;

    if (period && period !== OrderPeriod.ALL_TIME) {
      const now = new Date();
      let dateFilter: { gte?: Date; lte?: Date } = {};

      if (period === OrderPeriod.THIS_MONTH)
        dateFilter = { gte: startOfMonth(now), lte: endOfMonth(now) };
      else if (period === OrderPeriod.LAST_MONTH) {
        const lastMonth = subMonths(now, 1);
        dateFilter = {
          gte: startOfMonth(lastMonth),
          lte: endOfMonth(lastMonth),
        };
      } else if (period === OrderPeriod.LAST_7_DAYS)
        dateFilter = lastCalendarDays(now, 7);
      else if (period === OrderPeriod.LAST_30_DAYS)
        dateFilter = lastCalendarDays(now, 30);
      else if (period === OrderPeriod.LAST_90_DAYS)
        dateFilter = lastCalendarDays(now, 90);
      else if (period === OrderPeriod.THIS_YEAR)
        dateFilter = { gte: startOfYear(now), lte: endOfYear(now) };
      else if (period === OrderPeriod.CUSTOM) {
        if (!startDate || !endDate)
          throw new BadRequestException(
            'Pour une période personnalisée, les dates de début et de fin sont requises.',
          );
        dateFilter = {
          gte: startOfDateInput(startDate),
          lte: endOfDateInput(endDate),
        };
      }
      where.orderDate = dateFilter;
    }

    const result = await paginate(
      this.prisma.purchaseOrder,
      {
        where,
        include: purchaseOrderInclude,
        orderBy: { orderDate: 'desc' },
      },
      query,
    );

    return {
      ...result,
      data: (result.data as PurchaseOrderWithRelations[]).map((po) =>
        this.mapToResponse(po),
      ),
    };
  }

  /**
   * Trouver un bon de commande par son ID
   * @param id ID du bon de commande
   * @param user Utilisateur connecté
   * @returns Bon de commande trouvé
   */
  async findOne(id: string, user: User) {
    const purchaseOrder = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: purchaseOrderInclude,
    });

    // Un SUPER_ADMIN (vue consolidée) doit pouvoir consulter un bon de
    // commande de n'importe quelle filiale, pas seulement la sienne.
    const isSuperAdmin =
      user.userRole === 'SUPER_ADMIN' ||
      checkSuperAdmin(user as unknown as JwtUser);
    const scope = resolveScopeContext(user as unknown as JwtUser);
    const allowedIds = scope.allowedSubsidiaryIds?.length
      ? scope.allowedSubsidiaryIds
      : [scope.subsidiaryId];
    if (
      !purchaseOrder ||
      (!isSuperAdmin && !allowedIds.includes(purchaseOrder.subsidiaryId))
    ) {
      throw new NotFoundException(
        `Bon de commande avec l'ID "${id}" non trouvé.`,
      );
    }
    return this.mapToResponse(purchaseOrder);
  }

  /**
   * Convertit un PurchaseOrder Prisma (Decimal, purchaseOrderItems/History,
   * relations) vers le format attendu par le frontend (nombres, items/history)
   */
  private mapToResponse(po: PurchaseOrderWithRelations) {
    return {
      ...po,
      totalAmount: Number(po.totalAmount),
      amountPaid: Number(po.amountPaid),
      subsidiary: po.subsidiary
        ? { id: po.subsidiary.id, subsidiaryName: po.subsidiary.subsidiaryName }
        : undefined,
      items: po.purchaseOrderItems.map((item) => ({
        ...item,
        purchasePrice: Number(item.purchasePrice),
      })),
      history: po.purchaseOrderHistory.map((h) => ({
        date: h.eventDate,
        event: h.eventName,
      })),
      supplierDebts: po.supplierDebts.map((d) => ({
        ...d,
        amount: Number(d.amount),
      })),
    };
  }

  /**
   * Recevoir des articles (avec valorisation CMP) et déclarer d'éventuelles
   * non-conformités / retours fournisseur sur un bon de commande.
   */
  async receiveItems(
    id: string,
    receiveItemsDto: ReceiveItemsDto,
    authenticatedUser: User,
  ) {
    const itemsInput = receiveItemsDto.items ?? [];
    const nonConformitiesInput = receiveItemsDto.nonConformities ?? [];
    if (itemsInput.length === 0 && nonConformitiesInput.length === 0) {
      throw new BadRequestException(
        'Aucune quantité reçue ni non-conformité fournie.',
      );
    }

    const scope = resolveScopeContext(authenticatedUser as unknown as JwtUser);
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findUnique({
        where: { id },
        include: {
          purchaseOrderItems: true,
          supplierDebts: { orderBy: { dueDate: 'asc' } },
        },
      });

      const fullUser = await tx.user.findUnique({
        where: { id: authenticatedUser.id },
        select: { userName: true },
      });
      if (!fullUser) {
        throw new NotFoundException('Utilisateur authentifié non trouvé.');
      }
      const userNameForHistory = fullUser.userName;

      if (!order) {
        throw new NotFoundException(
          `Bon de commande avec l'ID "${id}" non trouvé.`,
        );
      }
      assertSubsidiaryAccess(order.subsidiaryId, scope);

      if (
        order.status !== PurchaseOrderStatus.ORDERED &&
        order.status !== PurchaseOrderStatus.PARTIALLY_RECEIVED
      ) {
        throw new ConflictException(
          `Réception impossible sur un bon de commande au statut ${order.status}.`,
        );
      }

      let receivedSubtotal = 0;
      for (const item of itemsInput) {
        if (item.quantityReceived <= 0) continue;
        const orderItem = order.purchaseOrderItems.find(
          (oi) => oi.id === item.purchaseOrderItemId,
        );
        if (!orderItem) {
          throw new BadRequestException(
            `Article de commande avec l'ID "${item.purchaseOrderItemId}" non trouvé.`,
          );
        }

        const totalAfter =
          orderItem.quantityReceived +
          orderItem.quantityReturned +
          item.quantityReceived;
        if (totalAfter > orderItem.quantity) {
          throw new BadRequestException(
            `La quantité reçue pour "${orderItem.productName}" dépasse le reliquat disponible.`,
          );
        }

        await tx.purchaseOrderItem.update({
          where: { id: orderItem.id },
          data: { quantityReceived: { increment: item.quantityReceived } },
        });
        orderItem.quantityReceived += item.quantityReceived;
        receivedSubtotal +=
          Number(orderItem.purchasePrice) * item.quantityReceived;

        let conversionFactor = new Decimal(1);
        if (orderItem.purchaseUnitId) {
          const packagingUnit = await tx.itemPackagingUnit.findUnique({
            where: {
              itemId_unitId: {
                itemId: orderItem.productId,
                unitId: orderItem.purchaseUnitId,
              },
            },
          });
          if (packagingUnit && packagingUnit.conversionFactor.gt(0)) {
            conversionFactor = packagingUnit.conversionFactor;
          }
        }
        const baseQuantityReceived = new Decimal(item.quantityReceived).mul(
          conversionFactor,
        );
        const entryUnitCostBase =
          Number(orderItem.purchasePrice) / Number(conversionFactor);

        const currentLevel = await tx.itemStock.findUnique({
          where: {
            itemId_subsidiaryId: {
              itemId: orderItem.productId,
              subsidiaryId: order.subsidiaryId,
            },
          },
        });
        const valuation = applyValuedEntry(
          currentLevel ? Number(currentLevel.stock) : 0,
          currentLevel ? Number(currentLevel.averageCost ?? 0) : 0,
          Number(baseQuantityReceived),
          entryUnitCostBase,
        );

        await tx.itemStock.upsert({
          where: {
            itemId_subsidiaryId: {
              itemId: orderItem.productId,
              subsidiaryId: order.subsidiaryId,
            },
          },
          update: {
            stock: valuation.newStock,
            averageCost: valuation.newAverageCost,
            lastPurchasePrice: valuation.movementUnitCost,
            totalValue: valuation.newTotalValue,
          },
          create: {
            id: generateId(ID_PREFIXES.ITEMSTOCK),
            itemId: orderItem.productId,
            subsidiaryId: order.subsidiaryId,
            stock: valuation.newStock,
            averageCost: valuation.newAverageCost,
            lastPurchasePrice: valuation.movementUnitCost,
            totalValue: valuation.newTotalValue,
          },
        });

        await tx.stockMovement.create({
          data: {
            id: generateId(ID_PREFIXES.STOCKMOVEMENT),
            itemId: orderItem.productId,
            subsidiaryId: order.subsidiaryId,
            type: 'PURCHASE_RECEIPT',
            quantity: baseQuantityReceived,
            unitCost: valuation.movementUnitCost,
            totalCost: valuation.movementTotalCost,
            stockAfter: valuation.newStock,
            cmpAfter: valuation.newAverageCost,
            purchaseOrderId: order.id,
            createdById: authenticatedUser.id,
          },
        });
      }

      // Traitement des non-conformités / retours sur livraison
      for (const nc of nonConformitiesInput) {
        const orderItem = order.purchaseOrderItems.find(
          (oi) => oi.id === nc.purchaseOrderItemId,
        );
        if (!orderItem) {
          throw new BadRequestException(
            `Article de commande avec l'ID "${nc.purchaseOrderItemId}" non trouvé.`,
          );
        }
        const totalAfterNc =
          orderItem.quantityReceived +
          orderItem.quantityReturned +
          nc.quantityRejected;
        if (totalAfterNc > orderItem.quantity) {
          throw new BadRequestException(
            `La quantité rejetée pour "${orderItem.productName}" dépasse la quantité restant à recevoir.`,
          );
        }

        await tx.purchaseOrderItem.update({
          where: { id: orderItem.id },
          data: {
            quantityReturned: { increment: nc.quantityRejected },
            nonConformityReason: nc.reason.trim(),
          },
        });
        orderItem.quantityReturned += nc.quantityRejected;

        let supplierCreditNoteId: string | undefined;
        const primaryDebt = order.supplierDebts.find(
          (d) => d.status !== DebtStatus.PAYER,
        );
        // L'avoir réduit une dette TTC : il porte donc la TVA du bon.
        const creditAmount = vatOnTop(
          Number(orderItem.purchasePrice) * nc.quantityRejected,
          orderVatRate(order),
        ).total;
        if (
          nc.createCreditNote &&
          nc.actionTaken !==
            PurchaseNonConformityAction.ACCEPTED_WITH_DISCOUNT &&
          primaryDebt &&
          creditAmount > 0
        ) {
          const note = await tx.supplierCreditNote.create({
            data: {
              creditNoteNumber: `AVF-${order.id.slice(0, 6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
              supplierName: order.supplierName,
              supplierDebtId: primaryDebt.id,
              purchaseOrderId: order.id,
              amount: creditAmount,
              appliedAmount: 0,
              reason: `Non-conformité ${orderItem.productName} (${nc.quantityRejected}) : ${nc.reason.trim()}`,
              status: SupplierCreditNoteStatus.ACTIVE,
              subsidiaryId: order.subsidiaryId,
              createdById: authenticatedUser.id,
            },
          });
          supplierCreditNoteId = note.id;
        }

        await tx.purchaseNonConformity.create({
          data: {
            id: generateId(ID_PREFIXES.PURCHASENONCONFORMITY),
            purchaseOrderId: order.id,
            purchaseOrderItemId: orderItem.id,
            subsidiaryId: order.subsidiaryId,
            quantityRejected: nc.quantityRejected,
            issueType: nc.issueType,
            reason: nc.reason.trim(),
            actionTaken: nc.actionTaken,
            supplierCreditNoteId,
            createdById: authenticatedUser.id,
          },
        });
      }

      if (receivedSubtotal > 0) {
        await this.bookReceipt(tx, order, receivedSubtotal, authenticatedUser);
      }

      const updatedOrderItems = await tx.purchaseOrderItem.findMany({
        where: { purchaseOrderId: id },
      });

      const allReceivedClean = updatedOrderItems.every(
        (item) => item.quantityReceived >= item.quantity,
      );
      const allResolved = updatedOrderItems.every(
        (item) =>
          item.quantityReceived + item.quantityReturned >= item.quantity,
      );
      const someActivity = updatedOrderItems.some(
        (item) => item.quantityReceived > 0 || item.quantityReturned > 0,
      );

      let newStatus: PurchaseOrderStatus = order.status;
      if (allReceivedClean) {
        newStatus = PurchaseOrderStatus.RECEIVED;
      } else if (allResolved && someActivity) {
        newStatus = PurchaseOrderStatus.PARTIALLY_RECEIVED;
      } else if (someActivity) {
        newStatus = PurchaseOrderStatus.PARTIALLY_RECEIVED;
      }

      const updatedOrder = await tx.purchaseOrder.update({
        where: { id },
        data: { status: newStatus },
        include: purchaseOrderInclude,
      });

      const parts: string[] = [];
      const receivedLines = itemsInput.filter(
        (i) => i.quantityReceived > 0,
      ).length;
      if (receivedLines > 0)
        parts.push(`Réception de ${receivedLines} ligne(s)`);
      if (nonConformitiesInput.length > 0) {
        parts.push(`${nonConformitiesInput.length} non-conformité(s)`);
      }

      await tx.purchaseOrderHistory.create({
        data: {
          purchaseOrderId: id,
          eventName: `${parts.join(' · ')} par ${userNameForHistory}`,
        },
      });

      // La matière reçue complète d'abord les commandes qui l'attendent.
      await this.materialNeeds?.reserve(
        tx,
        order.subsidiaryId,
        itemsInput.flatMap((item) => {
          const line = order.purchaseOrderItems.find(
            (oi) => oi.id === item.purchaseOrderItemId,
          );
          return item.quantityReceived > 0 && line ? [line.productId] : [];
        }),
      );

      if (this.audit) {
        await this.audit.log(
          {
            actorId: authenticatedUser.id,
            actorEmail: authenticatedUser.email,
            actorRole: getActiveRole(authenticatedUser as unknown as JwtUser),
            subsidiaryId: order.subsidiaryId,
            action: 'PURCHASE_ORDER_RECEIVED',
            entityType: 'PurchaseOrder',
            entityId: id,
            summary: `${parts.join(' · ')} sur BC ${id}`,
          },
          tx,
        );
      }

      return this.mapToResponse(updatedOrder);
    });
  }

  /**
   * Facture fournisseur constatée à la réception : charge HT, TVA déductible
   * si la filiale y est assujettie, dette fournisseur TTC.
   */
  private async bookReceipt(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      subsidiaryId: string;
      supplierId: string;
      supplierName: string;
      applyTax: boolean;
      taxRate: Decimal | null;
      vatDeductible: boolean;
    },
    receivedSubtotal: number,
    user: User,
  ): Promise<void> {
    const amounts = vatOnTop(receivedSubtotal, orderVatRate(order));
    await this.accountingOutbox.enqueue(tx, {
      eventType: 'PURCHASE_RECEIPT',
      subsidiaryId: order.subsidiaryId,
      payload: {
        userId: user.id,
        operationDate: new Date().toISOString(),
        amount: amounts.total,
        taxAmount: amounts.taxAmount,
        vatDeductible: order.vatDeductible,
        description: `Réception BC ${order.id.slice(0, 8)} — ${order.supplierName}`,
        sourceId: `${order.id}:${randomUUID()}`,
        thirdParty: {
          type: 'SUPPLIER',
          id: order.supplierId,
          name: order.supplierName,
        },
      },
    });
  }

  /**
   * Clôture le reliquat d'un bon de commande partiellement reçu (ou en attente),
   * recale le total du BC et sa dette fournisseur impayée sur le livré réel.
   */
  async closeRemainder(
    id: string,
    dto: CloseRemainderDto,
    authenticatedUser: User,
  ) {
    const scope = resolveScopeContext(authenticatedUser as unknown as JwtUser);
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findUnique({
        where: { id },
        include: { purchaseOrderItems: true, supplierDebts: true },
      });
      if (!order) {
        throw new NotFoundException(`Bon de commande "${id}" introuvable.`);
      }
      assertSubsidiaryAccess(order.subsidiaryId, scope);

      if (
        order.status !== PurchaseOrderStatus.PARTIALLY_RECEIVED &&
        order.status !== PurchaseOrderStatus.ORDERED
      ) {
        throw new ConflictException(
          `Clôture de reliquat impossible sur un BC au statut ${order.status}.`,
        );
      }

      const fullUser = await tx.user.findUnique({
        where: { id: authenticatedUser.id },
        select: { userName: true },
      });
      const actorName = fullUser?.userName ?? authenticatedUser.email;

      const deliveredSubtotal = order.purchaseOrderItems.reduce(
        (sum, item) =>
          sum.add(new Decimal(item.purchasePrice).mul(item.quantityReceived)),
        new Decimal(0),
      );
      const delivered = vatOnTop(
        Number(deliveredSubtotal),
        orderVatRate(order),
      );
      const deliveredTotal = new Decimal(delivered.total);
      const paid = new Decimal(order.amountPaid);
      const nextPaymentStatus = paid.gte(deliveredTotal)
        ? PaymentStatus.PAID
        : paid.gt(0)
          ? PaymentStatus.PARTIALLY_PAID
          : PaymentStatus.UNPAID;

      // Recale la dette fournisseur non encore soldée sur le nouveau reliquat réel.
      const remainingDue = Decimal.max(0, deliveredTotal.sub(paid));
      for (const debt of order.supplierDebts) {
        if (debt.status !== DebtStatus.PAYER) {
          await tx.supplierDebt.update({
            where: { id: debt.id },
            data: {
              amount: remainingDue,
              status: remainingDue.eq(0)
                ? DebtStatus.PAYER
                : paid.gt(0)
                  ? DebtStatus.PARTIELLEMENT_PAYE
                  : DebtStatus.A_PAYER,
            },
          });
        }
      }

      const updated = await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: PurchaseOrderStatus.CLOSED,
          totalAmount: deliveredTotal,
          subtotal: delivered.subtotal,
          taxAmount: delivered.taxAmount,
          paymentStatus: nextPaymentStatus,
          remainderClosedAt: new Date(),
          remainderCloseReason: dto.reason.trim(),
        },
        include: purchaseOrderInclude,
      });

      await tx.purchaseOrderHistory.create({
        data: {
          purchaseOrderId: id,
          eventName: `Reliquat clôturé par ${actorName} (montant recalé à ${Number(deliveredTotal)} FCFA) : ${dto.reason.trim()}`,
        },
      });

      if (this.audit) {
        await this.audit.log(
          {
            actorId: authenticatedUser.id,
            actorEmail: authenticatedUser.email,
            actorRole: getActiveRole(authenticatedUser as unknown as JwtUser),
            subsidiaryId: order.subsidiaryId,
            action: 'PURCHASE_ORDER_REMAINDER_CLOSED',
            entityType: 'PurchaseOrder',
            entityId: id,
            summary: `Reliquat BC ${id} clôturé à ${Number(deliveredTotal)} FCFA (${dto.reason.trim()})`,
          },
          tx,
        );
      }

      return this.mapToResponse(updated);
    });
  }

  // Le paiement d'un bon de commande passe désormais exclusivement par
  // DebtsService.paySupplierDebt (prélèvement Coffre-fort/Banque, réservé au
  // SUPER_ADMIN — voir Purchasing.tsx) : l'ancienne méthode recordPayment ne
  // touchait aucun compte de trésorerie (le paiement "apparaissait" sans
  // jamais sortir d'un coffre/d'une banque) et désynchronisait le
  // PurchaseOrder de sa SupplierDebt liée. Supprimée pour n'avoir plus qu'un
  // seul chemin de paiement, cohérent avec le reste du module Trésorerie.

  /**
   * Mettre à jour le statut d'un bon de commande
   * @param id ID du bon de commande
   * @param updateStatusDto Dto de mise à jour du statut
   * @param user Utilisateur connecté
   * @returns Bon de commande mis à jour
   */
  async updateStatus(
    id: string,
    updateStatusDto: UpdatePurchaseOrderStatusDto,
    authenticatedUser: User,
  ) {
    const { status } = updateStatusDto;
    await this.findOne(id, authenticatedUser); // Valide l'existence et les droits

    const fullUser = await this.prisma.user.findUnique({
      where: { id: authenticatedUser.id },
      select: { userName: true },
    });
    if (!fullUser) {
      throw new NotFoundException('Utilisateur authentifié non trouvé.');
    }
    const userNameForHistory = fullUser.userName;

    return this.prisma.$transaction(async (tx) => {
      const updatedOrder = await tx.purchaseOrder.update({
        where: { id },
        data: { status },
      });

      await tx.purchaseOrderHistory.create({
        data: {
          purchaseOrderId: id,
          eventName: `Statut changé à ${status} par ${userNameForHistory}`,
        },
      });

      return updatedOrder;
    });
  }
}
