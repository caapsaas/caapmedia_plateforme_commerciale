import { AccountingOutboxService } from '../../accounting/outbox/accounting-outbox.service';
import { recordOrderTreasuryReceipt } from '../record-order-payment-tx';
import {
  buildOrderControls,
  resolveProductionCost,
} from '../orders/order-controls';
import { resolveVat } from '../taxes/tax-settings';
import {
  applyWithholdings,
  getNetToPay,
  resolveWithholdings,
} from '../taxes/withholdings';
import {
  allocateProportionally,
  computeDiscountAmount,
} from '../discount.util';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { CreateDirectSaleDto } from './dto/create-sale.dto';
import { FindAllSalesDto, OrderPeriod } from './dto/find-all-sales.dto';
import {
  endOfDateInput,
  lastCalendarDays,
  startOfDateInput,
} from 'src/common/utils/date-period.util';
import {
  CustomerPaymentMethod,
  DiscountType,
  ItemType,
  OrderSource,
  OrderStatus,
  PaymentStatus,
  ProductionStatus,
  Prisma,
  SaleStatus,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { ProductSpecsService } from '../products/product-specs/product-specs.service';
import { OrderNotificationsService } from '../../notifications/order-notifications.service';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { paginate } from 'src/common/pagination/pagination';
import {
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  subMonths,
} from 'date-fns';
import {
  OrderLineCostingService,
  costedSummary,
} from '../../crm/quotes/order-line-costing.service';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productSpecsService: ProductSpecsService,
    private readonly orderNotifications: OrderNotificationsService,
    private readonly costing: OrderLineCostingService,
    @Optional() private readonly accountingOutbox?: AccountingOutboxService,
  ) {}

  /**
   * Crée une vente directe (vente au comptoir).
   * Respecte le principe de vente de la plateforme : crée une véritable Commande (Order + OrderItems)
   * immédiatement payée (PAID) et génère les enregistrements de vente (Sale) associés.
   * @param createDirectSaleDto Les données de la vente
   * @param user Le caissier connecté
   */
  async createDirectSale(createDirectSaleDto: CreateDirectSaleDto, user: any) {
    const {
      items,
      paymentMethod,
      customerId,
      applyTax: requestedApplyTax,
      applyAir,
      applyVatWithholding,
      bankAccountId,
      cashRegisterId,
      transactionReference,
      globalDiscount = 0,
      globalDiscountType = DiscountType.AMOUNT,
    } = createDirectSaleDto;

    // Moyens de paiement nécessitant un compte bancaire et une validation par SUPER_ADMIN
    const BANKING_METHODS: CustomerPaymentMethod[] = [
      CustomerPaymentMethod.BANK_TRANSFER,
      CustomerPaymentMethod.CARD,
      CustomerPaymentMethod.CHECK,
    ];
    const isBankingPayment = BANKING_METHODS.includes(paymentMethod);
    if (paymentMethod === CustomerPaymentMethod.CASH && !cashRegisterId) {
      throw new BadRequestException(
        'Une caisse doit être sélectionnée pour un paiement en espèces.',
      );
    }

    if (isBankingPayment && !bankAccountId) {
      throw new BadRequestException(
        'Un compte bancaire doit être sélectionné pour ce mode de paiement.',
      );
    }
    const { id: salesRepId, subsidiaryId } = user;

    if (!items || items.length === 0) {
      throw new BadRequestException(
        'Une vente doit contenir au moins un article.',
      );
    }

    return this.prisma
      .$transaction(async (tx) => {
        // 1. Récupérer les données de référence (services du catalogue, Taxe, Client)
        const productIds = items.map((item) => item.productId);
        const [products, vat, customer, commercialRules] = await Promise.all([
          tx.item.findMany({
            where: { id: { in: productIds }, type: ItemType.SERVICE },
          }),
          resolveVat(tx, subsidiaryId, requestedApplyTax),
          tx.contact.findUnique({ where: { id: customerId } }),
          tx.commercialParams.findFirst(),
        ]);

        if (!customer) {
          throw new NotFoundException(
            `Client avec l'ID ${customerId} non trouvé.`,
          );
        }

        if (products.length !== productIds.length) {
          throw new NotFoundException(
            'Un ou plusieurs produits sont introuvables.',
          );
        }

        const productMap = new Map(products.map((p) => [p.id, p]));

        // Validation des spécifications techniques (Chantier 5)
        const distinctProductIds = [...new Set<string>(productIds)];
        const formDefinitionByProductId = new Map(
          await Promise.all(
            distinctProductIds.map(async (productId) => {
              const definition =
                await this.productSpecsService.getFormDefinition(productId);
              return [productId, definition] as const;
            }),
          ),
        );

        for (const item of items) {
          const definition = formDefinitionByProductId.get(item.productId);
          if (definition) {
            this.productSpecsService.validateAgainstDefinition(
              definition,
              item.specValues,
            );
          }
        }

        // 2. Calculer les montants selon les règles métiers (Sous-total, Remise, Assemblage, TVA)
        let subtotal = new Decimal(0);
        const orderItemsData = items.map((item) => {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new NotFoundException(
              `Produit avec ID ${item.productId} non trouvé.`,
            );
          }

          const unitPrice = new Decimal(item.unitPrice);
          const discount = new Decimal(item.discount ?? 0);
          const assemblyPrice =
            item.assemblyPrice != null ? new Decimal(item.assemblyPrice) : null;
          const total = unitPrice
            .mul(item.quantity)
            .sub(discount)
            .add(assemblyPrice ?? 0);

          subtotal = subtotal.add(total);

          return {
            productId: item.productId,
            productName: product.name,
            quantity: item.quantity,
            unitPrice,
            discount,
            assemblyPrice,
            total,
            specValues: item.specValues as Prisma.InputJsonValue | undefined,
            specSnapshot: formDefinitionByProductId.get(
              item.productId,
            ) as unknown as Prisma.InputJsonValue | undefined,
            productionSteps: item.productionSteps ?? [],
            productionSummary: item.productionSummary,
          };
        });

        // Lignes à postes de coût : le moteur des devis remplace étapes et résumé.
        const costed = await this.costing.cost(
          items,
          subsidiaryId,
          vat.applyTax,
        );
        orderItemsData.forEach((item, index) => {
          const line = costed[index];
          if (!line) return;
          item.productionSteps = line.steps;
          item.productionSummary = costedSummary(
            line,
            item.total,
            item.assemblyPrice,
          );
        });

        const equipmentIds = [
          ...new Set(
            orderItemsData.flatMap((item) =>
              item.productionSteps.map((step) => step.equipmentId),
            ),
          ),
        ];
        if (equipmentIds.length) {
          const equipments = await tx.equipment.findMany({
            where: { id: { in: equipmentIds }, subsidiaryId },
            select: { id: true, equipmentName: true },
          });
          if (equipments.length !== equipmentIds.length) {
            throw new BadRequestException(
              'Une ou plusieurs machines sélectionnées ne sont pas disponibles dans votre filiale.',
            );
          }
          const equipmentNameById = new Map(
            equipments.map((equipment) => [
              equipment.id,
              equipment.equipmentName,
            ]),
          );
          for (const item of orderItemsData) {
            item.productionSteps = item.productionSteps.map((step) => ({
              ...step,
              equipmentNameSnapshot: equipmentNameById.get(step.equipmentId),
            }));
          }
        }

        subtotal = subtotal.sub(
          computeDiscountAmount(subtotal, globalDiscount, globalDiscountType),
        );

        const { applyTax, rate: effectiveTaxRate, taxRateId } = vat;
        const taxAmount = subtotal.mul(effectiveTaxRate);
        const totalAmount = subtotal.add(taxAmount);
        const withholdings = applyWithholdings(
          await resolveWithholdings(
            tx,
            subsidiaryId,
            { applyAir, applyVatWithholding },
            applyTax,
          ),
          subtotal,
          taxAmount,
        );
        const netToPay = getNetToPay({ totalAmount, ...withholdings });
        const controls = buildOrderControls(commercialRules, {
          subtotal,
          totalAmount,
          isFullyPaid: true,
          lines: orderItemsData.map((item, index) => ({
            total: item.total,
            assemblyPrice: item.assemblyPrice,
            productionCost:
              costed[index]?.totalCost ??
              resolveProductionCost(
                item.productionSteps,
                item.productionSummary,
              ),
          })),
        });

        const quoteIds: (string | undefined)[] = [];
        for (const line of costed) {
          quoteIds.push(
            line
              ? await this.costing.persist(tx, line, {
                  subsidiaryId,
                  userId: salesRepId,
                  clientName: customer.contactName,
                  contactId: customerId,
                })
              : undefined,
          );
        }

        // 3. Créer la commande réelle (Order) pour respecter le principe de vente de l'application
        const newOrder = await tx.order.create({
          data: {
            id: generateId(ID_PREFIXES.ORDER),
            customerName: customer.contactName,
            paymentDueDate: new Date(),
            source: OrderSource.MANUAL,
            subtotal,
            taxAmount,
            totalAmount,
            taxRateValue: effectiveTaxRate,
            applyTax,
            globalDiscount,
            globalDiscountType,
            ...controls,
            ...withholdings,
            status: OrderStatus.PENDING_VALIDATION,
            paymentMethod: paymentMethod,
            productionStatus: ProductionStatus.PREPRESS,
            paymentStatus: PaymentStatus.PAID,
            amountPaid: netToPay,
            customerId,
            subsidiaryId,
            taxRateId,
            salesRepId,
            productionHistory: {
              create: {
                id: generateId(ID_PREFIXES.ORDERPRODUCTIONHISTORY),
                status: ProductionStatus.PREPRESS,
              },
            },
            orderItems: {
              create: orderItemsData.map(
                (
                  item,
                  index,
                ): Prisma.OrderItemUncheckedCreateWithoutOrderInput => ({
                  id: generateId(ID_PREFIXES.ORDERITEM),
                  quantity: item.quantity,
                  unitPrice: item.unitPrice,
                  discount: item.discount,
                  assemblyPrice: item.assemblyPrice,
                  total: item.total,
                  specValues: item.specValues,
                  specSnapshot: item.specSnapshot,
                  productId: item.productId,
                  quoteId: quoteIds[index],
                }),
              ),
            },
          },
          include: { orderItems: { select: { id: true } } },
        });

        // Conserver les machines, temps et coûts choisis depuis la caisse
        // sur les lignes de commande pour leur suivi dans le module Production.
        for (let index = 0; index < orderItemsData.length; index++) {
          const item = orderItemsData[index];
          const orderItemId = newOrder.orderItems[index].id;
          if (item.productionSteps.length) {
            await tx.orderItemProductionStep.createMany({
              data: item.productionSteps.map((step) => ({
                id: generateId(ID_PREFIXES.ORDERITEMPRODUCTIONSTEP),
                orderItemId,
                equipmentId: step.equipmentId,
                equipmentNameSnapshot: step.equipmentNameSnapshot,
                stepOrder: step.stepOrder,
                estimatedTimeHours: new Decimal(step.estimatedTimeHours),
                hourlyRateSnapshot: new Decimal(step.hourlyRateSnapshot),
                calculatedCost: new Decimal(step.calculatedCost),
              })),
            });
          }
          if (item.productionSummary) {
            await tx.orderItemProductionSummary.create({
              data: {
                id: generateId(ID_PREFIXES.ORDERITEMPRODUCTIONSUMMARY),
                orderItemId,
                totalProductionCost: new Decimal(
                  item.productionSummary.totalProductionCost,
                ),
                marginPercent: new Decimal(
                  item.productionSummary.marginPercent,
                ),
                finalPrice: new Decimal(item.productionSummary.finalPrice),
              },
            });
          }
        }

        // 4. Créer les enregistrements de vente (Sale) liés à la commande
        const saleTotals = allocateProportionally(
          totalAmount,
          orderItemsData.map((item) => item.total),
        );
        const salesToCreate: Prisma.SaleCreateManyInput[] = orderItemsData.map(
          (item, index) => {
            return {
              id: generateId(ID_PREFIXES.SALE),
              productName: item.productName,
              quantity: item.quantity,
              totalPrice: saleTotals[index],
              saleDate: new Date(),
              customerName: customer.contactName,
              taxRate: effectiveTaxRate,
              paymentMethod: paymentMethod,
              customerId: customerId,
              subsidiaryId: subsidiaryId,
              salesRepId: salesRepId,
              orderId: newOrder.id,
              status: SaleStatus.PAID,
              specValues: item.specValues,
              specSnapshot: item.specSnapshot,
            };
          },
        );

        const result = await tx.sale.createMany({
          data: salesToCreate,
        });

        await recordOrderTreasuryReceipt(tx, {
          user,
          orderId: newOrder.id,
          customerName: customer.contactName,
          paymentMethod,
          amount: netToPay,
          bankAccountId,
          cashRegisterId,
          transactionReference,
          outbox: this.accountingOutbox,
        });

        return {
          message: `${result.count} vente(s) enregistrée(s) avec succès (Commande ${newOrder.id}).`,
          orderId: newOrder.id,
        };
      })
      .then(async (result) => {
        const order = { id: result.orderId, subsidiaryId: user.subsidiaryId };
        await this.orderNotifications.created(order);
        await this.orderNotifications.paymentReceived(order);
        return result;
      });
  }

  /**
   * Récupère toutes les ventes d'une filiale avec des options de filtrage.
   * @param user L'utilisateur connecté
   * @param query Les paramètres de filtrage
   */
  async findAll(user: any, query: FindAllSalesDto) {
    const {
      customerId,
      salesRepId,
      paymentMethod,
      period,
      startDate,
      endDate,
    } = query;
    const { subsidiaryId, userRole, userId } = user;

    const where: Prisma.SaleWhereInput = {
      subsidiaryId: subsidiaryId,
    };

    // Si l'utilisateur est un commercial, il ne voit que ses propres ventes.
    if (userRole === UserRole.COMMERCIAL) {
      where.salesRepId = userId;
    } else if (salesRepId) {
      // Les autres rôles (Admin, etc.) peuvent filtrer par commercial.
      where.salesRepId = salesRepId;
    }

    if (customerId) {
      where.customerId = customerId;
    }

    if (paymentMethod) {
      where.paymentMethod = paymentMethod;
    }

    // Gestion du filtre par période
    if (period && period !== OrderPeriod.ALL_TIME) {
      const now = new Date();
      let dateFilter: { gte?: Date; lte?: Date } = {};

      if (period === OrderPeriod.THIS_MONTH) {
        dateFilter = { gte: startOfMonth(now), lte: endOfMonth(now) };
      } else if (period === OrderPeriod.LAST_MONTH) {
        const lastMonth = subMonths(now, 1);
        dateFilter = {
          gte: startOfMonth(lastMonth),
          lte: endOfMonth(lastMonth),
        };
      } else if (period === OrderPeriod.LAST_7_DAYS) {
        dateFilter = lastCalendarDays(now, 7);
      } else if (period === OrderPeriod.LAST_30_DAYS) {
        dateFilter = lastCalendarDays(now, 30);
      } else if (period === OrderPeriod.THIS_YEAR) {
        dateFilter = { gte: startOfYear(now), lte: endOfYear(now) };
      } else if (period === OrderPeriod.CUSTOM) {
        if (!startDate || !endDate) {
          throw new BadRequestException(
            'Pour une période personnalisée, les dates de début et de fin sont requises.',
          );
        }
        dateFilter = {
          gte: startOfDateInput(startDate),
          lte: endOfDateInput(endDate),
        };
      }
      where.saleDate = dateFilter;
    }

    if (query.search) {
      where.productName = { contains: query.search, mode: 'insensitive' };
    }

    return paginate(
      this.prisma.sale,
      {
        where,
        include: { customer: true, salesRep: true },
        orderBy: { saleDate: 'desc' },
      },
      query,
    );
  }
}
