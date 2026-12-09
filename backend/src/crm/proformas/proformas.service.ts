import { Optional } from '@nestjs/common';
import { MaterialNeedsService } from '../../purchase/material-needs/material-needs.service';
import { rm } from 'node:fs/promises';
import { ProductSpecsService } from '../../ecommerce/products/product-specs/product-specs.service';
import { ConvertProformaDto } from './dto/convert-proforma.dto';
import { OrderNotificationsService } from '../../notifications/order-notifications.service';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { CreateProformaDto, ProformaItemDto } from './dto/create-proforma.dto';
import { UpdateProformaDto } from './dto/update-proforma.dto';
import {
  ProformaStatus,
  ContactStatus,
  OrderStatus,
  ProductionStatus,
  PaymentStatus,
  OrderSource,
  SpecFieldType,
  OpportunityStage,
  DiscountType,
  QuoteStatus,
} from '@prisma/client';
import {
  assertInstallmentsComplete,
  buildInstallments,
} from './proforma-installments';
import { CreateProformaFromQuotesDto } from './dto/proforma-terms.dto';
import {
  assertQuotesConvertible,
  quoteToProformaItem,
} from './proforma-from-quotes';
import { addDays } from 'date-fns';
import {
  copyInstallmentsToOrder,
  depositFromInstallments,
} from '../../ecommerce/orders/order-installments';
import {
  DEFAULT_VAT_WHERE,
  resolveVat,
} from '../../ecommerce/taxes/tax-settings';
import {
  applyWithholdings,
  copyWithholdings,
  getNetToPay,
  resolveWithholdings,
  type WithholdingRates,
} from '../../ecommerce/taxes/withholdings';
import { Decimal } from '@prisma/client/runtime/library';
import {
  buildOrderControls,
  computeLineMargin,
  computeNetRatio,
  parseProductionSteps,
  resolveProductionCost,
  toStoredMargin,
} from '../../ecommerce/orders/order-controls';

