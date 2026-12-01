import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  ItemType,
  NotificationType,
  OrderStatus,
  ProformaStatus,
  UserRole,
} from '@prisma/client';
import { EmailService } from 'src/common/utils/email/email.service';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationsService } from './notifications.service';

@Injectable()
export class NotificationSchedulerService {
  private readonly logger = new Logger(NotificationSchedulerService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly dispatcher: NotificationDispatcherService,
    @Optional() private readonly email?: EmailService,
  ) {}

  @Cron('0 */15 * * * *')
  async handleScheduledAlerts(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.runAllChecks();
    } catch (err) {
      this.logger.error(
        `Erreur dans NotificationSchedulerService: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }

  async runAllChecks(now = new Date()): Promise<{
    lowStockCount: number;
    expiringProformasCount: number;
    delayedOrdersCount: number;
  }> {
    const today = now.toISOString().slice(0, 10);
    const [lowStockCount, expiringProformasCount, delayedOrdersCount] =
      await Promise.all([
        this.checkLowStock(today),
        this.checkExpiringProformas(now),
        this.checkDelayedOrders(now, today),
      ]);
    return { lowStockCount, expiringProformasCount, delayedOrdersCount };
  }

  async checkLowStock(today: string): Promise<number> {
    if (!this.prisma.itemStock?.findMany) return 0;
    const stocks = await this.prisma.itemStock.findMany({
      where: {
        item: {
          type: ItemType.STOCK_PRODUCT,
          stockManaged: true,
          minThreshold: { not: null },
          isActive: true,
        },
      },
      include: {
        item: { select: { id: true, name: true, minThreshold: true } },
      },
    });

    let triggered = 0;
    for (const entry of stocks) {
      const threshold = Number(entry.item.minThreshold ?? 0);
      const current = Number(entry.stock ?? 0);
      if (current > threshold) continue;

      const dedupeKey = `LOW_STOCK:${entry.subsidiaryId}:${entry.itemId}:${today}`;
      if (await this.dispatcher.hasBeenDelivered(dedupeKey)) continue;

      const roles: UserRole[] = [
        UserRole.ADMIN,
        UserRole.PRODUCTION_DIRECTOR,
        UserRole.PURCHASING_MANAGER,
      ];
      await Promise.all(
        roles.map((role) =>
          this.notifications.notifyUsersByRole(entry.subsidiaryId, role, {
            title: 'Alerte stock critique',
            message: `Le stock de "${entry.item.name}" est à ${current} (seuil minimum : ${threshold}).`,
            type: NotificationType.LOW_STOCK,
            data: {
              event: 'stock.low',
              itemId: entry.itemId,
              subsidiaryId: entry.subsidiaryId,
              stock: current,
              minThreshold: threshold,
            },
          }),
        ),
      );
      await this.dispatcher.logDelivery({
        dedupeKey,
        channel: 'IN_APP',
        recipient: `${entry.subsidiaryId}:${entry.itemId}`,
        status: 'SENT',
      });
      triggered += 1;
    }
    return triggered;
  }

  async checkExpiringProformas(now: Date): Promise<number> {
    if (!this.prisma.proforma?.findMany) return 0;
    const horizon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const proformas = await this.prisma.proforma.findMany({
      where: {
        isLatest: true,
        status: {
          in: [
            ProformaStatus.DRAFT,
            ProformaStatus.SENT,
            ProformaStatus.VIEWED,
          ],
        },
        validityDate: { gte: now, lte: horizon },
      },
      include: {
        createdByUser: { select: { id: true, email: true, userName: true } },
      },
    });

    let triggered = 0;
    for (const proforma of proformas) {
      const dedupeKey = `PROFORMA_EXPIRING:${proforma.id}:v${proforma.versionNumber}`;
      if (await this.dispatcher.hasBeenDelivered(dedupeKey)) continue;

      const message = `La proforma ${proforma.proformaNumber} (${proforma.clientName}) expire le ${proforma.validityDate.toLocaleDateString('fr-FR')}.`;
      await this.notifications.notifyUser(proforma.createdBy, {
        title: 'Proforma proche d’expiration',
        message,
        type: NotificationType.PROFORMA_EXPIRING,
        targetRole: UserRole.COMMERCIAL,
        data: {
          event: 'proforma.expiring',
          proformaId: proforma.id,
          subsidiaryId: proforma.subsidiaryId,
        },
      });
      if (proforma.createdByUser?.email && this.email) {
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        await this.email.sendTransactionalEmail({
          to: proforma.createdByUser.email,
          recipientName: proforma.createdByUser.userName,
          subject: `Proforma ${proforma.proformaNumber} bientôt expirée`,
          body: message,
          ctaLabel: 'Voir la proforma',
          ctaUrl: `${frontendUrl}/dashboard/proforma`,
        });
      }
      await this.dispatcher.logDelivery({
        dedupeKey,
        channel: 'IN_APP',
        recipient: proforma.createdBy,
        status: 'SENT',
      });
      triggered += 1;
    }
    return triggered;
  }

  async checkDelayedOrders(now: Date, today: string): Promise<number> {
    if (!this.prisma.order?.findMany) return 0;
    const delayed = await this.prisma.order.findMany({
      where: {
        status: {
          in: [
            OrderStatus.PENDING_VALIDATION,
            OrderStatus.NEW,
            OrderStatus.IN_PRODUCTION,
          ],
        },
        promisedDeliveryDate: { not: null, lt: now },
      },
      include: {
        customer: {
          select: { id: true, contactName: true, email: true, phone: true },
        },
        salesRep: { select: { id: true, email: true, userName: true } },
      },
    });

    let triggered = 0;
    for (const order of delayed) {
      const staffKey = `ORDER_DELAYED_STAFF:${order.id}:${today}`;
      if (!(await this.dispatcher.hasBeenDelivered(staffKey))) {
        const dueLabel = order.promisedDeliveryDate
          ? order.promisedDeliveryDate.toLocaleDateString('fr-FR')
          : '';
        const message = `La commande ${order.id} (${order.customerName}) a dépassé sa date promise de livraison (${dueLabel}).`;
        await Promise.all([
          this.notifications.notifyUsersByRole(
            order.subsidiaryId,
            UserRole.PRODUCTION_DIRECTOR,
            {
              title: 'Commande en retard de délai',
              message,
              type: NotificationType.ORDER_DELAYED,
              orderId: order.id,
              data: {
                event: 'order.delayed',
                orderId: order.id,
                subsidiaryId: order.subsidiaryId,
              },
            },
          ),
          this.notifications.notifyUsersByRole(
            order.subsidiaryId,
            UserRole.COMMERCIAL,
            {
              title: 'Commande en retard de délai',
              message,
              type: NotificationType.ORDER_DELAYED,
              orderId: order.id,
              data: {
                event: 'order.delayed',
                orderId: order.id,
                subsidiaryId: order.subsidiaryId,
              },
            },
            order.salesRepId ?? undefined,
          ),
        ]);
        await this.dispatcher.logDelivery({
          dedupeKey: staffKey,
          channel: 'IN_APP',
          recipient: order.subsidiaryId,
          status: 'SENT',
        });
      }

      if (order.customerId) {
        await this.dispatcher.notifyCustomerMilestone({
          contactId: order.customerId,
          recipientName: order.customer?.contactName ?? order.customerName,
          email: order.customer?.email,
          phone: order.customer?.phone,
          orderId: order.id,
          type: NotificationType.ORDER_DELAYED,
          title: `Suivi de votre commande ${order.id}`,
          message: `Votre commande ${order.id} connaît un léger retard par rapport au délai estimé. Nos équipes mettent tout en œuvre pour finaliser la production au plus vite.`,
          event: 'order.delayed',
          ctaLabel: 'Suivre ma commande',
          ctaPath: '/account',
          dedupeKey: `ORDER_DELAYED_CLIENT:${order.id}:${today}`,
        });
      }
      triggered += 1;
    }
    return triggered;
  }
}
