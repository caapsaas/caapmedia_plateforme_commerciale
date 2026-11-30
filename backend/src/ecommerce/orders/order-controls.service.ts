import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BatStatus,
  MarginApprovalStatus,
  OrderStatus,
  Prisma,
  ProductionStatus,
} from '@prisma/client';
import { SystemAuditService } from '../../common/audit/system-audit.service';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { getActiveRole } from '../../common/auth/role/role-identity';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import {
  resolveScopeContext,
  withSubsidiaryScope,
} from '../../common/utils/subsidiary-scope';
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
    return this.applyAsStaff(user, {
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
  }

  /** Le personnel répond au nom du client : la justification est obligatoire. */
  respondToBatAsStaff(id: string, dto: BatResponseDto, user: JwtUser) {
    if (!dto.reason) {
      throw new BadRequestException(
        'Indiquez comment le client a donné sa réponse.',
      );
    }
    return this.applyAsStaff(user, {
      id,
      ...this.buildBatResponse(dto, { batValidatedByUserId: user.id }),
      action: dto.approved ? 'ORDER_BAT_VALIDATED' : 'ORDER_BAT_REJECTED',
      summary: `BAT ${dto.approved ? 'validé' : 'refusé'} au nom du client sur la commande ${id} : ${dto.reason}`,
    });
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
    return this.prisma.order.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        batStatus: true,
        batFileName: true,
        batFileUrl: true,
        batRejectionReason: true,
      },
    });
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
}
