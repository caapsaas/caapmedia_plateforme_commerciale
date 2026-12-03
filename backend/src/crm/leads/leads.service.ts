// src/crm/leads/leads.service.ts
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { PublicQuoteRequestDto } from './dto/public-quote-request.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import {
  User,
  LeadStatus,
  NotificationType,
  OpportunityStage,
  OpportunitySource,
  UserRole,
  Prisma,
} from '@prisma/client';
import { ContactsService } from '../contacts/contacts.service';
import { CreateContactDto } from '../contacts/dto/create-contact.dto';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';
import { paginate, PaginatedResult } from 'src/common/pagination/pagination';
import { withSubsidiaryScope } from 'src/common/utils/subsidiary-scope';
import { NotificationsService } from 'src/notifications/notifications.service';
import type { Lead } from '@prisma/client';

// Réponse identique que l'email soit connu ou non (anti-énumération).
const PUBLIC_QUOTE_RESPONSE = { success: true } as const;

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contactsService: ContactsService, // Injecter ContactsService
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /**
   * Crée un lead depuis le formulaire public de demande de devis (sans authentification).
   * Rattaché à la filiale principale (siège) — le commercial sera assigné manuellement.
   */
  async createPublicLead(
    dto: PublicQuoteRequestDto,
    files: Express.Multer.File[] = [],
  ) {
    const quoteItems = await this.buildQuoteRequestItems(dto, files);
    const itemsRelation =
      quoteItems.length > 0 ? { items: { create: quoteItems } } : {};

    const existing = await this.prisma.lead.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      // Route non authentifiée : ne jamais modifier la fiche existante, ni la
      // renvoyer. La demande est seulement rattachée au prospect.
      const createdRequest = await this.prisma.quoteRequest.create({
        data: {
          subsidiaryId: existing.subsidiaryId,
          leadId: existing.id,
          contactId: existing.convertedContactId,
          ...this.toQuoteRequester(dto),
          ...itemsRelation,
        },
      });
      await this.notifyQuoteRequestReceived(
        existing.subsidiaryId,
        dto,
        createdRequest?.id,
        quoteItems.length,
      );
      return PUBLIC_QUOTE_RESPONSE;
    }

    // Utilise le siège (première filiale par nom) comme filiale par défaut pour les leads publics.
    const defaultSubsidiary = await this.prisma.subsidiary.findFirst({
      orderBy: { subsidiaryName: 'asc' },
    });
    if (!defaultSubsidiary) {
      throw new BadRequestException(
        'Aucune filiale configurée. Impossible de créer le lead.',
      );
    }

    const createdLead = await this.prisma.lead.create({
      data: {
        leadName: dto.leadName,
        company: dto.company,
        email: dto.email,
        phone: dto.phone,
        description: dto.description,
        status: LeadStatus.NEW,
        subsidiaryId: defaultSubsidiary.id,
        quoteRequests: {
          create: {
            subsidiaryId: defaultSubsidiary.id,
            ...this.toQuoteRequester(dto),
            ...itemsRelation,
          },
        },
      },
    });
    await this.notifyQuoteRequestReceived(
      defaultSubsidiary.id,
      dto,
      createdLead?.id,
      quoteItems.length,
    );
    return PUBLIC_QUOTE_RESPONSE;
  }

  private async buildQuoteRequestItems(
    dto: PublicQuoteRequestDto,
    files: Express.Multer.File[],
  ) {
    const rawItems = (Array.isArray(dto.items) ? dto.items : []).filter(
      (i) => typeof i?.productId === 'string' && i.productId.trim().length > 0,
    );
    if (rawItems.length === 0 || !this.prisma.item?.findMany) {
      return [];
    }
    const productIds = [...new Set(rawItems.map((i) => i.productId))];
    const existingItems = await this.prisma.item.findMany({
      where: { id: { in: productIds } },
      select: { id: true },
    });
    const validIds = new Set(existingItems.map((i) => i.id));

    return rawItems
      .filter((item) => validIds.has(item.productId) && item.quantity > 0)
      .map((item) => {
        const file =
          typeof item.designFileIndex === 'number'
            ? files[item.designFileIndex]
            : undefined;
        return {
          productId: item.productId,
          quantity: item.quantity,
          specValues: item.specValues as Prisma.InputJsonValue | undefined,
          designFileName: file?.originalname ?? item.designFileName ?? null,
          designFileUrl: file
            ? `/public/order_item_img/${file.filename}`
            : null,
          notes: item.notes ?? null,
        };
      });
  }

  private async notifyQuoteRequestReceived(
    subsidiaryId: string,
    dto: PublicQuoteRequestDto,
    referenceId?: string,
    itemCount = 0,
  ) {
    if (!this.notifications) return;
    try {
      const roles: UserRole[] = [UserRole.COMMERCIAL, UserRole.ADMIN];
      const suffix =
        itemCount > 0
          ? ` (${itemCount} article${itemCount > 1 ? 's' : ''})`
          : '';
      await Promise.all(
        roles.map((role) =>
          this.notifications.notifyUsersByRole(subsidiaryId, role, {
            title: 'Nouvelle demande de devis en ligne',
            message: `${dto.leadName} (${dto.company}) a soumis une demande de devis${suffix}.`,
            type: NotificationType.QUOTE_REQUEST_RECEIVED,
            data: {
              event: 'quote_request.received',
              subsidiaryId,
              ...(referenceId ? { referenceId } : {}),
            },
          }),
        ),
      );
    } catch {
      // Ne pas faire échouer la soumission client en cas d'erreur de notification.
    }
  }

  private toQuoteRequester(dto: PublicQuoteRequestDto) {
    return {
      requesterName: dto.leadName,
      requesterCompany: dto.company,
      requesterEmail: dto.email,
      requesterPhone: dto.phone,
      notes: dto.description,
    };
  }

  async create(createLeadDto: CreateLeadDto, user: User) {
    // Récupérer l'utilisateur complet depuis la base pour s'assurer que les rôles sont à jour
    const fullUser = await this.prisma.user.findUnique({
      where: { id: user.id },
    });
    if (!fullUser) {
      throw new NotFoundException(`User with ID "${user.id}" not found.`);
    }

    // Lead.salesRepId référence Employee.id (et non User.id).
    let finalSalesRepId: string | null = null;

    if (fullUser.userRole === UserRole.ADMIN && createLeadDto.salesRepId) {
      // Accepter l'identifiant employé ou, pour compatibilité, l'identifiant
      // utilisateur envoyé par les anciens clients.
      let salesRepEmployee = await this.prisma.employee.findUnique({
        where: { id: createLeadDto.salesRepId },
        select: { id: true },
      });
      if (!salesRepEmployee) {
        const salesRepUser = await this.prisma.user.findUnique({
          where: { id: createLeadDto.salesRepId },
          select: { email: true },
        });
        if (salesRepUser) {
          salesRepEmployee = await this.prisma.employee.findUnique({
            where: { email: salesRepUser.email },
            select: { id: true },
          });
        }
      }
      if (!salesRepEmployee) {
        throw new NotFoundException(
          `No employee record found for sales representative "${createLeadDto.salesRepId}".`,
        );
      }
      finalSalesRepId = salesRepEmployee.id;
    } else if (fullUser.userRole === UserRole.COMMERCIAL) {
      // Un commercial n'est lié que si sa fiche employé correspond par email.
      // Les Super Admins et les autres rôles restent non assignés.
      const creatorEmployee = await this.prisma.employee.findUnique({
        where: { email: fullUser.email },
        select: { id: true },
      });
      finalSalesRepId = creatorEmployee?.id ?? null;
    }

    // Vérifier si une piste avec cet email existe déjà
    const email = createLeadDto.email?.trim() || null;
    const existingLead = email
      ? await this.prisma.lead.findUnique({ where: { email } })
      : null;

    if (existingLead) {
      throw new ConflictException(
        `A lead with the email "${createLeadDto.email}" already exists.`,
      );
    }

    // Créer la piste
    return this.prisma.lead.create({
      data: {
        ...createLeadDto, // Garde les autres champs du DTO
        email,
        phone: createLeadDto.phone?.trim() || null,
        subsidiaryId: fullUser.subsidiaryId,
        salesRepId: finalSalesRepId, // Applique le commercial correctement assigné
      },
    });
  }

  async findAll(
    user: User,
    paginationQuery: PaginationQueryDto,
    filterSubsidiaryId?: string,
    filterSalesRepId?: string,
  ): Promise<PaginatedResult<Lead>> {
    const isSuperAdmin = user.userRole === UserRole.SUPER_ADMIN;
    const scopeCtx = {
      subsidiaryId: user.subsidiaryId,
      hasGlobalScope: isSuperAdmin,
    };
    const where: Prisma.LeadWhereInput = withSubsidiaryScope(
      { convertedAt: null },
      scopeCtx,
      filterSubsidiaryId,
    );

    if (isSuperAdmin) {
      if (filterSalesRepId) {
        where.salesRepId = filterSalesRepId;
      }
    } else {
      const privilegedRoles: UserRole[] = [UserRole.ADMIN, UserRole.SECRETARY];
      if (!privilegedRoles.includes(user.userRole)) {
        const employee = await this.prisma.employee.findUnique({
          where: { email: user.email },
          select: { id: true },
        });
        where.OR = [{ salesRepId: null }];
        if (employee) where.OR.push({ salesRepId: employee.id });
      }
    }

    if (paginationQuery.search) {
      where.AND = [
        {
          OR: [
            {
              leadName: {
                contains: paginationQuery.search,
                mode: 'insensitive',
              },
            },
            {
              email: { contains: paginationQuery.search, mode: 'insensitive' },
            },
            {
              phone: { contains: paginationQuery.search, mode: 'insensitive' },
            },
            {
              company: {
                contains: paginationQuery.search,
                mode: 'insensitive',
              },
            },
          ],
        },
      ];
    }

    return paginate<Lead>(
      this.prisma.lead,
      { where, orderBy: { leadName: 'asc' } },
      paginationQuery,
    );
  }

  async findOne(id: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) {
      throw new NotFoundException(`Lead with ID "${id}" not found.`);
    }
    return lead;
  }

  async update(id: string, updateLeadDto: UpdateLeadDto) {
    const lead = await this.findOne(id);

    const normalizedEmail = updateLeadDto.email?.trim() || null;
    if (normalizedEmail) {
      const existingLead = await this.prisma.lead.findUnique({
        where: { email: normalizedEmail },
      });
      if (existingLead && existingLead.id !== id) {
        throw new ConflictException(
          `A lead with email "${updateLeadDto.email}" already exists.`,
        );
      }
    }

    return this.prisma.lead.update({
      where: { id },
      data: {
        ...updateLeadDto,
        ...(updateLeadDto.email !== undefined
          ? { email: normalizedEmail }
          : {}),
        ...(updateLeadDto.phone !== undefined
          ? { phone: updateLeadDto.phone?.trim() || null }
          : {}),
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id); // juste vérifier que ça existe
    await this.prisma.lead.delete({ where: { id } });
    return { message: `Lead with ID "${id}" deleted successfully.` };
  }

  /**
   * Convertit une piste qualifiée en Contact, Compte et Opportunité.
   */
  // ====================== CONVERT ======================
  async convert(id: string, user: User) {
    // Récupère l'utilisateur et la lead
    const [fullUser, lead] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: user.id } }),
      this.prisma.lead.findUnique({ where: { id } }),
    ]);

    if (!fullUser)
      throw new NotFoundException(`User with ID "${user.id}" not found.`);
    if (!lead) throw new NotFoundException(`Lead with ID "${id}" not found.`);
    if (lead.subsidiaryId !== fullUser.subsidiaryId) {
      throw new ForbiddenException(
        'Cette piste appartient à une autre filiale.',
      );
    }
    if (fullUser.userRole === UserRole.COMMERCIAL && lead.salesRepId) {
      const employee = await this.prisma.employee.findUnique({
        where: { email: fullUser.email },
        select: { id: true },
      });
      if (employee?.id !== lead.salesRepId) {
        throw new ForbiddenException(
          'Cette piste est attribuée à un autre commercial.',
        );
      }
    }
    if (lead.convertedAt) {
      throw new BadRequestException('Cette piste a déjà été convertie.');
    }
    if (lead.status !== LeadStatus.QUALIFIED)
      throw new BadRequestException('Only qualified leads can be converted.');
    if (!lead.email || !lead.phone) {
      throw new BadRequestException(
        'Ajoutez un courriel et un téléphone à cette piste avant de la convertir en contact.',
      );
    }

    const accountName = lead.company.trim() || lead.leadName;

    const subsidiaryId = fullUser.subsidiaryId;
    const contactDto: CreateContactDto = {
      contactName: lead.leadName,
      company: lead.company,
      email: lead.email,
      phone: lead.phone,
      address: 'Unknown',
    };

    const result = await this.prisma.$transaction(async (tx) => {
      const account = await tx.account.upsert({
        where: { accountName_subsidiaryId: { accountName, subsidiaryId } },
        update: {},
        create: {
          id: generateId(ID_PREFIXES.ACCOUNT),
          accountName,
          industry: lead.sector?.trim() || 'Non renseigné',
          phone: contactDto.phone,
          address: 'Unknown',
          subsidiaryId,
          salesRepId: fullUser.id,
        },
      });
      const contact = await this.contactsService.create(
        { ...contactDto, accountId: account.id },
        fullUser,
        tx,
      );

      // 3. Créer l'opportunité
      const opportunity = await tx.opportunity.create({
        data: {
          id: generateId(ID_PREFIXES.OPPORTUNITY),
          opportunityName: `Opportunity from ${lead.leadName}`,
          opportunityValue: 0,
          closeDate: new Date(new Date().setDate(new Date().getDate() + 30)),
          stage: OpportunityStage.QUALIFICATION,
          sourceOpportunity: OpportunitySource.MANUAL,
          contactId: contact.id,
          accountId: account.id,
          userId: fullUser.id,
          subsidiaryId: fullUser.subsidiaryId,
        },
      });

      // 4. Rattacher proformas/devis existants puis conserver la piste en archivage converti
      await tx.proforma.updateMany({
        where: { leadId: lead.id },
        data: {
          contactId: contact.id,
          ...(opportunity?.id ? { opportunityId: opportunity.id } : {}),
        },
      });
      await tx.quoteRequest.updateMany({
        where: { leadId: lead.id },
        data: { contactId: contact.id },
      });
      await tx.lead.update({
        where: { id: lead.id },
        data: {
          convertedContactId: contact.id,
          convertedOpportunityId: opportunity.id,
          convertedAt: new Date(),
        },
      });

      return {
        message: 'Lead converted successfully.',
        contact,
        account,
        opportunity,
      };
    });
    this.contactsService.sendWelcomeEmail(
      contactDto,
      result.contact.tempPassword,
    );
    return result;
  }

  async findQuoteRequests(
    user: User,
    paginationQuery: PaginationQueryDto,
    status?: string,
  ) {
    const scopeCtx = {
      subsidiaryId: user.subsidiaryId,
      hasGlobalScope: user.userRole === UserRole.SUPER_ADMIN,
    };
    const where: Prisma.QuoteRequestWhereInput = withSubsidiaryScope(
      { ...(status ? { status } : {}) },
      scopeCtx,
    );
    return paginate(
      this.prisma.quoteRequest,
      {
        where,
        include: {
          lead: {
            select: {
              id: true,
              leadName: true,
              company: true,
              email: true,
              phone: true,
              status: true,
              convertedContactId: true,
            },
          },
          contact: {
            select: {
              id: true,
              contactName: true,
              company: true,
              email: true,
              phone: true,
            },
          },
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
      paginationQuery,
    );
  }

  async updateQuoteRequestStatus(id: string, status: string, user: User) {
    const scopeCtx = {
      subsidiaryId: user.subsidiaryId,
      hasGlobalScope: user.userRole === UserRole.SUPER_ADMIN,
    };
    const existing = await this.prisma.quoteRequest.findFirst({
      where: withSubsidiaryScope({ id }, scopeCtx),
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Demande de devis introuvable.');
    }
    return this.prisma.quoteRequest.update({
      where: { id },
      data: { status },
    });
  }
}
