import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ItemType,
  Prisma,
  QuoteStatus,
  RecordSequenceKind,
} from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { ID_PREFIXES } from '../../common/constants/id-prefixes.const';
import { paginate } from '../../common/pagination/pagination';
import { deriveSubsidiaryCode } from '../../common/subsidiaries/subsidiaries/subsidiary-code';
import { generateId } from '../../common/utils/generate-id.util';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { nextRecordNumber } from '../../common/utils/record-number';
import {
  resolveScopeContext,
  withSubsidiaryScope,
} from '../../common/utils/subsidiary-scope';
import { QuoteInputDto, QuoteListQueryDto } from './dto/quote.dto';
import {
  CalculatedCostLine,
  QuoteCalculation,
  QuoteCalculatorService,
} from './quote-calculator.service';

export const QUOTE_DETAIL_INCLUDE = {
  costLines: {
    orderBy: { order: 'asc' },
    include: {
      packagingUnit: { include: { unit: true } },
      materialItem: { select: { id: true, name: true } },
      equipment: { select: { id: true, equipmentName: true } },
    },
  },
  serviceItem: { select: { id: true, name: true } },
  createdBy: { select: { id: true, userName: true } },
} satisfies Prisma.QuoteInclude;

export interface ConvertedQuoteInput {
  subsidiaryId: string;
  userId: string;
  dto: QuoteInputDto;
}

// Statuts texte de QuoteRequest (pas d'enum en base), mêmes valeurs que le CRM.
const OPEN_REQUEST_STATUSES = ['NEW', 'IN_PROGRESS'];
const QUOTED_REQUEST_STATUS = 'QUOTED';