import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';
import { paginate, PaginatedResult } from 'src/common/pagination/pagination';
import type { Proforma, Prisma } from '@prisma/client';
import { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { isSuperAdmin } from '../../common/auth/role/role-identity';
import {
  resolveScopeContext,
  withSubsidiaryScope,
} from '../../common/utils/subsidiary-scope';

const PERCENT = 100;
const pendingDecision: ProformaStatus[] = [
  ProformaStatus.SENT,
  ProformaStatus.VIEWED,
];

const creatorSelect = {
  id: true,
  userName: true,
  email: true,
  subsidiaryId: true,
} satisfies Prisma.UserSelect;
@Injectable()
export class ProformasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orderNotifications: OrderNotificationsService,
    private readonly productSpecs: ProductSpecsService,
    @Optional() private readonly materialNeeds?: MaterialNeedsService,
  ) {}

  /**
   * `quoteIds` (parallèle à `items`) relie chaque ligne à son devis ; `db`
   * permet d'écrire dans la transaction de `createFromQuotes`.
   */
  async create(
    createProformaDto: CreateProformaDto,
    user: JwtUser,
    quoteIds: (string | undefined)[] = [],
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (isSuperAdmin(user)) {
      throw new ForbiddenException(
        'Le super-administrateur ne peut pas créer de proforma.',
      );
    }
    if (
      !createProformaDto.leadId &&
      !createProformaDto.opportunityId &&
      !createProformaDto.contactId
    ) {
      throw new BadRequestException(
        'Sélectionnez un prospect, une opportunité ou un client pour créer la proforma.',
      );
    }

    const scope = resolveScopeContext(user);
    const lead = createProformaDto.leadId
      ? await this.prisma.lead.findUnique({
          where: withSubsidiaryScope({ id: createProformaDto.leadId }, scope),
        })
      : null;

    if (createProformaDto.leadId && !lead) {
      throw new NotFoundException(
        `Lead with ID "${createProformaDto.leadId}" not found.`,
      );
    }

    const opportunity = createProformaDto.opportunityId
      ? await this.prisma.opportunity.findUnique({
          where: withSubsidiaryScope(
            { id: createProformaDto.opportunityId },
            scope,
          ),
          include: { contact: true },
        })
      : null;
    if (createProformaDto.opportunityId && !opportunity) {
      throw new NotFoundException(
        'Opportunité introuvable dans cette filiale.',
      );
    }

    const resolvedContactId =
      createProformaDto.contactId ?? opportunity?.contactId ?? undefined;
    const contact = resolvedContactId
      ? await this.prisma.contact.findUnique({
          where: withSubsidiaryScope({ id: resolvedContactId }, scope),
        })
      : null;
    if (createProformaDto.contactId && !contact) {
      throw new NotFoundException('Client introuvable dans cette filiale.');
    }

    const targetSubsidiaryId =
      lead?.subsidiaryId ??
      opportunity?.subsidiaryId ??
      contact?.subsidiaryId ??
      user.subsidiaryId;
    if (!targetSubsidiaryId) {
      throw new BadRequestException('La filiale cible est requise.');
    }
    if (
      (lead && lead.subsidiaryId !== targetSubsidiaryId) ||
      (opportunity && opportunity.subsidiaryId !== targetSubsidiaryId) ||
      (contact?.subsidiaryId && contact.subsidiaryId !== targetSubsidiaryId)
    ) {
      throw new BadRequestException(
        'Les entités liées doivent appartenir à la même filiale.',
      );
    }

    const clientName =
      createProformaDto.clientName?.trim() ||
      contact?.contactName ||
      lead?.leadName ||
      '';
    const clientEmail =
      createProformaDto.clientEmail?.trim() ||
      contact?.email ||
      lead?.email ||
      '';
    const clientPhone =
      createProformaDto.clientPhone?.trim() ||
      contact?.phone ||
      lead?.phone ||
      '';
    const clientCompany =
      createProformaDto.clientCompany?.trim() ||
      contact?.company ||
      lead?.company ||
      undefined;

    if (!clientName || !clientEmail || !clientPhone) {
      throw new BadRequestException(
        'Le nom, l’e-mail et le téléphone du client sont obligatoires.',
      );
    }

    // Générer le numéro Proforma
    const proformaNumber =
      await this.generateProformaNumber(targetSubsidiaryId);

    const { applyTax, rate } = await resolveVat(
      this.prisma,
      targetSubsidiaryId,
      createProformaDto.applyTax,
    );
    const taxRate = rate.mul(PERCENT).toNumber();
    const globalDiscount = createProformaDto.globalDiscount ?? 0;
    const globalDiscountType =
      createProformaDto.globalDiscountType ?? DiscountType.AMOUNT;

    // Calculer les montants
    const { subtotal, taxAmount, totalAmount } = this.calculateAmounts(
      createProformaDto.items,
      taxRate,
      applyTax,
      globalDiscount,
      globalDiscountType,
    );
    const withholdings = applyWithholdings(
      await resolveWithholdings(
        this.prisma,
        targetSubsidiaryId,
        createProformaDto,
        applyTax,
      ),
      subtotal,
      taxAmount,
    );

    // Calculer la date d'expiration
    const params = await this.prisma.commercialParams?.findFirst?.();
    const defaultDays = params?.proformaDefaultValidityDays ?? 30;
    const validityDate = createProformaDto.validityDate
      ? new Date(createProformaDto.validityDate)
      : addDays(new Date(), createProformaDto.validityDays || defaultDays);

    // Créer la proforma avec les items
    return db.proforma.create({
      data: {
        id: generateId(ID_PREFIXES.PROFORMA),
        proformaNumber,
        leadId: lead?.id ?? null,
        opportunityId: opportunity?.id ?? null,
        contactId: contact?.id ?? null,
        versionNumber: 1,
        isLatest: true,
        clientName,
        clientEmail,
        clientPhone,
        clientCompany,
        applyTax,
        ...withholdings,
        globalDiscount,
        globalDiscountType,
        subtotal,
        taxRate,
        taxAmount,
        totalAmount,
        validityDate,
        notes: createProformaDto.notes,
        deliveryTerms: createProformaDto.deliveryTerms?.trim() || null,
        paymentTerms: createProformaDto.paymentTerms?.trim() || null,
        installments: {
          create: buildInstallments(
            totalAmount,
            createProformaDto.installments ?? [],
          ),
        },
        status: ProformaStatus.DRAFT,
        createdBy: user.id,
        subsidiaryId: targetSubsidiaryId,
        items: {
          create: createProformaDto.items.map(
            (item: ProformaItemDto, index) => ({
              quoteId: quoteIds[index],
              id: generateId(ID_PREFIXES.PROFORMAITEM),
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              discount: item.discount ?? 0,
              discountType: item.discountType ?? DiscountType.AMOUNT,
              assemblyPrice: item.assemblyPrice ?? null,
              specValues: item.specValues as Prisma.InputJsonValue | undefined,
              specSnapshot: item.specSnapshot as
                | Prisma.InputJsonValue
                | undefined,
              productionStepsJson: item.productionStepsJson as
                | Prisma.InputJsonValue
                | undefined,
              marginPercent: item.marginPercent ?? null,
              description: item.description,
            }),
          ),
        },
      },
      include: {
        items: {
          include: {
            product: true,
          },
        },
        lead: true,
        contact: true,
        opportunity: true,
        createdByUser: { select: creatorSelect },
        installments: { orderBy: { order: 'asc' } },
      },
    });
  }

  /**
   * Proforma regroupant des devis VALIDATED d'un même client : une ligne par
   * devis au prix unitaire TTC du devis ; les devis passent en CONVERTED.
   */
  async createFromQuotes(dto: CreateProformaFromQuotesDto, user: JwtUser) {
    const quotes = await this.prisma.quote.findMany({
      where: withSubsidiaryScope(
        { id: { in: dto.quoteIds } },
        resolveScopeContext(user),
      ),
      orderBy: { createdAt: 'asc' },
    });
    assertQuotesConvertible(quotes, dto.quoteIds.length);
    const [first] = quotes;
    const { quoteIds, ...terms } = dto;
    return this.prisma.$transaction(async (tx) => {
      const converted = await tx.quote.updateMany({
        where: { id: { in: quoteIds }, status: QuoteStatus.VALIDATED },
        data: { status: QuoteStatus.CONVERTED },
      });
      if (converted.count !== quotes.length) {
        throw new ConflictException('Un des devis vient d’être utilisé.');
      }
      return this.create(
        {
          ...terms,
          contactId: first.contactId ?? undefined,
          leadId: first.contactId ? undefined : (first.leadId ?? undefined),
          opportunityId: first.opportunityId ?? undefined,
          clientName: first.clientName,
          clientEmail: first.clientEmail ?? undefined,
          clientPhone: first.clientPhone ?? undefined,
          clientCompany: first.clientCompany ?? undefined,
          applyTax: first.applyTax,
          items: quotes.map(quoteToProformaItem),
        },
        user,
        quotes.map((quote) => quote.id),
        tx,
      );
    });
  }

  async findAll(
    user: JwtUser,
    paginationQuery: PaginationQueryDto,
    status?: ProformaStatus,
    contactId?: string,
  ): Promise<PaginatedResult<Proforma>> {
    const where: Prisma.ProformaWhereInput = withSubsidiaryScope(
      {},
      resolveScopeContext(user),
    );
    await this.expirePending(where);
    if (status) {
      where.status = status;
    }
    if (contactId) {
      where.contactId = contactId;
    }

    if (paginationQuery.search) {
      where.OR = [
        {
          proformaNumber: {
            contains: paginationQuery.search,
            mode: 'insensitive',
          },
        },
        {
          clientName: { contains: paginationQuery.search, mode: 'insensitive' },
        },
        {
          clientCompany: {
            contains: paginationQuery.search,
            mode: 'insensitive',
          },
        },
      ];
    }

    return paginate<Proforma>(
      this.prisma.proforma,
      {
        where,
        include: {
          items: { include: { product: true } },
          // The edit/revise wizard is fed from this list: without the schedule a revision would drop it.
          installments: { orderBy: { order: 'asc' } },
          subsidiary: {
            select: {
              subsidiaryName: true,
              address: true,
              phone: true,
              email: true,
              niu: true,
              rccm: true,
              bankName: true,
              accountNumber: true,
            },
          },
          order: { select: { salesRepId: true } },
          lead: true,
          contact: true,
          opportunity: true,
          createdByUser: { select: creatorSelect },
        },
        orderBy: { createdAt: 'desc' },
      },
      paginationQuery,
    );
  }

  /**
   * Compte les proformas par statut pour alimenter les badges d'onglets côté
   * frontend, sans avoir à charger toute la liste en mémoire.
   */
  async getStatusCounts(user: JwtUser) {
    const scope = withSubsidiaryScope({}, resolveScopeContext(user));
    await this.expirePending(scope);
    const [
      all,
      draft,
      sent,
      viewed,
      accepted,
      rejected,
      expired,
      converted,
      superseded,
    ] = await Promise.all([
      this.prisma.proforma.count({ where: scope }),
      ...[
        ProformaStatus.DRAFT,
        ProformaStatus.SENT,
        ProformaStatus.VIEWED,
        ProformaStatus.ACCEPTED,
        ProformaStatus.REJECTED,
        ProformaStatus.EXPIRED,
        ProformaStatus.CONVERTED,
        ProformaStatus.SUPERSEDED,
      ].map((status) =>
        this.prisma.proforma.count({ where: { ...scope, status } }),
      ),
    ]);

    return {
      all,
      draft,
      sent,
      viewed,
      accepted,
      rejected,
      expired,
      converted,
      superseded,
    };
  }

  private expirePending(scope: Prisma.ProformaWhereInput) {
    return this.prisma.proforma.updateMany({
      where: {
        ...scope,
        status: { in: pendingDecision },
        validityDate: { lte: new Date() },
      },
      data: { status: ProformaStatus.EXPIRED },
    });
  }

  async findOne(id: string, user: JwtUser) {
    const proforma = await this.prisma.proforma.findUnique({
      where: withSubsidiaryScope({ id }, resolveScopeContext(user)),
      include: {
        items: {
          include: {
            product: true,
          },
        },
        lead: true,
        contact: true,
        createdByUser: { select: creatorSelect },
        opportunity: true,
        installments: { orderBy: { order: 'asc' } },
      },
    });

    if (!proforma) {
      throw new NotFoundException(`Proforma with ID "${id}" not found.`);
    }

    if (
      pendingDecision.includes(proforma.status) &&
      proforma.validityDate <= new Date()
    ) {
      return { ...proforma, status: ProformaStatus.EXPIRED };
    }
    return proforma;
  }

  async update(
    id: string,
    updateProformaDto: UpdateProformaDto,
    user: JwtUser,
  ) {
    const proforma = await this.findOne(id, user);

    // Vérifier que la proforma est en DRAFT
    if (proforma.status !== ProformaStatus.DRAFT) {
      throw new BadRequestException('Only draft proformas can be updated.');
    }

    const { items, validityDays, validityDate, installments, ...changes } =
      updateProformaDto;
    if (items && proforma.items.some((item) => item.quoteId)) {
      throw new BadRequestException(
        'Les lignes issues de devis ne se modifient pas ici : révisez les devis puis recréez la proforma.',
      );
    }
    const data: Prisma.ProformaUpdateInput = { ...changes };
    if (validityDate) {
      data.validityDate = new Date(validityDate);
    } else if (validityDays) {
      data.validityDate = addDays(new Date(), validityDays);
    }

    const nextApplyTax = changes.applyTax ?? proforma.applyTax;
    let nextTaxRate = proforma.taxRate.toNumber();
    if (changes.applyTax !== undefined) {
      const { rate } = await resolveVat(
        this.prisma,
        proforma.subsidiaryId,
        changes.applyTax,
      );
      nextTaxRate = rate.mul(PERCENT).toNumber();
      data.taxRate = nextTaxRate;
    }
    // Sans nouveau choix, les taux déjà figés sur le brouillon sont conservés.
    const hasTaxChanges =
      changes.applyTax !== undefined ||
      changes.applyAir !== undefined ||
      changes.applyVatWithholding !== undefined;
    const withholdingRates: WithholdingRates = hasTaxChanges
      ? await resolveWithholdings(
          this.prisma,
          proforma.subsidiaryId,
          {
            applyAir: changes.applyAir ?? proforma.applyAir,
            applyVatWithholding:
              changes.applyVatWithholding ??
              (nextApplyTax && proforma.applyVatWithholding),
          },
          nextApplyTax,
        )
      : copyWithholdings(proforma);

    if (
      items ||
      hasTaxChanges ||
      changes.globalDiscount !== undefined ||
      changes.globalDiscountType !== undefined
    ) {
      const amountItems: ProformaItemDto[] =
        items ??
        proforma.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toNumber(),
          discount: item.discount ? Number(item.discount) : 0,
          discountType: item.discountType ?? DiscountType.AMOUNT,
          assemblyPrice: item.assemblyPrice ? Number(item.assemblyPrice) : 0,
        }));
      const nextGlobalDiscount =
        changes.globalDiscount ?? Number(proforma.globalDiscount ?? 0);
      const nextGlobalDiscountType =
        changes.globalDiscountType ??
        proforma.globalDiscountType ??
        DiscountType.AMOUNT;

      const amounts = this.calculateAmounts(
        amountItems,
        nextTaxRate,
        nextApplyTax,
        nextGlobalDiscount,
        nextGlobalDiscountType,
      );
      Object.assign(
        data,
        amounts,
        applyWithholdings(
          withholdingRates,
          amounts.subtotal,
          amounts.taxAmount,
        ),
      );
    }
    const nextTotal =
      (data.totalAmount as number | undefined) ?? proforma.totalAmount;
    const nextInstallments = installments ?? proforma.installments;
    if (
      installments ||
      (data.totalAmount !== undefined && nextInstallments.length)
    ) {
      data.installments = {
        deleteMany: {},
        create: buildInstallments(nextTotal, nextInstallments),
      };
    }
    if (items) {
      data.items = {
        deleteMany: {},
        create: items.map((item) => ({
          id: generateId(ID_PREFIXES.PROFORMAITEM),
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discount: item.discount ?? 0,
          discountType: item.discountType ?? DiscountType.AMOUNT,
          assemblyPrice: item.assemblyPrice ?? null,
          specValues: item.specValues as Prisma.InputJsonValue | undefined,
          specSnapshot: item.specSnapshot as Prisma.InputJsonValue | undefined,
          productionStepsJson: item.productionStepsJson as
            | Prisma.InputJsonValue
            | undefined,
          marginPercent: item.marginPercent ?? null,
          description: item.description,
        })),
      };
    }
    // Remplacement des lignes et mise à jour du devis dans une seule écriture Prisma.
    return this.prisma.proforma.update({
      where: withSubsidiaryScope(
        { id, status: ProformaStatus.DRAFT },
        resolveScopeContext(user),
      ),
      data,
      include: {
        items: { include: { product: true } },
        lead: true,
        contact: true,
        createdByUser: { select: creatorSelect },
        installments: { orderBy: { order: 'asc' } },
      },
    });
  }

  async send(id: string, user: JwtUser) {
    const proforma = await this.findOne(id, user);

    if (
      proforma.status !== ProformaStatus.DRAFT ||
      proforma.validityDate <= new Date()
    ) {
      throw new BadRequestException(
        'Seuls les brouillons en cours de validité peuvent être envoyés.',
      );
    }
    assertInstallmentsComplete(proforma.installments);

    return this.prisma.proforma.update({
      where: withSubsidiaryScope(
        { id, status: proforma.status, validityDate: { gt: new Date() } },
        resolveScopeContext(user),
      ),
      data: {
        status: ProformaStatus.SENT,
        sentAt: new Date(),
      },
      include: {
        items: {
          include: {
            product: true,
          },
        },
        lead: true,
      },
    });
  }

  async markAsViewed(id: string, user: JwtUser) {
    const proforma = await this.findOne(id, user);

    if (
      proforma.status !== ProformaStatus.SENT &&
      proforma.status !== ProformaStatus.VIEWED
    ) {
      throw new BadRequestException(
        'Only sent or viewed proformas can be marked as viewed.',
      );
    }

    if (!proforma.viewedAt) {
      return this.prisma.proforma.update({
        where: withSubsidiaryScope(
          { id, status: proforma.status, validityDate: { gt: new Date() } },
          resolveScopeContext(user),
        ),
        data: {
          status: ProformaStatus.VIEWED,
          viewedAt: new Date(),
        },
      });
    }

    return proforma;
  }

  async accept(id: string, user: JwtUser) {
    const proforma = await this.findOne(id, user);

    if (!pendingDecision.includes(proforma.status)) {
      throw new BadRequestException(
        'Seules les proformas envoyées ou consultées et en cours de validité peuvent être acceptées.',
      );
    }

    const scope = resolveScopeContext(user);
    const shouldSyncLink =
      Boolean(proforma.opportunityId) ||
      (Boolean(proforma.leadId) && !proforma.contactId);

    if (!shouldSyncLink) {
      return this.prisma.proforma.update({
        where: withSubsidiaryScope(
          {
            id,
            status: { in: pendingDecision },
            validityDate: { gt: new Date() },
          },
          scope,
        ),
        data: { status: ProformaStatus.ACCEPTED, acceptedAt: new Date() },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      let resolvedContactId = proforma.contactId;
      if (!resolvedContactId && proforma.leadId) {
        let contact = await tx.contact.findUnique({
          where: { email: proforma.clientEmail },
        });
        if (!contact) {
          contact = await tx.contact.create({
            data: {
              id: generateId(ID_PREFIXES.CONTACT),
              contactName: proforma.clientName,
              company: proforma.clientCompany || proforma.clientName,
              email: proforma.clientEmail,
              phone: proforma.clientPhone,
              since: new Date(),
              address: '',
              subsidiaryId: proforma.subsidiaryId,
              status: ContactStatus.ACTIVE,
            },
          });
        }
        resolvedContactId = contact.id;
        await tx.lead.updateMany({
          where: { id: proforma.leadId, convertedContactId: null },
          data: {
            convertedContactId: contact.id,
            convertedAt: new Date(),
          },
        });
      }

      if (proforma.opportunityId) {
        await tx.opportunity.updateMany({
          where: {
            id: proforma.opportunityId,
            subsidiaryId: proforma.subsidiaryId,
          },
          data: {
            stage: OpportunityStage.WON,
            opportunityValue: proforma.totalAmount,
          },
        });
      }

      return tx.proforma.update({
        where: withSubsidiaryScope(
          {
            id,
            status: { in: pendingDecision },
            validityDate: { gt: new Date() },
          },
          scope,
        ),
        data: {
          status: ProformaStatus.ACCEPTED,
          acceptedAt: new Date(),
          ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
        },
      });
    });
  }

  async convert(
    id: string,
    user: JwtUser,
    dto: ConvertProformaDto,
    files: Express.Multer.File[] = [],
  ) {
    const proforma = await this.findOne(id, user);

    if (proforma.status === ProformaStatus.CONVERTED && proforma.orderId) {
      await Promise.all(files.map((file) => rm(file.path, { force: true })));
      return proforma;
    }

    if (proforma.status !== ProformaStatus.ACCEPTED) {
      throw new BadRequestException(
        'Seules les proformas acceptées peuvent être converties en commande.',
      );
    }

    const today = new Date().toLocaleDateString('sv-SE', {
      timeZone: 'Africa/Douala',
    });
    if (dto.paymentDueDate < today) {
      throw new BadRequestException(
        'L’échéance de paiement doit être aujourd’hui ou à une date ultérieure.',
      );
    }

    const inputs = new Map((dto.items ?? []).map((item) => [item.id, item]));
    const fileIndices = (dto.items ?? []).flatMap((item) =>
      item.designFileIndex === undefined ? [] : [item.designFileIndex],
    );
    const proformaItemIds = new Set(proforma.items.map((item) => item.id));
    if (
      inputs.size !== (dto.items?.length ?? 0) ||
      [...inputs.keys()].some((itemId) => !proformaItemIds.has(itemId)) ||
      fileIndices.length !== files.length ||
      new Set(fileIndices).size !== files.length ||
      fileIndices.some(
        (index) =>
          !files[index]?.filename.startsWith(`${proforma.subsidiaryId}/`),
      )
    ) {
      throw new BadRequestException(
        'Les articles ou fichiers de conversion ne correspondent pas à la proforma.',
      );
    }

    const definitions = new Map(
      await Promise.all(
        [...new Set(proforma.items.map((item) => item.productId))].map(
          async (productId) =>
            [
              productId,
              await this.productSpecs.getFormDefinition(productId),
            ] as const,
        ),
      ),
    );
    const orderItems = proforma.items.map((item) => {
      const input = inputs.get(item.id);
      const definition = definitions.get(item.productId);
      this.productSpecs.validateAgainstDefinition(
        definition,
        input?.specValues,
      );
      const file =
        input?.designFileIndex === undefined
          ? undefined
          : files[input.designFileIndex];
      const fields = [
        ...definition.ungroupedSpecifications,
        ...definition.groups.flatMap((group) => group.specifications),
      ];
      if (
        !file &&
        fields.some(
          (field) => field.type === SpecFieldType.UPLOAD && field.required,
        )
      ) {
        throw new BadRequestException(
          `Un fichier de production est requis pour « ${item.product.name} ».`,
        );
      }
      return {
        id: generateId(ID_PREFIXES.ORDERITEM),
        productId: item.productId,
        quoteId: item.quoteId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: this.computeLineDiscountAmount(
          Number(item.unitPrice) * item.quantity,
          Number(item.discount ?? 0),
          item.discountType ?? DiscountType.AMOUNT,
        ),
        assemblyPrice: item.assemblyPrice ?? null,
        total: this.computeLineNet(
          item.quantity,
          Number(item.unitPrice),
          Number(item.discount ?? 0),
          item.discountType ?? DiscountType.AMOUNT,
          Number(item.assemblyPrice ?? 0),
        ),
        specValues: (input?.specValues ?? item.specValues ?? undefined) as
          | Prisma.InputJsonObject
          | undefined,
        specSnapshot: (item.specSnapshot ??
          definition) as unknown as Prisma.InputJsonObject,
        designFileName: file?.originalname,
        designFileUrl: file
          ? `/public/order_item_img/${file.filename}`
          : undefined,
      };
    });

    const lineCosts = proforma.items.map((item, index) => {
      const steps = parseProductionSteps(item.productionStepsJson);
      return {
        steps,
        total: new Decimal(orderItems[index].total),
        assemblyPrice: item.assemblyPrice,
        productionCost: resolveProductionCost(steps),
      };
    });
    const netRatio = computeNetRatio(proforma.subtotal, lineCosts);
    const equipmentIds = [
      ...new Set(
        lineCosts.flatMap(({ steps }) => steps.map((s) => s.equipmentId)),
      ),
    ];

    const scope = resolveScopeContext(user);
    const { result, order } = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.proforma.updateMany({
        where: withSubsidiaryScope(
          { id, status: ProformaStatus.ACCEPTED, orderId: null },
          scope,
        ),
        data: { status: ProformaStatus.CONVERTED },
      });
      if (claimed.count !== 1) {
        const existing = await tx.proforma.findUnique({
          where: withSubsidiaryScope({ id }, scope),
        });
        if (existing?.status === ProformaStatus.CONVERTED && existing.orderId) {
          return { result: existing, order: null };
        }
        throw new ConflictException(
          'Ce proforma a déjà été modifié. Rechargez-le avant de réessayer.',
        );
      }
      let contact = proforma.contactId
        ? await tx.contact.findUnique({
            where: { id: proforma.contactId },
          })
        : null;
      if (!contact) {
        contact = await tx.contact.findUnique({
          where: { email: proforma.clientEmail },
        });
      }
      if (!contact) {
        contact = await tx.contact.create({
          data: {
            id: generateId(ID_PREFIXES.CONTACT),
            contactName: proforma.clientName,
            company: proforma.clientCompany || proforma.clientName,
            email: proforma.clientEmail,
            phone: proforma.clientPhone,
            since: new Date(),
            address: '',
            subsidiaryId: proforma.subsidiaryId,
            status: ContactStatus.ACTIVE,
          },
        });
      }

      if (proforma.opportunityId) {
        await tx.opportunity.updateMany({
          where: {
            id: proforma.opportunityId,
            subsidiaryId: proforma.subsidiaryId,
          },
          data: {
            stage: OpportunityStage.WON,
            opportunityValue: proforma.totalAmount,
          },
        });
      }

      const defaultTaxRate = await tx.taxRate.findFirstOrThrow({
        where: DEFAULT_VAT_WHERE,
      });

      const equipments = equipmentIds.length
        ? await tx.equipment.findMany({
            where: {
              id: { in: equipmentIds },
              subsidiaryId: proforma.subsidiaryId,
            },
            select: { id: true, equipmentName: true },
          })
        : [];
      if (equipments.length !== equipmentIds.length) {
        throw new BadRequestException(
          'Une machine prévue dans la proforma n’est plus disponible dans la filiale. Révisez la proforma.',
        );
      }
      const equipmentNames = new Map(
        equipments.map((e) => [e.id, e.equipmentName]),
      );
      const controls = buildOrderControls(
        await tx.commercialParams.findFirst(),
        {
          subtotal: proforma.subtotal,
          totalAmount: getNetToPay(proforma),
          lines: lineCosts,
        },
      );
      // L'échéancier, s'il existe, fixe l'acompte exigé avant production.
      const deposit = depositFromInstallments(proforma.installments);
      const orderItemsWithCosts = orderItems.map((item, index) => {
        const line = lineCosts[index];
        const margin = computeLineMargin(line, netRatio);
        if (!line.productionCost || !margin) return item;
        return {
          ...item,
          productionSteps: {
            create: line.steps.map((step) => ({
              ...step,
              id: generateId(ID_PREFIXES.ORDERITEMPRODUCTIONSTEP),
              equipmentNameSnapshot: equipmentNames.get(step.equipmentId),
            })),
          },
          productionSummary: {
            create: {
              id: generateId(ID_PREFIXES.ORDERITEMPRODUCTIONSUMMARY),
              totalProductionCost: line.productionCost,
              marginPercent: toStoredMargin(margin),
              finalPrice: line.total.mul(netRatio).toDecimalPlaces(2),
            },
          },
        };
      });

      const order = await tx.order.create({
        data: {
          id: generateId(ID_PREFIXES.ORDER),
          customerName: proforma.clientName,
          customerId: contact.id,
          salesRepId:
            proforma.createdByUser?.subsidiaryId === proforma.subsidiaryId
              ? proforma.createdBy
              : null,
          subsidiaryId: proforma.subsidiaryId,
          opportunityId: proforma.opportunityId,
          subtotal: proforma.subtotal,
          taxAmount: proforma.taxAmount,
          totalAmount: proforma.totalAmount,
          // Proforma en pourcentage (0-100), commande en fraction (0-1).
          taxRateValue: proforma.taxRate.div(PERCENT),
          taxRateId: defaultTaxRate.id,
          applyTax: proforma.applyTax ?? proforma.taxAmount.greaterThan(0),
          globalDiscount: proforma.globalDiscount ?? 0,
          globalDiscountType:
            proforma.globalDiscountType ?? DiscountType.AMOUNT,
          ...controls,
          ...(deposit && { requiredDepositAmount: deposit }),
          ...copyWithholdings(proforma),
          paymentDueDate: new Date(dto.paymentDueDate),
          status: OrderStatus.PENDING_VALIDATION,
          productionStatus: ProductionStatus.PREPRESS,
          paymentStatus: PaymentStatus.UNPAID,
          source: OrderSource.QUOTE_REQUEST,
          productionHistory: {
            create: {
              id: generateId(ID_PREFIXES.ORDERPRODUCTIONHISTORY),
              status: ProductionStatus.PREPRESS,
            },
          },
          orderItems: { create: orderItemsWithCosts },
          installments: {
            create: copyInstallmentsToOrder(proforma.installments, new Date()),
          },
        },
      });
      await this.materialNeeds?.planForOrder(tx, order.id);

      const updatedProforma = await tx.proforma.update({
        where: withSubsidiaryScope({ id }, scope),
        data: { orderId: order.id, contactId: contact.id },
        include: {
          items: { include: { product: true } },
        },
      });

      return { result: updatedProforma, order };
    });
    if (order) {
      await this.orderNotifications.created(order);
    } else {
      await Promise.all(files.map((file) => rm(file.path, { force: true })));
    }
    return result;
  }

  async reject(id: string, user: JwtUser, reason?: string) {
    const proforma = await this.findOne(id, user);

    if (
      proforma.status !== ProformaStatus.SENT &&
      proforma.status !== ProformaStatus.VIEWED
    ) {
      throw new BadRequestException(
        'Only sent or viewed proformas can be rejected.',
      );
    }

    return this.prisma.proforma.update({
      where: withSubsidiaryScope(
        {
          id,
          status: { in: pendingDecision },
          validityDate: { gt: new Date() },
        },
        resolveScopeContext(user),
      ),
      data: {
        status: ProformaStatus.REJECTED,
        rejectedAt: new Date(),
        ...(reason?.trim() ? { rejectionReason: reason.trim() } : {}),
      },
    });
  }

  /**
   * Crée une nouvelle révision (V1 -> V2...) d'une proforma envoyée/refusée/expirée
   * en conservant l'historique complet et en marquant la version précédente SUPERSEDED.
   */
  async revise(id: string, user: JwtUser) {
    const proforma = await this.findOne(id, user);
    const revisable: ProformaStatus[] = [
      ProformaStatus.SENT,
      ProformaStatus.VIEWED,
      ProformaStatus.REJECTED,
      ProformaStatus.EXPIRED,
    ];
    if (!revisable.includes(proforma.status)) {
      throw new BadRequestException(
        'Seules les proformas envoyées, consultées, refusées ou expirées peuvent être révisées en nouvelle version.',
      );
    }

    const scope = resolveScopeContext(user);
    const rootId = proforma.rootProformaId ?? proforma.id;
    const nextVersion = (proforma.versionNumber ?? 1) + 1;
    const baseNumber = proforma.proformaNumber.replace(/-V\d+$/i, '');
    const nextNumber = `${baseNumber}-V${nextVersion}`;
    const params = await this.prisma.commercialParams?.findFirst?.();
    const validityDays = params?.proformaDefaultValidityDays ?? 15;

    return this.prisma.$transaction(async (tx) => {
      const next = await tx.proforma.create({
        data: {
          id: generateId(ID_PREFIXES.PROFORMA),
          proformaNumber: nextNumber,
          leadId: proforma.leadId,
          opportunityId: proforma.opportunityId,
          contactId: proforma.contactId,
          versionNumber: nextVersion,
          rootProformaId: rootId,
          parentProformaId: proforma.id,
          isLatest: true,
          clientName: proforma.clientName,
          clientEmail: proforma.clientEmail,
          clientPhone: proforma.clientPhone,
          clientCompany: proforma.clientCompany,
          applyTax: proforma.applyTax,
          ...copyWithholdings(proforma),
          globalDiscount: proforma.globalDiscount,
          globalDiscountType: proforma.globalDiscountType,
          subtotal: proforma.subtotal,
          taxRate: proforma.taxRate,
          taxAmount: proforma.taxAmount,
          totalAmount: proforma.totalAmount,
          validityDate: addDays(new Date(), validityDays),
          notes: proforma.notes,
          deliveryTerms: proforma.deliveryTerms,
          paymentTerms: proforma.paymentTerms,
          installments: {
            create: buildInstallments(
              proforma.totalAmount,
              proforma.installments,
            ),
          },
          status: ProformaStatus.DRAFT,
          createdBy: user.id,
          subsidiaryId: proforma.subsidiaryId,
          items: {
            create: proforma.items.map((item) => ({
              id: generateId(ID_PREFIXES.PROFORMAITEM),
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              discount: item.discount,
              discountType: item.discountType,
              assemblyPrice: item.assemblyPrice,
              specValues: item.specValues as Prisma.InputJsonValue | undefined,
              specSnapshot: item.specSnapshot as
                | Prisma.InputJsonValue
                | undefined,
              productionStepsJson: item.productionStepsJson as
                | Prisma.InputJsonValue
                | undefined,
              marginPercent: item.marginPercent,
              description: item.description,
              quoteId: item.quoteId,
            })),
          },
        },
        include: {
          items: { include: { product: true } },
          lead: true,
          contact: true,
          opportunity: true,
          createdByUser: { select: creatorSelect },
        },
      });

      await tx.proforma.updateMany({
        where: withSubsidiaryScope({ id: proforma.id }, scope),
        data: {
          status: ProformaStatus.SUPERSEDED,
          isLatest: false,
          supersededById: next.id,
        },
      });

      return next;
    });
  }

  /**
   * Retourne toute la généalogie des versions (V1, V2...) d'une proforma.
   */
  async getVersions(id: string, user: JwtUser) {
    const proforma = await this.findOne(id, user);
    const rootId = proforma.rootProformaId ?? proforma.id;
    const scope = withSubsidiaryScope({}, resolveScopeContext(user));
    return this.prisma.proforma.findMany({
      where: {
        ...scope,
        OR: [{ id: rootId }, { rootProformaId: rootId }],
      },
      orderBy: { versionNumber: 'asc' },
      select: {
        id: true,
        proformaNumber: true,
        versionNumber: true,
        status: true,
        isLatest: true,
        totalAmount: true,
        validityDate: true,
        createdAt: true,
        sentAt: true,
        acceptedAt: true,
        rejectedAt: true,
        supersededById: true,
      },
    });
  }

  async remove(id: string, user: JwtUser) {
    const proforma = await this.findOne(id, user);

    if (proforma.status !== ProformaStatus.DRAFT) {
      throw new BadRequestException('Only draft proformas can be deleted.');
    }

    // Une V1 supprimée rend ses devis ; une révision V2 garde les devis consommés.
    const quoteIds =
      proforma.versionNumber === 1
        ? proforma.items.flatMap((item) => (item.quoteId ? [item.quoteId] : []))
        : [];
    await this.prisma.$transaction(async (tx) => {
      await tx.proforma.delete({
        where: withSubsidiaryScope(
          { id, status: proforma.status },
          resolveScopeContext(user),
        ),
      });
      if (quoteIds.length) {
        await tx.quote.updateMany({
          where: { id: { in: quoteIds }, status: QuoteStatus.CONVERTED },
          data: { status: QuoteStatus.VALIDATED },
        });
      }
    });

    return {
      message: `Proforma "${proforma.proformaNumber}" deleted successfully.`,
    };
  }

  // Utilitaires privés

  private async generateProformaNumber(subsidiaryId: string): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.prisma.proforma.count({
      where: {
        subsidiaryId,
        createdAt: {
          gte: new Date(`${year}-01-01`),
          lt: new Date(`${year + 1}-01-01`),
        },
      },
    });

    const number = String(count + 1).padStart(4, '0');
    return `PRO-${year}-${number}`;
  }

  private computeLineDiscountAmount(
    gross: number,
    discount: number,
    discountType: DiscountType,
  ): number {
    if (!discount || discount <= 0) return 0;
    const raw =
      discountType === DiscountType.PERCENT
        ? (gross * discount) / 100
        : discount;
    return Math.min(gross, Math.max(0, Math.round(raw * 100) / 100));
  }

  private computeLineNet(
    quantity: number,
    unitPrice: number,
    discount: number,
    discountType: DiscountType,
    assemblyPrice: number,
  ): number {
    const gross = quantity * unitPrice;
    const discountAmount = this.computeLineDiscountAmount(
      gross,
      discount,
      discountType,
    );
    return Math.max(
      0,
      Math.round((gross - discountAmount + assemblyPrice) * 100) / 100,
    );
  }

  private calculateAmounts(
    items: ProformaItemDto[],
    taxRate: number,
    applyTax: boolean = true,
    globalDiscount: number = 0,
    globalDiscountType: DiscountType = DiscountType.AMOUNT,
  ) {
    // Les prix des lignes d'une proforma sont TTC lorsque applyTax est activé :
    // la TVA est extraite du net après remises ; si applyTax = false, TVA = 0.
    const linesSum = items.reduce(
      (sum, item) =>
        sum +
        this.computeLineNet(
          item.quantity,
          item.unitPrice,
          item.discount ?? 0,
          item.discountType ?? DiscountType.AMOUNT,
          item.assemblyPrice ?? 0,
        ),
      0,
    );
    const globalDiscountAmount = this.computeLineDiscountAmount(
      linesSum,
      globalDiscount,
      globalDiscountType,
    );
    const totalAmount = Math.max(0, linesSum - globalDiscountAmount);
    const roundedTotal = Math.round(totalAmount * 100) / 100;
    const effectiveRate = applyTax ? Math.max(0, taxRate) : 0;
    const taxAmount =
      effectiveRate > 0
        ? Math.round(
            ((roundedTotal * effectiveRate) / (100 + effectiveRate)) * 100,
          ) / 100
        : 0;
    const subtotal = Math.round((roundedTotal - taxAmount) * 100) / 100;

    return {
      subtotal,
      taxAmount,
      totalAmount: roundedTotal,
    };
  }
}
