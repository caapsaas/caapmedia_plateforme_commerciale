import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  NotificationType,
  OrderStatus,
  PaymentStatus,
  Prisma,
  ProductionStatus,
  SavResolutionType,
  SavTicketStatus,
  UserRole,
} from '@prisma/client';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { getActiveRole } from '../../common/auth/role/role-identity';
import { ID_PREFIXES } from '../../common/constants/id-prefixes.const';
import { deriveSubsidiaryCode } from '../../common/subsidiaries/subsidiaries/subsidiary-code';
import { generateId } from '../../common/utils/generate-id.util';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import {
  resolveScopeContext,
  withSubsidiaryScope,
} from '../../common/utils/subsidiary-scope';
import { NotificationsService } from '../../notifications/notifications.service';
import { AdvanceSavTicketDto, CreateSavTicketDto } from './dto/sav.dto';

// Le rejet passe par reject() : droits restreints et motif obligatoire.
const NEXT_STATUSES: Record<SavTicketStatus, SavTicketStatus[]> = {
  OPEN: [SavTicketStatus.IN_REPRINT, SavTicketStatus.CLOSED],
  IN_REPRINT: [SavTicketStatus.IN_REPRINT, SavTicketStatus.READY_FOR_DELIVERY],
  READY_FOR_DELIVERY: [SavTicketStatus.CLOSED],
  CLOSED: [],
  REJECTED: [],
};

const salesRepOrderScope = (user: JwtUser): Prisma.OrderWhereInput =>
  getActiveRole(user) === UserRole.COMMERCIAL ? { salesRepId: user.id } : {};

const ticketScope = (user: JwtUser): Prisma.AfterSalesTicketWhereInput =>
  getActiveRole(user) === UserRole.COMMERCIAL
    ? { order: salesRepOrderScope(user) }
    : {};