const EDITABLE: QuoteStatus[] = [QuoteStatus.DRAFT];
const CANCELLABLE: QuoteStatus[] = [QuoteStatus.DRAFT, QuoteStatus.VALIDATED];

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: QuoteCalculatorService,
  ) {}

  /** Calcul sans enregistrement, pour le récapitulatif en direct. */
  async preview(dto: QuoteInputDto, user: JwtUser) {
    const calc = await this.calculator.calculate(dto, user.subsidiaryId);
    return toPreview(calc);
  }

  findAll(user: JwtUser, query: QuoteListQueryDto) {
    const where: Prisma.QuoteWhereInput = withSubsidiaryScope(
      {},
      resolveScopeContext(user),
    );
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = ['quoteNumber', 'clientName', 'clientCompany'].map(
        (field) => ({
          [field]: { contains: query.search, mode: 'insensitive' },
        }),
      );
    }
    return paginate(
      this.prisma.quote,
      {
        where,
        include: { serviceItem: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
      },
      query,
    );
  }

  async findOne(id: string, user: JwtUser) {
    const quote = await this.prisma.quote.findFirst({
      where: withSubsidiaryScope({ id }, resolveScopeContext(user)),
      include: QUOTE_DETAIL_INCLUDE,
    });
    if (!quote) throw new NotFoundException('Devis introuvable.');
    return quote;
  }

  /** Devis complet avec la filiale, pour l'export PDF ou tableur. */
  async findForDocument(id: string, user: JwtUser) {
    const quote = await this.prisma.quote.findFirst({
      where: withSubsidiaryScope({ id }, resolveScopeContext(user)),
      include: { ...QUOTE_DETAIL_INCLUDE, subsidiary: true },
    });
    if (!quote) throw new NotFoundException('Devis introuvable.');
    return quote;
  }

  async create(dto: QuoteInputDto, user: JwtUser, copiedFromId?: string) {
    const subsidiaryId = user.subsidiaryId;
    const calc = await this.checkedCalculation(dto, subsidiaryId);
    const quote = await this.prisma.$transaction(async (tx) => {
      const quoteNumber = await this.nextNumber(tx, subsidiaryId);
      if (dto.quoteRequestId) {
        // La demande boutique est traitée dès qu'un devis la chiffre.
        await tx.quoteRequest.updateMany({
          where: {
            id: dto.quoteRequestId,
            status: { in: OPEN_REQUEST_STATUSES },
          },
          data: { status: QUOTED_REQUEST_STATUS },
        });
      }
      return tx.quote.create({
        data: {
          id: generateId(ID_PREFIXES.QUOTE),
          quoteNumber,
          subsidiaryId,
          createdById: user.id,
          copiedFromId,
          ...quoteData(dto, calc),
          costLines: { create: calc.lines.map(lineData) },
        },
        include: QUOTE_DETAIL_INCLUDE,
      });
    });
    return { ...quote, marginCheck: calc.marginCheck };
  }

  /**
   * Devis figé d'une ligne de commande directe : créé déjà converti, dans la
   * transaction de la commande. Le calcul vient de l'appelant (déjà fait hors
   * transaction) ; le client est celui de la commande, contrôlé par elle.
   */
  async createConverted(
    tx: Prisma.TransactionClient,
    input: ConvertedQuoteInput,
    calc: QuoteCalculation,
  ) {
    const quoteNumber = await this.nextNumber(tx, input.subsidiaryId);
    const now = new Date();
    return tx.quote.create({
      data: {
        id: generateId(ID_PREFIXES.QUOTE),
        quoteNumber,
        subsidiaryId: input.subsidiaryId,
        createdById: input.userId,
        ...quoteData(input.dto, calc),
        status: QuoteStatus.CONVERTED,
        validatedAt: now,
        costLines: { create: calc.lines.map(lineData) },
      },
      select: { id: true },
    });
  }

  async update(id: string, dto: QuoteInputDto, user: JwtUser) {
    const current = await this.findOne(id, user);
    assertStatus(
      current.status,
      EDITABLE,
      'Seul un devis brouillon se modifie.',
    );
    const calc = await this.checkedCalculation(dto, current.subsidiaryId);
    const quote = await this.prisma.$transaction(async (tx) => {
      await tx.quoteCostLine.deleteMany({ where: { quoteId: id } });
      return tx.quote.update({
        where: { id },
        data: {
          ...quoteData(dto, calc),
          costLines: { create: calc.lines.map(lineData) },
        },
        include: QUOTE_DETAIL_INCLUDE,
      });
    });
    return { ...quote, marginCheck: calc.marginCheck };
  }

  async validate(id: string, user: JwtUser) {
    const quote = await this.findOne(id, user);
    assertStatus(quote.status, EDITABLE, 'Ce devis est déjà validé.');
    if (!quote.costLines.length || quote.totalCost.lte(0)) {
      throw new BadRequestException('Un devis sans coût ne peut être validé.');
    }
    return this.setStatus(id, QuoteStatus.VALIDATED, {
      validatedAt: new Date(),
    });
  }

  async cancel(id: string, user: JwtUser) {
    const quote = await this.findOne(id, user);
    assertStatus(
      quote.status,
      CANCELLABLE,
      'Ce devis ne peut plus être annulé.',
    );
    return this.setStatus(id, QuoteStatus.CANCELLED);
  }

  /** Copie un devis existant en brouillon (pas de modèles : on copie). */
  async copy(id: string, user: JwtUser) {
    const source = await this.findOne(id, user);
    return this.create(toInput(source), user, source.id);
  }

  private setStatus(
    id: string,
    status: QuoteStatus,
    extra: Prisma.QuoteUpdateInput = {},
  ) {
    return this.prisma.quote.update({
      where: { id },
      data: { status, ...extra },
      include: QUOTE_DETAIL_INCLUDE,
    });
  }

  private async checkedCalculation(dto: QuoteInputDto, subsidiaryId: string) {
    await Promise.all([
      this.assertService(dto.serviceItemId),
      this.assertClientLinks(dto, subsidiaryId),
    ]);
    const calc = await this.calculator.calculate(dto, subsidiaryId);
    if (calc.marginCheck === 'BLOCK') {
      throw new BadRequestException(
        'Marge hors de la fourchette autorisée par les paramètres commerciaux.',
      );
    }
    return calc;
  }

  private async assertService(itemId: string) {
    const found = await this.prisma.item.count({
      where: { id: itemId, type: ItemType.SERVICE },
    });
    if (!found) throw new BadRequestException('Service introuvable.');
  }

  /** Empêche de rattacher le devis au client d'une autre filiale. */
  private async assertClientLinks(dto: QuoteInputDto, subsidiaryId: string) {
    const scoped = (id?: string) => ({ where: { id, subsidiaryId } });
    const checks: [string | undefined, () => Promise<number>][] = [
      [dto.contactId, () => this.prisma.contact.count(scoped(dto.contactId))],
      [dto.leadId, () => this.prisma.lead.count(scoped(dto.leadId))],
      [
        dto.opportunityId,
        () => this.prisma.opportunity.count(scoped(dto.opportunityId)),
      ],
      [
        dto.quoteRequestId,
        () => this.prisma.quoteRequest.count(scoped(dto.quoteRequestId)),
      ],
    ];
    const counts = await Promise.all(
      checks.map(([id, count]) => (id ? count() : Promise.resolve(1))),
    );
    if (counts.some((count) => count === 0)) {
      throw new BadRequestException('Client ou demande introuvable.');
    }
  }

  private async nextNumber(tx: Prisma.TransactionClient, subsidiaryId: string) {
    const sub = await tx.subsidiary.findUniqueOrThrow({
      where: { id: subsidiaryId },
      select: { code: true, subsidiaryName: true },
    });
    const code = sub.code || deriveSubsidiaryCode(sub.subsidiaryName, []);
    return nextRecordNumber(
      tx,
      { id: subsidiaryId, code },
      RecordSequenceKind.QUOTE,
      new Date(),
    );
  }
}

