import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  BatStatus,
  MarginApprovalStatus,
  NotificationType,
  OrderStatus,
  Prisma,
  ProductionStatus,
  UserRole,
} from '@prisma/client';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { getActiveRole } from '../../common/auth/role/role-identity';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import {
  resolveScopeContext,
  withSubsidiaryScope,
} from '../../common/utils/subsidiary-scope';
import { NotificationDispatcherService } from '../../notifications/notification-dispatcher.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { BatResponseDto, MarginDecisionDto } from './dto/order-controls.dto';
import { BEFORE_PRODUCTION } from './order-workflow';

const controlSelect = {
  id: true,
  subsidiaryId: true,
  requiredDepositAmount: true,
  depositWaived: true,
  depositWaiverReason: true,
  marginStatus: true,
  marginApprovalReason: true,
  batStatus: true,
  batFileName: true,
  batFileUrl: true,
  batRejectionReason: true,
} satisfies Prisma.OrderSelect;

/** Dérogations tracées et cycle BAT qui débloquent une commande. */
@Injectable()
export class OrderControlsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: SystemAuditService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly dispatcher?: NotificationDispatcherService,
  ) {}

  waiveDeposit(id: string, reason: string, user: JwtUser) {
    return this.applyAsStaff(user, {
      id,
      where: { status: { in: BEFORE_PRODUCTION }, depositWaived: false },
      data: {
        depositWaived: true,
        depositWaivedById: user.id,
        depositWaivedAt: new Date(),
        depositWaiverReason: reason,
      },
      action: 'ORDER_DEPOSIT_WAIVED',
      summary: `Dérogation d'acompte sur la commande ${id} : ${reason}`,
    });
  }

  decideMargin(id: string, dto: MarginDecisionDto, user: JwtUser) {
    const marginStatus = dto.approved
      ? MarginApprovalStatus.APPROVED
      : MarginApprovalStatus.REJECTED;
    return this.applyAsStaff(user, {
      id,
      where: {
        status: { in: BEFORE_PRODUCTION },
        marginStatus: {
          in: [
            MarginApprovalStatus.PENDING_APPROVAL,
            MarginApprovalStatus.REJECTED,
          ],
        },
      },
      data: {
        marginStatus,
        marginApprovedById: user.id,
        marginApprovedAt: new Date(),
        marginApprovalReason: dto.reason,
      },
      action: `ORDER_MARGIN_${marginStatus}`,
      summary: `Marge ${dto.approved ? 'approuvée' : 'refusée'} sur la commande ${id} : ${dto.reason}`,
    });
  }

  submitBat(id: string, file: Express.Multer.File | undefined, user: JwtUser) {
    if (!file) throw new BadRequestException('Le fichier BAT est requis.');
    return (async () => {
      const updated = await this.applyAsStaff(user, {
        id,
        where: {
          status: { in: [...BEFORE_PRODUCTION, OrderStatus.IN_PRODUCTION] },
          productionStatus: ProductionStatus.PREPRESS,
        },
        data: {
          batStatus: BatStatus.TO_VALIDATE,
          batFileName: file.originalname,
          batFileUrl: `/public/order_item_img/${file.filename}`,
          batSentAt: new Date(),
          batRespondedAt: null,
          batRejectionReason: null,
          batValidatedByContactId: null,
          batValidatedByUserId: null,
        },
        action: 'ORDER_BAT_SUBMITTED',
        summary: `BAT envoyé pour validation sur la commande ${id}`,
      });
      await this.notifyBatEvent(id, BatStatus.TO_VALIDATE);
      return updated;
    })();
  }

  /** Le personnel répond au nom du client : la justification est obligatoire. */
  respondToBatAsStaff(id: string, dto: BatResponseDto, user: JwtUser) {
    if (!dto.reason) {
      throw new BadRequestException(
        'Indiquez comment le client a donné sa réponse.',
      );
    }
    return (async () => {
      const updated = await this.applyAsStaff(user, {
        id,
        ...this.buildBatResponse(dto, { batValidatedByUserId: user.id }),
        action: dto.approved ? 'ORDER_BAT_VALIDATED' : 'ORDER_BAT_REJECTED',
        summary: `BAT ${dto.approved ? 'validé' : 'refusé'} au nom du client sur la commande ${id} : ${dto.reason}`,
      });
      await this.notifyBatEvent(
        id,
        dto.approved ? BatStatus.VALIDATED : BatStatus.REJECTED,
        dto.reason,
      );
      return updated;
    })();
  }

  async respondToBatAsCustomer(
    id: string,
    dto: BatResponseDto,
    contact: { id: string },
  ) {
    if (!dto.approved && !dto.reason) {
      throw new BadRequestException('Le motif du refus est obligatoire.');
    }
    const { where, data } = this.buildBatResponse(dto, {
      batValidatedByContactId: contact.id,
    });
    const scope = { id, customerId: contact.id };
    const { count } = await this.prisma.order.updateMany({
      where: { ...where, ...scope },
      data,
    });
    if (!count) await this.throwNotApplicable(scope);
    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        batStatus: true,
        batFileName: true,
        batFileUrl: true,
        batRejectionReason: true,
      },
    });
    await this.notifyBatEvent(
      id,
      dto.approved ? BatStatus.VALIDATED : BatStatus.REJECTED,
      dto.reason,
    );
    return updated;
  }

  private buildBatResponse(
    dto: BatResponseDto,
    responder: Prisma.OrderUncheckedUpdateManyInput,
  ) {
    return {
      where: {
        status: { in: [...BEFORE_PRODUCTION, OrderStatus.IN_PRODUCTION] },
        batStatus: BatStatus.TO_VALIDATE,
        batFileUrl: dto.batFileUrl,
      } satisfies Prisma.OrderWhereInput,
      data: {
        ...(dto.approved ? responder : {}),
        batStatus: dto.approved ? BatStatus.VALIDATED : BatStatus.REJECTED,
        batRespondedAt: new Date(),
        batRejectionReason: dto.approved ? null : dto.reason,
      } satisfies Prisma.OrderUncheckedUpdateManyInput,
    };
  }

  // L'état attendu est vérifié dans le WHERE : deux décisions simultanées ne
  // peuvent pas s'appliquer toutes les deux.
  private async applyAsStaff(
    user: JwtUser,
    change: {
      id: string;
      where: Prisma.OrderWhereInput;
      data: Prisma.OrderUncheckedUpdateManyInput;
      action: string;
      summary: string;
    },
  ) {
    const scope = withSubsidiaryScope(
      { id: change.id },
      resolveScopeContext(user),
    );
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { ...change.where, ...scope },
        data: change.data,
      });
      if (!count) await this.throwNotApplicable(scope);
      const order = await tx.order.findUniqueOrThrow({
        where: { id: change.id },
        select: controlSelect,
      });
      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: order.subsidiaryId,
          action: change.action,
          entityType: 'Order',
          entityId: change.id,
          summary: change.summary,
        },
        tx,
      );
      return order;
    });
  }

  private async throwNotApplicable(
    scope: Prisma.OrderWhereInput,
  ): Promise<never> {
    const exists = await this.prisma.order.count({ where: scope });
    if (!exists) throw new NotFoundException('Commande introuvable.');
    throw new ConflictException(
      'Cette action n’est plus possible dans l’état actuel de la commande. Actualisez la page.',
    );
  }

  private async notifyBatEvent(
    orderId: string,
    batStatus: BatStatus,
    reason?: string,
  ) {
    if (
      (!this.notifications && !this.dispatcher) ||
      !this.prisma.order?.findUnique
    ) {
      return;
    }
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          subsidiaryId: true,
          salesRepId: true,
          customerId: true,
          customerName: true,
          customer: {
            select: { id: true, contactName: true, email: true, phone: true },
          },
        },
      });
      if (!order) return;

      const type =
        batStatus === BatStatus.TO_VALIDATE
          ? NotificationType.BAT_TO_VALIDATE
          : batStatus === BatStatus.VALIDATED
            ? NotificationType.BAT_VALIDATED
            : NotificationType.BAT_REJECTED;

      const title =
        batStatus === BatStatus.TO_VALIDATE
          ? `Bon à Tirer prêt pour validation — ${order.id}`
          : batStatus === BatStatus.VALIDATED
            ? `BAT validé — ${order.id}`
            : `BAT refusé — ${order.id}`;

      const message =
        batStatus === BatStatus.TO_VALIDATE
          ? `Le Bon à Tirer de votre commande ${order.id} est disponible dans votre espace client pour validation avant lancement en production.`
          : batStatus === BatStatus.VALIDATED
            ? `Le Bon à Tirer de la commande ${order.id} a été validé.`
            : `Le Bon à Tirer de la commande ${order.id} a été refusé${reason ? ` : ${reason}` : '.'}`;

      if (this.dispatcher && order.customerId) {
        await this.dispatcher.notifyCustomerMilestone({
          contactId: order.customerId,
          recipientName: order.customer?.contactName ?? order.customerName,
          email: order.customer?.email,
          phone: order.customer?.phone,
          orderId: order.id,
          type,
          title,
          message,
          event: `order.bat.${batStatus.toLowerCase()}`,
          ctaLabel:
            batStatus === BatStatus.TO_VALIDATE
              ? 'Valider mon BAT'
              : 'Voir ma commande',
          ctaPath: '/account',
        });
      }

      if (this.notifications) {
        const staffRoles: UserRole[] =
          batStatus === BatStatus.TO_VALIDATE
            ? [UserRole.COMMERCIAL]
            : [UserRole.PRODUCTION_DIRECTOR, UserRole.COMMERCIAL];
        await Promise.all(
          staffRoles.map((role) =>
            this.notifications!.notifyUsersByRole(
              order.subsidiaryId,
              role,
              {
                title,
                message,
                type,
                orderId: order.id,
                data: {
                  event: 'order.bat',
                  orderId: order.id,
                  subsidiaryId: order.subsidiaryId,
                  batStatus,
                },
              },
              role === UserRole.COMMERCIAL && order.salesRepId
                ? order.salesRepId
                : undefined,
            ),
          ),
        );
      }
    } catch {
      // Ne jamais faire échouer une action BAT sur une erreur de notification.
    }
  }
}