@Injectable()
export class SavService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: SystemAuditService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private readonly ticketInclude = {
    order: {
      select: {
        id: true,
        customerName: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        orderDate: true,
      },
    },
    orderItem: {
      select: {
        id: true,
        quantity: true,
        product: { select: { id: true, name: true } },
      },
    },
    subsidiary: { select: { id: true, subsidiaryName: true, code: true } },
    createdBy: { select: { id: true, userName: true, email: true } },
    handledBy: { select: { id: true, userName: true, email: true } },
  };

  findAll(user: JwtUser, subsidiaryId?: string, status?: SavTicketStatus) {
    const where: Prisma.AfterSalesTicketWhereInput = withSubsidiaryScope(
      { ...(status ? { status } : {}), ...ticketScope(user) },
      resolveScopeContext(user),
      subsidiaryId,
    );
    return this.prisma.afterSalesTicket.findMany({
      where,
      include: this.ticketInclude,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  async findOne(id: string, user: JwtUser) {
    const ticket = await this.prisma.afterSalesTicket.findFirst({
      where: withSubsidiaryScope(
        { id, ...ticketScope(user) },
        resolveScopeContext(user),
      ),
      include: this.ticketInclude,
    });
    if (!ticket) {
      throw new NotFoundException(`Ticket SAV "${id}" introuvable.`);
    }
    return ticket;
  }

  async create(dto: CreateSavTicketDto, user: JwtUser) {
    const order = await this.prisma.order.findFirst({
      where: withSubsidiaryScope(
        { id: dto.orderId, ...salesRepOrderScope(user) },
        resolveScopeContext(user),
      ),
      select: {
        id: true,
        subsidiaryId: true,
        status: true,
        productionStatus: true,
        paymentStatus: true,
        customerName: true,
        salesRepId: true,
        orderItems: { select: { id: true } },
      },
    });
    if (!order) {
      throw new NotFoundException(`Commande "${dto.orderId}" introuvable.`);
    }
    if (
      order.status !== OrderStatus.DELIVERED &&
      order.status !== OrderStatus.COMPLETED &&
      order.status !== OrderStatus.SAV
    ) {
      throw new ConflictException(
        'Un ticket SAV / réimpression ne peut être ouvert que sur une commande livrée ou clôturée.',
      );
    }

    if (
      dto.orderItemId &&
      !order.orderItems.some((item) => item.id === dto.orderItemId)
    ) {
      throw new BadRequestException(
        'Cet article n’appartient pas à la commande.',
      );
    }

    const ticket = await this.prisma.$transaction(async (tx) => {
      const sub = await tx.subsidiary.findUnique({
        where: { id: order.subsidiaryId },
        select: { code: true, subsidiaryName: true },
      });
      const subCode =
        sub?.code || deriveSubsidiaryCode(sub?.subsidiaryName ?? 'HQ', []);
      const year = new Date().getFullYear();
      const existingCount = await tx.afterSalesTicket.count({
        where: { subsidiaryId: order.subsidiaryId },
      });
      const ticketNumber = `SAV-${subCode}-${year}-${String(existingCount + 1).padStart(4, '0')}`;

      const resolutionType =
        dto.resolutionType ?? SavResolutionType.FREE_REPRINT;
      const isFreeReprint =
        dto.isFreeReprint ??
        resolutionType !== SavResolutionType.CREDIT_NOTE_RECOMMENDED;

      const created = await tx.afterSalesTicket.create({
        data: {
          id: generateId(ID_PREFIXES.SAVTICKET),
          ticketNumber,
          orderId: order.id,
          orderItemId: dto.orderItemId || null,
          subsidiaryId: order.subsidiaryId,
          issueType: dto.issueType ?? 'PRINT_DEFECT',
          resolutionType,
          status: SavTicketStatus.OPEN,
          reprintProductionStatus: isFreeReprint
            ? ProductionStatus.PREPRESS
            : null,
          isFreeReprint,
          estimatedCost:
            dto.estimatedCost !== undefined ? dto.estimatedCost : null,
          reason: dto.reason,
          notes: dto.notes ?? null,
          createdById: user.id,
        },
        include: this.ticketInclude,
      });

      await tx.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.SAV },
      });

      await tx.orderProductionHistory.create({
        data: {
          id: generateId(ID_PREFIXES.ORDERPRODUCTIONHISTORY),
          orderId: order.id,
          status: order.productionStatus,
          fromStatus: order.productionStatus,
          eventType: 'SAV_OPENED',
          reason: `${ticketNumber} : ${dto.reason}`,
          actorId: user.id,
          actorName: user.email,
          metadata: { ticketId: created.id, ticketNumber, resolutionType },
        },
      });

      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: order.subsidiaryId,
          action: 'SAV_TICKET_CREATED',
          entityType: 'AfterSalesTicket',
          entityId: created.id,
          summary: `Ouverture ticket SAV ${ticketNumber} sur ${order.id} : ${dto.reason}`,
        },
        tx,
      );

      return created;
    });

    if (this.notifications) {
      try {
        await Promise.all([
          this.notifications.notifyUsersByRole(
            order.subsidiaryId,
            UserRole.PRODUCTION_DIRECTOR,
            {
              title: `Nouveau dossier SAV — ${ticket.ticketNumber}`,
              message: `Réclamation sur ${order.id} (${order.customerName}) : ${dto.reason}`,
              type: NotificationType.SAV_TICKET_CREATED,
              orderId: order.id,
              data: { ticketId: ticket.id, orderId: order.id },
            },
          ),
          this.notifications.notifyUsersByRole(
            order.subsidiaryId,
            UserRole.COMMERCIAL,
            {
              title: `Nouveau dossier SAV — ${ticket.ticketNumber}`,
              message: `Réclamation sur ${order.id} (${order.customerName}) : ${dto.reason}`,
              type: NotificationType.SAV_TICKET_CREATED,
              orderId: order.id,
              data: { ticketId: ticket.id, orderId: order.id },
            },
            order.salesRepId ?? undefined,
          ),
        ]);
      } catch {
        // Non-blocking
      }
    }

    return ticket;
  }

  async advance(id: string, dto: AdvanceSavTicketDto, user: JwtUser) {
    const existing = await this.findOne(id, user);
    if (
      existing.status === SavTicketStatus.CLOSED ||
      existing.status === SavTicketStatus.REJECTED
    ) {
      throw new ConflictException('Ce ticket SAV est déjà clôturé ou rejeté.');
    }

    if (!NEXT_STATUSES[existing.status].includes(dto.status)) {
      throw new ConflictException(
        `Passage SAV interdit : ${existing.status} → ${dto.status}.`,
      );
    }

    const now = new Date();
    const isTerminal = dto.status === SavTicketStatus.CLOSED;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.afterSalesTicket.update({
        where: { id },
        data: {
          status: dto.status,
          reprintProductionStatus:
            dto.reprintProductionStatus !== undefined
              ? dto.reprintProductionStatus
              : dto.status === SavTicketStatus.READY_FOR_DELIVERY || isTerminal
                ? ProductionStatus.READY_FOR_DELIVERY
                : existing.reprintProductionStatus,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          handledById: user.id,
          resolvedAt:
            dto.status === SavTicketStatus.READY_FOR_DELIVERY || isTerminal
              ? (existing.resolvedAt ?? now)
              : existing.resolvedAt,
          closedAt: isTerminal ? now : null,
        },
        include: this.ticketInclude,
      });

      if (isTerminal) {
        await this.restoreOrderStatusIfNoOpenSav(tx, existing.orderId, id);
      }

      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: existing.subsidiaryId,
          action: `SAV_TICKET_${dto.status}`,
          entityType: 'AfterSalesTicket',
          entityId: id,
          summary: `Ticket SAV ${existing.ticketNumber} passé à ${dto.status}${dto.reprintProductionStatus ? ` (${dto.reprintProductionStatus})` : ''}`,
        },
        tx,
      );

      return updated;
    });
  }

  async reject(id: string, reason: string, user: JwtUser) {
    if (!reason?.trim()) {
      throw new BadRequestException('Motif obligatoire.');
    }
    const existing = await this.findOne(id, user);
    if (
      existing.status === SavTicketStatus.CLOSED ||
      existing.status === SavTicketStatus.REJECTED
    ) {
      throw new ConflictException('Ce ticket SAV est déjà clôturé ou rejeté.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.afterSalesTicket.update({
        where: { id },
        data: {
          status: SavTicketStatus.REJECTED,
          resolutionType: SavResolutionType.REJECTED,
          notes: [existing.notes, `Rejet : ${reason}`]
            .filter(Boolean)
            .join('\n'),
          handledById: user.id,
          closedAt: new Date(),
        },
        include: this.ticketInclude,
      });
      await this.restoreOrderStatusIfNoOpenSav(tx, existing.orderId, id);
      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: existing.subsidiaryId,
          action: 'SAV_TICKET_REJECTED',
          entityType: 'AfterSalesTicket',
          entityId: id,
          summary: `Ticket SAV ${existing.ticketNumber} rejeté : ${reason}`,
        },
        tx,
      );
      return updated;
    });
  }

  private async restoreOrderStatusIfNoOpenSav(
    tx: Prisma.TransactionClient,
    orderId: string,
    excludingTicketId: string,
  ) {
    const remainingOpen = await tx.afterSalesTicket.count({
      where: {
        orderId,
        id: { not: excludingTicketId },
        status: {
          in: [
            SavTicketStatus.OPEN,
            SavTicketStatus.IN_REPRINT,
            SavTicketStatus.READY_FOR_DELIVERY,
          ],
        },
      },
    });
    if (remainingOpen > 0) return;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { paymentStatus: true, status: true },
    });
    if (!order || order.status !== OrderStatus.SAV) return;

    await tx.order.update({
      where: { id: orderId },
      data: {
        status:
          order.paymentStatus === PaymentStatus.PAID
            ? OrderStatus.COMPLETED
            : OrderStatus.DELIVERED,
      },
    });
  }
}
