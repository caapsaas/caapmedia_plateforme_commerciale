import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  NotificationType,
  OrderStatus,
  ProductionStatus,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationsService, NotifyPayload } from './notifications.service';

interface OrderReference {
  id: string;
  subsidiaryId: string;
  salesRepId?: string | null;
}

@Injectable()
export class OrderNotificationsService {
  private readonly logger = new Logger(OrderNotificationsService.name);
  constructor(
    private readonly notifications: NotificationsService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly dispatcher?: NotificationDispatcherService,
  ) {}

  // Invoke after commit: notification failures must not invite duplicate payments.
  private async send(
    order: OrderReference,
    roles: UserRole[],
    payload: NotifyPayload,
  ) {
    const results = await Promise.allSettled(
      [...new Set(roles)]
        .filter((role) => role !== UserRole.COMMERCIAL || !!order.salesRepId)
        .map((role) => {
          const notification = {
            ...payload,
            orderId: order.id,
            data: {
              ...payload.data,
              orderId: order.id,
              subsidiaryId: order.subsidiaryId,
            },
          };
          return role === UserRole.COMMERCIAL
            ? this.notifications.notifyUsersByRole(
                order.subsidiaryId,
                role,
                notification,
                order.salesRepId,
              )
            : this.notifications.notifyUsersByRole(
                order.subsidiaryId,
                role,
                notification,
              );
        }),
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.error(
          `Notification non envoyée pour la commande ${order.id}`,
          result.reason instanceof Error ? result.reason.stack : undefined,
        );
      }
    }
  }

  private async notifyClientOrderMilestone(
    orderId: string,
    title: string,
    message: string,
    event: string,
    extraData?: Record<string, unknown>,
  ) {
    if (!this.dispatcher || !this.prisma?.order?.findUnique) return;
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          customerId: true,
          customerName: true,
          customer: {
            select: { id: true, contactName: true, email: true, phone: true },
          },
        },
      });
      if (!order?.customerId) return;
      await this.dispatcher.notifyCustomerMilestone({
        contactId: order.customerId,
        recipientName: order.customer?.contactName ?? order.customerName,
        email: order.customer?.email,
        phone: order.customer?.phone,
        orderId: order.id,
        type: NotificationType.ORDER_STATUS,
        title,
        message,
        event,
        ctaLabel: 'Suivre ma commande',
        ctaPath: '/account',
        extraData,
      });
    } catch (err) {
      this.logger.warn(
        `Notification client non envoyée pour ${orderId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  created(order: OrderReference) {
    return this.send(
      order,
      [UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR, UserRole.COMMERCIAL],
      {
        title: 'Nouvelle commande',
        message: `La commande ${order.id} a été créée.`,
        type: NotificationType.NEW_ORDER,
        data: { event: 'order.created' },
      },
    );
  }

  async statusChanged(
    order: OrderReference,
    status: OrderStatus,
    previousStatus: OrderStatus,
  ) {
    if (status === previousStatus) return;
    const labels: Record<OrderStatus, string> = {
      PENDING_VALIDATION: 'en attente de validation',
      NEEDS_REVISION: 'à corriger (retour commercial)',
      NEW: 'nouvelle',
      IN_PRODUCTION: 'en production',
      PENDING_DELIVERY: 'prête pour la livraison',
      DELIVERED: 'livrée',
      SAV: 'en service après-vente (SAV)',
      COMPLETED: 'terminée',
      CANCELLED: 'annulée',
    };
    const isDelivery =
      status === OrderStatus.PENDING_DELIVERY ||
      status === OrderStatus.DELIVERED;
    const validated =
      status === OrderStatus.IN_PRODUCTION &&
      (previousStatus === OrderStatus.NEW ||
        previousStatus === OrderStatus.PENDING_VALIDATION);
    const cancelled = status === OrderStatus.CANCELLED;
    const title = validated
      ? 'Commande validée pour la production'
      : cancelled
        ? 'Commande annulée'
        : isDelivery
          ? 'Livraison de commande'
          : 'Statut de commande modifié';
    const message = `La commande ${order.id} est ${labels[status]}.`;
    const event = validated
      ? 'order.validated'
      : cancelled
        ? 'order.cancelled'
        : isDelivery
          ? 'order.delivery'
          : 'order.status';

    await this.send(
      order,
      [
        UserRole.ADMIN,
        UserRole.PRODUCTION_DIRECTOR,
        UserRole.COMMERCIAL,
        UserRole.CAISSIER,
      ],
      {
        title,
        message,
        type: NotificationType.ORDER_STATUS,
        data: {
          event,
          previousStatus,
          status,
        },
      },
    );

    if (
      status === OrderStatus.IN_PRODUCTION ||
      status === OrderStatus.PENDING_DELIVERY ||
      status === OrderStatus.DELIVERED ||
      status === OrderStatus.COMPLETED ||
      status === OrderStatus.CANCELLED
    ) {
      await this.notifyClientOrderMilestone(order.id, title, message, event, {
        status,
      });
    }
  }

  async productionChanged(order: OrderReference, status: ProductionStatus) {
    const labels: Record<ProductionStatus, string> = {
      PREPRESS: 'prépresse',
      PRINTING: 'impression',
      FINISHING: 'finition',
      READY_FOR_DELIVERY: 'prête pour la livraison',
    };
    const title =
      status === ProductionStatus.READY_FOR_DELIVERY
        ? 'Commande prête pour la livraison'
        : 'Avancement de production';
    const message = `Commande ${order.id} : ${labels[status]}.`;
    const event =
      status === ProductionStatus.READY_FOR_DELIVERY
        ? 'order.ready'
        : 'order.production';

    await this.send(
      order,
      [
        UserRole.ADMIN,
        UserRole.PRODUCTION_DIRECTOR,
        UserRole.COMMERCIAL,
        ...(status === ProductionStatus.READY_FOR_DELIVERY
          ? [UserRole.CAISSIER]
          : []),
      ],
      {
        title,
        message,
        type: NotificationType.ORDER_STATUS,
        data: {
          event,
          productionStatus: status,
        },
      },
    );

    if (status !== ProductionStatus.PREPRESS) {
      await this.notifyClientOrderMilestone(order.id, title, message, event, {
        productionStatus: status,
      });
    }
  }

  async paymentReceived(order: OrderReference) {
    await this.send(
      order,
      [
        UserRole.ADMIN,
        UserRole.COMMERCIAL,
        UserRole.CAISSIER,
        UserRole.FINANCIAL_DIRECTOR,
        UserRole.PRODUCTION_DIRECTOR,
      ],
      {
        title: 'Encaissement de commande',
        message: `Un paiement a été enregistré pour la commande ${order.id}.`,
        type: NotificationType.PAYMENT_RECEIVED,
        data: { event: 'order.payment' },
      },
    );

    await this.notifyClientOrderMilestone(
      order.id,
      'Paiement enregistré',
      `Votre paiement pour la commande ${order.id} a bien été enregistré.`,
      'order.payment',
    );
  }
}
