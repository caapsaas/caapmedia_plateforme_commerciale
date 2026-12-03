import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  UnauthorizedException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomInt } from 'crypto';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { EmailService } from 'src/common/utils/email/email.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import {
  Prisma,
  User,
  UserRole,
  ContactStatus,
  Contact,
  NotificationType,
  ProformaStatus,
  CreditNoteStatus,
  TransactionType,
  DiscountType,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import * as bcrypt from 'bcrypt';
import { computeDiscountAmount } from '../../ecommerce/discount.util';
import { JwtService } from '@nestjs/jwt';
import { ContactLoginDto } from './dto/contact-login.dto';
import { RegisterContactDto } from './dto/register-contact.dto';
import {
  ChangeContactPasswordDto,
  ForgotContactPasswordDto,
  ResetContactPasswordDto,
  UpdateContactProfileDto,
  VerifyContactOtpDto,
} from './dto/portal-auth.dto';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';
import { paginate, PaginatedResult } from 'src/common/pagination/pagination';
import {
  resolveScopeContext,
  ScopableUser,
  withSubsidiaryScope,
} from 'src/common/utils/subsidiary-scope';
import { NotificationsService } from 'src/notifications/notifications.service';
import { ProformaPdfService } from '../proformas/proforma-pdf.service';
import { InvoicePdfService } from 'src/ecommerce/invoices/invoice-pdf.service';
import { CreditNotePdfService } from 'src/ecommerce/credit-notes/credit-note-pdf.service';

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly proformaPdf?: ProformaPdfService,
    @Optional() private readonly invoicePdf?: InvoicePdfService,
    @Optional() private readonly creditNotePdf?: CreditNotePdfService,
  ) {}

  private withoutPassword<
    T extends {
      passwordHash: string | null;
      passwordResetToken?: string | null;
      passwordResetExpires?: Date | null;
    },
  >(
    contact: T,
  ): Omit<T, 'passwordHash' | 'passwordResetToken' | 'passwordResetExpires'> {
    const {
      passwordHash: _passwordHash,
      passwordResetToken: _resetToken,
      passwordResetExpires: _resetExpires,
      ...safeContact
    } = contact;
    void _passwordHash;
    void _resetToken;
    void _resetExpires;
    return safeContact;
  }

  async create(
    createContactDto: CreateContactDto,
    user: User,
    transaction?: Prisma.TransactionClient,
  ) {
    const db = transaction ?? this.prisma;
    if (createContactDto.accountId) {
      await this.assertAccountInSubsidiary(
        db,
        createContactDto.accountId,
        user.subsidiaryId,
      );
    }

    // Le client est une entité globale (Chantier 6) : l'email est unique dans
    // toute l'entreprise, pas seulement dans la filiale courante. Si le client
    // existe déjà (potentiellement dans une autre filiale), on ne le recrée pas
    // en doublon — on renvoie ses infos pour proposer un rattachement direct.
    const existingContact = await db.contact.findUnique({
      where: { email: createContactDto.email },
      select: {
        id: true,
        contactName: true,
        company: true,
        email: true,
        phone: true,
        subsidiaryId: true,
        subsidiary: { select: { subsidiaryName: true } },
      },
    });

    if (existingContact) {
      throw new ConflictException({
        message: `Un client avec l'email "${createContactDto.email}" existe déjà.`,
        existingContact,
      });
    }

    // Générer un mot de passe temporaire pour le portail client
    const tempPassword =
      Math.random().toString(36).slice(-8) +
      Math.random().toString(36).slice(-8);
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const newContact = await db.contact.create({
      data: {
        id: generateId(ID_PREFIXES.CONTACT),
        ...createContactDto,
        // Si accountId est une chaîne vide, on le remplace par undefined
        // pour que Prisma ne tente pas de créer une relation invalide.
        accountId: createContactDto.accountId || null,
        subsidiaryId: user.subsidiaryId,
        salesRepId: user.id,
        since: createContactDto.since
          ? new Date(createContactDto.since)
          : new Date(),
        passwordHash,
        isVerified: true, // Le contact est vérifié automatiquement lors de la création
      },
    });

    if (!transaction) {
      this.sendWelcomeEmail(createContactDto, tempPassword);
    }

    return {
      ...this.withoutPassword(newContact),
      tempPassword, // Retourner le mot de passe temporaire pour le développement
      message:
        'Contact créé avec succès. Un email avec les identifiants de connexion a été envoyé.',
    };
  }

  sendWelcomeEmail(contact: CreateContactDto, tempPassword: string) {
    void this.emailService.sendWelcomeEmail(
      contact.email,
      tempPassword,
      contact.contactName,
    );
  }

  private async assertAccountInSubsidiary(
    db: Prisma.TransactionClient,
    id: string,
    subsidiaryId: string,
  ) {
    const account = await db.account.findUnique({
      where: { id, subsidiaryId },
      select: { id: true },
    });
    if (!account) {
      throw new ForbiddenException(
        'Le compte doit appartenir à la filiale du contact.',
      );
    }
  }

  async findAll(
    user: User,
    paginationQuery: PaginationQueryDto,
    filterSubsidiaryId?: string,
    filterSalesRepId?: string,
  ): Promise<PaginatedResult<Omit<Contact, 'passwordHash'>>> {
    const isSuperAdmin = user.userRole === UserRole.SUPER_ADMIN;
    const scopeCtx = {
      subsidiaryId: user.subsidiaryId,
      hasGlobalScope: isSuperAdmin,
    };
    const where: Prisma.ContactWhereInput = withSubsidiaryScope(
      {},
      scopeCtx,
      filterSubsidiaryId,
    );

    if (isSuperAdmin) {
      if (filterSalesRepId) {
        where.salesRepId = filterSalesRepId;
      }
    } else if (user.userRole === UserRole.COMMERCIAL) {
      where.salesRepId = user.id;
    }

    if (paginationQuery.search) {
      where.AND = [
        {
          OR: [
            {
              contactName: {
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

    return paginate<Omit<Contact, 'passwordHash'>>(
      this.prisma.contact,
      {
        where,
        omit: { passwordHash: true },
        include: {
          salesRep: { select: { userName: true } },
          account: { select: { accountName: true } },
          _count: { select: { opportunities: true, orders: true } },
        },
        orderBy: { contactName: 'asc' },
      },
      paginationQuery,
    );
  }

  /**
   * Recherche globale de clients par email/téléphone (Chantier 6), sans filtre
   * de filiale — permet à un commercial de retrouver un client déjà créé dans
   * une autre filiale pour le rattacher à une nouvelle commande.
   */
  async searchGlobal(query: string, paginationQuery: PaginationQueryDto = {}) {
    if (!query || query.trim().length < 2) {
      return [];
    }

    const { data } = await paginate(
      this.prisma.contact,
      {
        where: {
          OR: [
            { email: { contains: query, mode: 'insensitive' } },
            { phone: { contains: query, mode: 'insensitive' } },
            { contactName: { contains: query, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          contactName: true,
          company: true,
          email: true,
          phone: true,
          subsidiaryId: true,
          subsidiary: { select: { subsidiaryName: true } },
        },
      },
      { page: 1, limit: 10, ...paginationQuery },
    );
    return data;
  }

  async findOne(id: string, user: User) {
    const contact = await this.prisma.contact.findUnique({
      where: { id },
      omit: { passwordHash: true },
      include: {
        salesRep: { select: { userName: true, email: true } },
        account: true,
        opportunities: { orderBy: { closeDate: 'desc' } },
        orders: { orderBy: { orderDate: 'desc' } },
        crmTasks: { orderBy: { dueDate: 'asc' } },
      },
    });

    if (!contact) {
      throw new NotFoundException(`Contact with ID "${id}" not found.`);
    }

    // Vérifier que l'utilisateur a le droit de voir ce contact
    if (
      contact.subsidiaryId !== user.subsidiaryId ||
      (user.userRole === UserRole.COMMERCIAL && contact.salesRepId !== user.id) // Seul le commercial est restreint
    ) {
      throw new ForbiddenException('You are not allowed to view this contact.');
    }

    return contact;
  }

  async update(id: string, updateContactDto: UpdateContactDto, user: User) {
    // 1. Vérifier l'existence et les droits d'accès au contact.
    const contact = await this.findOne(id, user);

    // 2. Séparer les clés relationnelles et les champs non modifiables des autres données.
    const {
      accountId,
      salesRepId,
      id: dtoId, // Renommer pour éviter le conflit avec le paramètre 'id'
      _count,
      account,
      salesRep,
      subsidiaryId,
      ...otherData
    } = updateContactDto as any;

    // 3. Vérifier l'unicité de l'email si celui-ci est modifié (email globalement
    // unique, Chantier 6 — pas seulement au sein de la filiale).
    if (otherData.email) {
      const existing = await this.prisma.contact.findFirst({
        where: {
          email: otherData.email,
          id: { not: id },
        },
      });
      if (existing)
        throw new ConflictException(
          'This email is already in use by another contact.',
        );
    }

    // 4. Construire l'objet de données pour la mise à jour Prisma.
    const data: Prisma.ContactUpdateInput = { ...otherData };
    // Correction: S'assurer que le champ 'since' est un objet Date si fourni.
    if (data.since && typeof data.since === 'string') {
      data.since = new Date(data.since);
    }

    if (accountId !== undefined && (accountId || null) !== contact.accountId) {
      if (accountId) {
        await this.assertAccountInSubsidiary(
          this.prisma,
          accountId as string,
          user.subsidiaryId,
        );
      }
      const opportunity = await this.prisma.opportunity.findFirst({
        where: { contactId: id },
        select: { id: true },
      });
      if (opportunity) {
        throw new ConflictException(
          'Ce contact est déjà lié à une opportunité. Son compte ne peut pas être modifié.',
        );
      }
      data.account = accountId
        ? { connect: { id: accountId } }
        : { disconnect: true };
    }
    if (salesRepId !== undefined) {
      data.salesRep = salesRepId
        ? { connect: { id: salesRepId } }
        : { disconnect: true };
    }

    // 5. Effectuer la mise à jour.
    return this.prisma.contact.update({
      where: { id },
      data,
      omit: { passwordHash: true },
    });
  }

  async remove(id: string, user: User) {
    await this.findOne(id, user); // Vérifie l'existence et les droits
    return this.prisma.contact.delete({
      where: { id },
      omit: { passwordHash: true },
    });
  }

  // --- Client (Contact) Authentication & Portal ---

  private buildContactAuthResponse<
    T extends {
      id: string;
      email: string | null;
      passwordHash: string | null;
      passwordResetToken?: string | null;
    },
  >(contact: T) {
    const payload = {
      sub: contact.id,
      email: contact.email,
      type: 'contact', // Pour différencier d'un JWT d'employé
    };
    return {
      access_token: this.jwtService.sign(payload),
      contact: this.withoutPassword(contact),
    };
  }

  async register(registerContactDto: RegisterContactDto) {
    const { email, password, ...rest } = registerContactDto;

    const existingContact = await this.prisma.contact.findFirst({
      where: {
        email: email,
      },
    });

    if (existingContact) {
      throw new ConflictException(
        `Un compte avec l'adresse "${email}" existe déjà.`,
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const newContact = await this.prisma.contact.create({
      data: {
        id: generateId(ID_PREFIXES.CONTACT),
        ...rest,
        email,
        since: registerContactDto.since
          ? new Date(registerContactDto.since)
          : new Date(),
        status: ContactStatus.ACTIVE,
        passwordHash,
      },
    });

    return this.buildContactAuthResponse(newContact);
  }

  async loginContact(contactLoginDto: ContactLoginDto) {
    const { email, password } = contactLoginDto;

    const contact = await this.prisma.contact.findUnique({
      where: { email },
    });

    if (!contact || !contact.passwordHash) {
      throw new UnauthorizedException(
        'Identifiants incorrects ou accès portail non activé.',
      );
    }

    // Vérification du statut du compte
    if (contact.status !== ContactStatus.ACTIVE) {
      throw new UnauthorizedException(
        'Votre compte est désactivé. Contactez le support.',
      );
    }

    const isPasswordMatching = await bcrypt.compare(
      password,
      contact.passwordHash,
    );

    if (!isPasswordMatching) {
      throw new UnauthorizedException('Identifiants incorrects.');
    }

    return this.buildContactAuthResponse(contact);
  }

  async logoutContact() {
    // For stateless JWT, logout is a client-side operation (deleting the token).
    // This server endpoint is useful for consistency and potential future logging.
    return {
      message: 'Contact successfully logged out.',
    };
  }

  async getContactProfile(contact: any) {
    // Le guard et le décorateur fournissent l'objet contact.
    // On s'assure de ne pas renvoyer les champs sensibles.
    return this.withoutPassword(contact);
  }

  async updateOwnProfile(contactId: string, dto: UpdateContactProfileDto) {
    const email = dto.email?.trim();
    if (email) {
      const collision = await this.prisma.contact.findFirst({
        where: { email, id: { not: contactId } },
        select: { id: true },
      });
      if (collision) {
        throw new ConflictException(
          `Un compte utilise déjà l’adresse "${email}".`,
        );
      }
    }

    const updated = await this.prisma.contact.update({
      where: { id: contactId },
      data: {
        ...(dto.contactName !== undefined
          ? { contactName: dto.contactName.trim() }
          : {}),
        ...(dto.company !== undefined ? { company: dto.company.trim() } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.niu !== undefined ? { niu: dto.niu.trim() || null } : {}),
        ...(dto.rccm !== undefined ? { rccm: dto.rccm.trim() || null } : {}),
      },
    });
    return this.withoutPassword(updated);
  }

  async changeOwnPassword(contactId: string, dto: ChangeContactPasswordDto) {
    const contact = await this.prisma.contact.findUnique({
      where: { id: contactId },
      select: { id: true, passwordHash: true, status: true },
    });
    if (!contact || !contact.passwordHash) {
      throw new UnauthorizedException('Accès portail non activé.');
    }
    const matches = await bcrypt.compare(
      dto.currentPassword,
      contact.passwordHash,
    );
    if (!matches) {
      throw new UnauthorizedException('Le mot de passe actuel est incorrect.');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.contact.update({
      where: { id: contactId },
      data: { passwordHash },
    });
    return { message: 'Mot de passe mis à jour avec succès.' };
  }

  async forgotPassword(dto: ForgotContactPasswordDto) {
    const email = dto.email.trim();
    const genericResponse = {
      message:
        'Si un compte client actif correspond à cet e-mail, un code OTP à 6 chiffres vous a été envoyé.',
    };
    const contact = await this.prisma.contact.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        status: ContactStatus.ACTIVE,
      },
      select: { id: true, email: true, contactName: true },
    });
    if (!contact?.email) {
      return genericResponse;
    }

    const otpCode = String(randomInt(100000, 1000000));
    const tokenHash = createHash('sha256').update(otpCode).digest('hex');
    const expires = new Date(Date.now() + 15 * 60 * 1000);

    await this.prisma.contact.update({
      where: { id: contact.id },
      data: {
        passwordResetToken: tokenHash,
        passwordResetExpires: expires,
      },
    });

    if (typeof this.emailService.sendPasswordResetOtpEmail === 'function') {
      this.emailService.sendPasswordResetOtpEmail(
        contact.email,
        otpCode,
        contact.contactName,
        15,
      );
    } else {
      this.emailService.sendPasswordResetEmail(
        contact.email,
        otpCode,
        contact.contactName,
      );
    }
    return genericResponse;
  }

  async verifyPasswordResetOtp(dto: VerifyContactOtpDto) {
    const email = dto.email.trim();
    const tokenHash = createHash('sha256')
      .update(dto.code.trim())
      .digest('hex');
    const contact = await this.prisma.contact.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        passwordResetToken: tokenHash,
        passwordResetExpires: { gt: new Date() },
        status: ContactStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!contact) {
      throw new BadRequestException('Le code OTP est invalide ou expiré.');
    }
    return { valid: true, message: 'Code OTP vérifié.' };
  }

  async resetPasswordWithToken(dto: ResetContactPasswordDto) {
    const rawCode = (dto.code ?? dto.token ?? '').trim();
    if (!rawCode) {
      throw new BadRequestException('Le code OTP est requis.');
    }

    const isNumericOtp = /^\d{6}$/.test(rawCode);
    const trimmedEmail = dto.email?.trim();
    if (isNumericOtp && !trimmedEmail) {
      throw new BadRequestException(
        "L'adresse e-mail est requise pour valider le code OTP.",
      );
    }

    const tokenHash = createHash('sha256').update(rawCode).digest('hex');
    const contact = await this.prisma.contact.findFirst({
      where: {
        ...(trimmedEmail
          ? { email: { equals: trimmedEmail, mode: 'insensitive' } }
          : {}),
        passwordResetToken: tokenHash,
        passwordResetExpires: { gt: new Date() },
        status: ContactStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!contact) {
      throw new BadRequestException('Le code OTP est invalide ou expiré.');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.contact.update({
      where: { id: contact.id },
      data: {
        passwordHash,
        passwordResetToken: null,
        passwordResetExpires: null,
        isVerified: true,
      },
    });
    return { message: 'Votre mot de passe a été réinitialisé avec succès.' };
  }

  async getContactOrders(
    contactId: string,
    paginationQuery: PaginationQueryDto = {},
  ) {
    const result = await paginate(
      this.prisma.order,
      {
        where: { customerId: contactId },
        orderBy: { orderDate: 'desc' },
        select: {
          id: true,
          orderDate: true,
          customerName: true,
          subtotal: true,
          taxAmount: true,
          totalAmount: true,
          applyTax: true,
          applyAir: true,
          airAmount: true,
          applyVatWithholding: true,
          vatWithheldAmount: true,
          amountPaid: true,
          paymentDueDate: true,
          status: true,
          productionStatus: true,
          paymentStatus: true,
          paymentMethod: true,
          globalDiscount: true,
          globalDiscountType: true,
          batStatus: true,
          batFileName: true,
          batFileUrl: true,
          batSentAt: true,
          batRespondedAt: true,
          batRejectionReason: true,
          promisedDeliveryDate: true,
          deliveries: true,
          subsidiary: {
            select: {
              id: true,
              subsidiaryName: true,
              code: true,
              address: true,
              phone: true,
              email: true,
              niu: true,
              rccm: true,
              taxCenter: true,
              taxRegime: true,
              shareCapital: true,
              bankName: true,
              accountNumber: true,
            },
          },
          orderItems: {
            select: {
              id: true,
              productId: true,
              quantity: true,
              unitPrice: true,
              discount: true,
              assemblyPrice: true,
              total: true,
              designFileName: true,
              designFileUrl: true,
              specValues: true,
              specSnapshot: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  productImages: true,
                },
              },
            },
          },
          productionHistory: {
            orderBy: { changeDate: 'asc' },
            select: {
              id: true,
              status: true,
              changeDate: true,
            },
          },
          customerInvoice: {
            select: {
              id: true,
              invoiceNumber: true,
              issuedAt: true,
              status: true,
              totalTtc: true,
              netToPay: true,
            },
          },
          customerCreditNotes: {
            where: { status: CreditNoteStatus.ISSUED },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              creditNoteNumber: true,
              type: true,
              reason: true,
              settlementMode: true,
              totalCredit: true,
              createdAt: true,
            },
          },
        },
      },
      paginationQuery,
    );

    const orders = result.data as Array<
      { id: string } & Record<string, unknown>
    >;
    const orderIds = orders.map((o) => o.id);
    const payments =
      orderIds.length > 0 && this.prisma.financialTransaction?.findMany
        ? await this.prisma.financialTransaction.findMany({
            where: {
              relatedDocumentId: { in: orderIds },
              financialTransactionType: TransactionType.RECETTE,
            },
            orderBy: { transactionDate: 'desc' },
            select: {
              id: true,
              relatedDocumentId: true,
              amount: true,
              transactionDate: true,
              description: true,
              status: true,
            },
          })
        : [];

    const byOrder = new Map<string, typeof payments>();
    for (const p of payments) {
      if (!p.relatedDocumentId) continue;
      const list = byOrder.get(p.relatedDocumentId) ?? [];
      list.push(p);
      byOrder.set(p.relatedDocumentId, list);
    }

    return {
      ...result,
      data: orders.map((o) => ({
        ...o,
        payments: byOrder.get(o.id) ?? [],
      })),
    };
  }

  async getContactProformas(
    contactId: string,
    paginationQuery: PaginationQueryDto = {},
  ) {
    const result = await paginate(
      this.prisma.proforma,
      {
        where: {
          contactId,
          status: { not: ProformaStatus.DRAFT },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          proformaNumber: true,
          versionNumber: true,
          rootProformaId: true,
          isLatest: true,
          clientName: true,
          clientCompany: true,
          clientEmail: true,
          clientPhone: true,
          applyTax: true,
          applyAir: true,
          airAmount: true,
          applyVatWithholding: true,
          vatWithheldAmount: true,
          globalDiscount: true,
          globalDiscountType: true,
          subtotal: true,
          taxRate: true,
          taxAmount: true,
          totalAmount: true,
          status: true,
          validityDate: true,
          notes: true,
          rejectedAt: true,
          rejectionReason: true,
          createdAt: true,
          sentAt: true,
          viewedAt: true,
          acceptedAt: true,
          orderId: true,
          items: {
            select: {
              id: true,
              productId: true,
              quantity: true,
              unitPrice: true,
              discount: true,
              discountType: true,
              assemblyPrice: true,
              description: true,
              product: { select: { id: true, name: true, category: true } },
            },
          },
        },
      },
      paginationQuery,
    );

    const proformas = result.data as Array<
      Record<string, unknown> & {
        items?: Array<{
          quantity: number;
          unitPrice: unknown;
          discount?: unknown;
          discountType?: DiscountType;
          assemblyPrice?: unknown;
        }>;
      }
    >;

    return {
      ...result,
      data: proformas.map((proforma) => ({
        ...proforma,
        items: (proforma.items ?? []).map((item) => {
          const gross = new Decimal(Number(item.unitPrice) * item.quantity);
          const discountAmount = computeDiscountAmount(
            gross,
            Number(item.discount ?? 0),
            item.discountType ?? DiscountType.AMOUNT,
          );
          const assembly = new Decimal(Number(item.assemblyPrice ?? 0));
          const total = Decimal.max(0, gross.sub(discountAmount).add(assembly))
            .toDecimalPlaces(2)
            .toNumber();
          return { ...item, total };
        }),
      })),
    };
  }

  async getContactProformaPdf(proformaId: string, contactId: string) {
    if (!this.proformaPdf) {
      throw new ServiceUnavailableException(
        'Service PDF proforma indisponible.',
      );
    }
    const proforma = await this.prisma.proforma.findFirst({
      where: {
        id: proformaId,
        contactId,
        status: { not: ProformaStatus.DRAFT },
      },
      include: { items: { include: { product: true } }, subsidiary: true },
    });
    if (!proforma) {
      throw new NotFoundException('Proforma introuvable.');
    }
    if (proforma.status === ProformaStatus.SENT) {
      await this.prisma.proforma.update({
        where: { id: proforma.id },
        data: { status: ProformaStatus.VIEWED, viewedAt: new Date() },
      });
    }
    const buffer = await this.proformaPdf.render(proforma);
    return { proformaNumber: proforma.proformaNumber, buffer };
  }

  async acceptContactProforma(proformaId: string, contactId: string) {
    const proforma = await this.prisma.proforma.findFirst({
      where: { id: proformaId, contactId },
    });
    if (!proforma) {
      throw new NotFoundException('Proforma introuvable.');
    }
    if (
      proforma.status !== ProformaStatus.SENT &&
      proforma.status !== ProformaStatus.VIEWED
    ) {
      throw new BadRequestException(
        'Seules les proformas envoyées ou consultées peuvent être acceptées.',
      );
    }
    if (proforma.validityDate <= new Date()) {
      throw new BadRequestException('Cette proforma est expirée.');
    }
    const updated = await this.prisma.proforma.update({
      where: { id: proforma.id },
      data: { status: ProformaStatus.ACCEPTED, acceptedAt: new Date() },
    });
    if (this.notifications) {
      await this.notifications
        .notifyUsersByRole(
          proforma.subsidiaryId,
          UserRole.COMMERCIAL,
          {
            title: 'Proforma acceptée par le client',
            message: `La proforma ${proforma.proformaNumber} (${proforma.clientName}) a été acceptée en ligne.`,
            type: NotificationType.SYSTEM_ALERT,
            data: {
              event: 'proforma.accepted',
              proformaId: proforma.id,
              subsidiaryId: proforma.subsidiaryId,
            },
          },
          proforma.createdBy,
        )
        .catch(() => {});
    }
    return updated;
  }

  async rejectContactProforma(
    proformaId: string,
    contactId: string,
    reason?: string,
  ) {
    const proforma = await this.prisma.proforma.findFirst({
      where: { id: proformaId, contactId },
    });
    if (!proforma) {
      throw new NotFoundException('Proforma introuvable.');
    }
    if (
      proforma.status !== ProformaStatus.SENT &&
      proforma.status !== ProformaStatus.VIEWED
    ) {
      throw new BadRequestException(
        'Seules les proformas envoyées ou consultées peuvent être refusées.',
      );
    }
    const updated = await this.prisma.proforma.update({
      where: { id: proforma.id },
      data: {
        status: ProformaStatus.REJECTED,
        rejectedAt: new Date(),
        ...(reason?.trim() ? { rejectionReason: reason.trim() } : {}),
      },
    });
    if (this.notifications) {
      await this.notifications
        .notifyUsersByRole(
          proforma.subsidiaryId,
          UserRole.COMMERCIAL,
          {
            title: 'Proforma refusée par le client',
            message: `La proforma ${proforma.proformaNumber} (${proforma.clientName}) a été refusée${reason?.trim() ? ` : ${reason.trim()}` : '.'}`,
            type: NotificationType.SYSTEM_ALERT,
            data: {
              event: 'proforma.rejected',
              proformaId: proforma.id,
              subsidiaryId: proforma.subsidiaryId,
            },
          },
          proforma.createdBy,
        )
        .catch(() => {});
    }
    return updated;
  }

  async getContactInvoicePdf(invoiceId: string, contactId: string) {
    if (!this.invoicePdf) {
      throw new ServiceUnavailableException(
        'Service PDF facture indisponible.',
      );
    }
    const invoice = await this.prisma.customerInvoice.findFirst({
      where: { id: invoiceId, customerId: contactId },
      include: {
        items: true,
        order: { select: { amountPaid: true, paymentStatus: true } },
      },
    });
    if (!invoice) {
      throw new NotFoundException('Facture introuvable.');
    }
    const buffer = await this.invoicePdf.render(invoice);
    return { invoiceNumber: invoice.invoiceNumber, buffer };
  }

  async getContactCreditNotePdf(creditNoteId: string, contactId: string) {
    if (!this.creditNotePdf) {
      throw new ServiceUnavailableException('Service PDF avoir indisponible.');
    }
    const note = await this.prisma.customerCreditNote.findFirst({
      where: {
        id: creditNoteId,
        customerId: contactId,
        status: CreditNoteStatus.ISSUED,
      },
      include: {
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
      },
    });
    if (!note) {
      throw new NotFoundException('Facture d’avoir introuvable.');
    }
    const buffer = await this.creditNotePdf.render(note);
    return { creditNoteNumber: note.creditNoteNumber, buffer };
  }

  getContactNotifications(
    contactId: string,
    unreadOnly: boolean,
    paginationQuery: PaginationQueryDto = {},
  ) {
    if (!this.notifications) {
      return {
        data: [],
        meta: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      };
    }
    return this.notifications.getClientNotifications(
      contactId,
      unreadOnly,
      paginationQuery,
    );
  }

  getContactUnreadNotificationsCount(contactId: string) {
    if (!this.notifications) return Promise.resolve({ count: 0 });
    return this.notifications.getClientUnreadCount(contactId);
  }

  markContactNotificationAsRead(id: string, contactId: string) {
    if (!this.notifications) {
      throw new ServiceUnavailableException(
        'Service notifications indisponible.',
      );
    }
    return this.notifications.markClientAsRead(id, contactId);
  }

  markAllContactNotificationsAsRead(contactId: string) {
    if (!this.notifications) return Promise.resolve({ count: 0 });
    return this.notifications.markClientAllAsRead(contactId);
  }

  async resetContactPassword(contactId: string, user: User) {
    // Vérifier que le contact existe et que l'utilisateur a les droits
    const contact = await this.findOne(contactId, user);
    if (!contact.email) {
      throw new BadRequestException(
        'Renseignez un email avant d’activer ou réinitialiser l’accès au portail.',
      );
    }

    // Générer un nouveau mot de passe temporaire
    const tempPassword =
      Math.random().toString(36).slice(-8) +
      Math.random().toString(36).slice(-8);
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    // Mettre à jour le contact avec le nouveau mot de passe
    const updatedContact = await this.prisma.contact.update({
      where: { id: contactId },
      data: {
        passwordHash,
        isVerified: true,
      },
    });

    // Envoyer un email avec le nouveau mot de passe
    this.emailService.sendPasswordResetEmail(
      contact.email,
      tempPassword,
      contact.contactName,
    );

    return {
      ...this.withoutPassword(updatedContact),
      tempPassword, // Retourner le mot de passe temporaire pour le développement
      message:
        'Mot de passe réinitialisé avec succès. Un email avec les nouveaux identifiants a été envoyé.',
    };
  }

  async enablePortalAccess(contactId: string, user: User) {
    // Vérifier que le contact existe et que l'utilisateur a les droits
    const contact = await this.findOne(contactId, user);
    if (!contact.email) {
      throw new BadRequestException(
        'Renseignez un email avant d’activer ou réinitialiser l’accès au portail.',
      );
    }

    const credentials = await this.prisma.contact.findUnique({
      where: { id: contactId },
      select: { passwordHash: true },
    });
    if (credentials?.passwordHash) {
      throw new ConflictException(
        'Ce contact a déjà un accès au portail activé.',
      );
    }

    // Générer un mot de passe temporaire
    const tempPassword =
      Math.random().toString(36).slice(-8) +
      Math.random().toString(36).slice(-8);
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    // Activer l'accès au portail
    const updatedContact = await this.prisma.contact.update({
      where: { id: contactId },
      data: {
        passwordHash,
        isVerified: true,
        status: ContactStatus.ACTIVE,
      },
    });

    // Envoyer un email avec les identifiants
    this.emailService.sendWelcomeEmail(
      contact.email,
      tempPassword,
      contact.contactName,
    );

    return {
      ...this.withoutPassword(updatedContact),
      tempPassword,
      message:
        'Accès au portail activé avec succès. Un email avec les identifiants de connexion a été envoyé.',
    };
  }

  /**
   * Récupère les informations publiques d'un contact (sans authentification).
   * @param id - L'ID du contact.
   * @returns Les informations de base du contact.
   */
  async findSummary(id: string, user: ScopableUser) {
    const ctx = resolveScopeContext(user);
    // Les comptes créés depuis la boutique peuvent ne pas avoir de filiale.
    const contact = await this.prisma.contact.findFirst({
      where: ctx.hasGlobalScope
        ? { id }
        : {
            id,
            OR: [{ subsidiaryId: ctx.subsidiaryId }, { subsidiaryId: null }],
          },
      select: {
        id: true,
        contactName: true,
        email: true,
        phone: true,
        address: true,
        company: true,
        status: true,
      },
    });

    if (!contact) {
      throw new NotFoundException(`Contact with ID "${id}" not found.`);
    }

    return contact;
  }
}
