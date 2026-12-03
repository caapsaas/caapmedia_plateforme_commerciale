import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  NotificationType,
  OrderStatus,
  RecipientType,
  UserRole,
  Prisma,
  Notification,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import { paginate } from 'src/common/pagination/pagination';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';
import { NotificationsSseService } from './notifications-sse.service';

export interface NotifyPayload {
  title: string;
  message: string;
  type: NotificationType;
  orderId?: string;
  data?: Record<string, unknown>;
  targetRole?: UserRole;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sse: NotificationsSseService,
  ) {}

  /** Persistence may join a business transaction; publish only after commit. */
  createNotification(
    userId: string,
    payload: NotifyPayload,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    return client.notification.create({
      data: {
        id: generateId(ID_PREFIXES.NOTIFICATION),
        title: payload.title,
        message: payload.message,
        type: payload.type,
        recipientId: userId,
        recipientType: RecipientType.USER,
        userId,
        orderId: payload.orderId,
        data: payload.data as Prisma.InputJsonValue | undefined,
        targetRole: payload.targetRole,
      },
    });
  }

  createClientNotification(
    contactId: string,
    payload: Omit<NotifyPayload, 'targetRole'>,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    return client.notification.create({
      data: {
        id: generateId(ID_PREFIXES.NOTIFICATION),
        title: payload.title,
        message: payload.message,
        type: payload.type,
        recipientId: contactId,
        recipientType: RecipientType.CLIENT,
        userId: null,
        orderId: payload.orderId,
        data: payload.data as Prisma.InputJsonValue | undefined,
        targetRole: null,
      },
    });
  }

  async notifyClient(
    contactId: string,
    payload: Omit<NotifyPayload, 'targetRole'>,
  ) {
    const notification = await this.createClientNotification(
      contactId,
      payload,
    );
    this.publish(notification);
    return notification;
  }

  publish(notification: Notification): void {
    this.sse.push(notification.recipientId, notification);
  }

  /** Point d'entrée unique de création avec persistance puis push SSE. */
  async notifyUser(userId: string, payload: NotifyPayload) {
    const notification =
      payload.type === NotificationType.PAYMENT_RECEIVED && payload.orderId
        ? await this.prisma.$transaction(async (tx) => {
            const [order] = await tx.$queryRaw<{ status: OrderStatus }[]>`
            SELECT status FROM orders WHERE id = ${payload.orderId} FOR UPDATE
          `;
            if (!order || order.status === OrderStatus.CANCELLED) return;
            return this.createNotification(userId, payload, tx);
          })
        : await this.createNotification(userId, payload);

    if (notification) this.publish(notification);
    return notification;
  }

  /** Notifie tous les utilisateurs ayant `role` (actif ou secondaire) dans la filiale. */
  async notifyUsersByRole(
    subsidiaryId: string,
    role: UserRole,
    payload: NotifyPayload,
    recipientId?: string,
  ) {
    const users = await this.prisma.user.findMany({
      where: {
        subsidiaryId,
        ...(recipientId ? { id: recipientId } : {}),
        OR: [
          { userRole: role },
          { roles: { has: role } },
          { additionalRoles: { has: role } },
        ],
      },
      select: { id: true },
    });
    return Promise.all(
      users.map((u) =>
        this.notifyUser(u.id, {
          ...payload,
          targetRole: payload.targetRole ?? role,
        }),
      ),
    );
  }

  async getUserNotifications(
    userId: string,
    activeRole: UserRole,
    unreadOnly: boolean,
    paginationQuery: PaginationQueryDto = {},
  ) {
    const where: Prisma.NotificationWhereInput = {
      recipientId: userId,
      recipientType: RecipientType.USER,
      OR: [{ targetRole: null }, { targetRole: activeRole }],
      ...(unreadOnly ? { read: false } : {}),
    };

    return paginate(
      this.prisma.notification,
      { where, orderBy: { createdAt: 'desc' } },
      paginationQuery,
    );
  }

  async getUnreadCount(
    userId: string,
    activeRole: UserRole,
  ): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: {
        recipientId: userId,
        recipientType: RecipientType.USER,
        read: false,
        OR: [{ targetRole: null }, { targetRole: activeRole }],
      },
    });
    return { count };
  }

  async markAsRead(id: string, userId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification) {
      throw new NotFoundException(`Notification with ID "${id}" not found.`);
    }
    if (notification.recipientId !== userId) {
      throw new ForbiddenException(
        'Cette notification ne vous appartient pas.',
      );
    }
    return this.prisma.notification.update({
      where: { id },
      data: { read: true },
    });
  }

  async markAllAsRead(
    userId: string,
    activeRole: UserRole,
  ): Promise<{ count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: {
        recipientId: userId,
        recipientType: RecipientType.USER,
        read: false,
        OR: [{ targetRole: null }, { targetRole: activeRole }],
      },
      data: { read: true },
    });
    return { count: result.count };
  }

  async getClientNotifications(
    contactId: string,
    unreadOnly: boolean,
    paginationQuery: PaginationQueryDto = {},
  ) {
    const where: Prisma.NotificationWhereInput = {
      recipientId: contactId,
      recipientType: RecipientType.CLIENT,
      ...(unreadOnly ? { read: false } : {}),
    };

    return paginate(
      this.prisma.notification,
      { where, orderBy: { createdAt: 'desc' } },
      paginationQuery,
    );
  }

  async getClientUnreadCount(contactId: string): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: {
        recipientId: contactId,
        recipientType: RecipientType.CLIENT,
        read: false,
      },
    });
    return { count };
  }

  async markClientAsRead(id: string, contactId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification) {
      throw new NotFoundException(`Notification with ID "${id}" not found.`);
    }
    if (
      notification.recipientId !== contactId ||
      notification.recipientType !== RecipientType.CLIENT
    ) {
      throw new ForbiddenException(
        'Cette notification ne vous appartient pas.',
      );
    }
    return this.prisma.notification.update({
      where: { id },
      data: { read: true },
    });
  }

  async markClientAllAsRead(contactId: string): Promise<{ count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: {
        recipientId: contactId,
        recipientType: RecipientType.CLIENT,
        read: false,
      },
      data: { read: true },
    });
    return { count: result.count };
  }
}