function assertStatus(
  status: QuoteStatus,
  allowed: QuoteStatus[],
  message: string,
) {
  if (!allowed.includes(status)) throw new ConflictException(message);
}

function quoteData(dto: QuoteInputDto, calc: QuoteCalculation) {
  const { totals } = calc;
  return {
    contactId: dto.contactId ?? null,
    leadId: dto.leadId ?? null,
    opportunityId: dto.opportunityId ?? null,
    quoteRequestId: dto.quoteRequestId ?? null,
    clientName: dto.clientName.trim(),
    clientCompany: dto.clientCompany?.trim() || null,
    clientEmail: dto.clientEmail?.trim() || null,
    clientPhone: dto.clientPhone?.trim() || null,
    serviceItemId: dto.serviceItemId,
    specValues: (dto.specValues ?? Prisma.DbNull) as Prisma.InputJsonValue,
    quantity: dto.quantity,
    marginPercent: dto.marginPercent,
    notes: dto.notes?.trim() || null,
    applyTax: calc.applyTax,
    taxRate: calc.taxRate,
    unitCost: totals.unitCost,
    unitPriceHt: totals.unitPriceHt,
    unitPriceTtc: totals.unitPriceTtc,
    totalCost: totals.totalCost,
    totalHt: totals.totalHt,
    taxAmount: totals.taxAmount,
    totalTtc: totals.totalTtc,
    realMarginPercent: totals.realMarginPercent,
  };
}

function lineData(line: CalculatedCostLine) {
  // `sheets` ne sert qu'à l'affichage du calcul : pas de colonne.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sheets, ...persisted } = line;
  return { id: generateId(ID_PREFIXES.QUOTECOSTLINE), ...persisted };
}

function toPreview(calc: QuoteCalculation) {
  return {
    lines: calc.lines,
    totals: calc.totals,
    applyTax: calc.applyTax,
    taxRate: calc.taxRate,
    marginCheck: calc.marginCheck,
  };
}

type QuoteDetail = Awaited<ReturnType<QuotesService['findOne']>>;

/** Saisies d'un devis existant, pour le copier : les montants sont recalculés. */
function toInput(quote: QuoteDetail): QuoteInputDto {
  const optional = <T>(value: T | null) => value ?? undefined;
  return {
    contactId: optional(quote.contactId),
    leadId: optional(quote.leadId),
    opportunityId: optional(quote.opportunityId),
    clientName: quote.clientName,
    clientCompany: optional(quote.clientCompany),
    clientEmail: optional(quote.clientEmail),
    clientPhone: optional(quote.clientPhone),
    serviceItemId: quote.serviceItemId,
    specValues:
      (quote.specValues as Record<string, unknown> | null) ?? undefined,
    quantity: quote.quantity,
    marginPercent: quote.marginPercent.toNumber(),
    applyTax: quote.applyTax,
    notes: optional(quote.notes),
    costLines: quote.costLines.map((line) => ({
      costPostId: optional(line.costPostId),
      label: line.label,
      kind: line.kind,
      unitLabel: optional(line.unitLabel),
      materialItemId: optional(line.materialItemId),
      packagingUnitId: optional(line.packagingUnitId),
      piecesPerSheet: line.piecesPerSheet?.toNumber(),
      wastePercent: line.wastePercent?.toNumber(),
      equipmentId: optional(line.equipmentId),
      hours: line.hours?.toNumber(),
      quantity: line.quantity.toNumber(),
      multiplier: line.multiplier.toNumber(),
      rate: line.rate.toNumber(),
    })),
  };
}
