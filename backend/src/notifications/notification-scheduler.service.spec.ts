import { NotificationType, RecipientType, UserRole } from '@prisma/client';
import { EmailService } from 'src/common/utils/email/email.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationsSseService } from './notifications-sse.service';
import { NotificationsService } from './notifications.service';

describe('NotificationSchedulerService & client notifications', () => {
  it('routes LOW_STOCK, PROFORMA_EXPIRING and ORDER_DELAYED with deduplication', async () => {
    const delivered = new Set<string>();
    const prisma = {
      notificationDeliveryLog: {
        findUnique: jest.fn(({ where }) =>
          Promise.resolve(
            delivered.has(where.dedupeKey)
              ? { id: 'log-1', status: 'SENT' }
              : null,
          ),
        ),
        upsert: jest.fn(({ create }) => {
          delivered.add(create.dedupeKey);
          return Promise.resolve(create);
        }),
      },
      itemStock: {
        findMany: jest.fn().mockResolvedValue([
          {
            itemId: 'ITM-1',
            subsidiaryId: 'SUB-1',
            stock: 4,
            item: { id: 'ITM-1', name: 'Bâche 440g', minThreshold: 10 },
          },
          {
            itemId: 'ITM-2',
            subsidiaryId: 'SUB-1',
            stock: 25,
            item: { id: 'ITM-2', name: 'Encre Cyan', minThreshold: 5 },
          },
        ]),
      },
      proforma: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'PRO-1',
            proformaNumber: 'PRO-DLA-001',
            versionNumber: 2,
            clientName: 'Client Alpha',
            subsidiaryId: 'SUB-1',
            createdBy: 'USR-COM',
            validityDate: new Date('2026-12-03T10:00:00Z'),
            createdByUser: {
              id: 'USR-COM',
              email: 'com@caapmedia.test',
              userName: 'Claire',
            },
          },
        ]),
      },
      order: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ORD-LATE',
            subsidiaryId: 'SUB-1',
            salesRepId: 'USR-COM',
            customerId: 'CNT-1',
            customerName: 'Client Alpha',
            promisedDeliveryDate: new Date('2026-11-28T10:00:00Z'),
            customer: {
              id: 'CNT-1',
              contactName: 'Client Alpha',
              email: 'alpha@client.test',
              phone: '690001122',
            },
            salesRep: {
              id: 'USR-COM',
              email: 'com@caapmedia.test',
              userName: 'Claire',
            },
          },
        ]),
      },
    };

    const notifications = {
      notifyUsersByRole: jest.fn().mockResolvedValue([]),
      notifyUser: jest.fn().mockResolvedValue({ id: 'N1' }),
      notifyClient: jest.fn().mockResolvedValue({ id: 'N2' }),
    };

    const email = {
      sendTransactionalEmail: jest
        .fn()
        .mockResolvedValue({ success: true, sent: true, message: 'ok' }),
    };

    const dispatcher = new NotificationDispatcherService(
      prisma as never,
      notifications as never,
      email as unknown as EmailService,
    );
    const scheduler = new NotificationSchedulerService(
      prisma as never,
      notifications as never,
      dispatcher,
      email as unknown as EmailService,
    );

    const first = await scheduler.runAllChecks(
      new Date('2026-12-01T08:00:00Z'),
    );
    expect(first).toEqual({
      lowStockCount: 1,
      expiringProformasCount: 1,
      delayedOrdersCount: 1,
    });

    expect(notifications.notifyUsersByRole).toHaveBeenCalledWith(
      'SUB-1',
      UserRole.PRODUCTION_DIRECTOR,
      expect.objectContaining({ type: NotificationType.LOW_STOCK }),
    );
    expect(notifications.notifyUser).toHaveBeenCalledWith(
      'USR-COM',
      expect.objectContaining({ type: NotificationType.PROFORMA_EXPIRING }),
    );
    expect(notifications.notifyClient).toHaveBeenCalledWith(
      'CNT-1',
      expect.objectContaining({
        type: NotificationType.ORDER_DELAYED,
        orderId: 'ORD-LATE',
      }),
    );
    expect(email.sendTransactionalEmail).toHaveBeenCalledTimes(2);

    // Second run same day must skip previously logged alerts
    notifications.notifyUsersByRole.mockClear();
    notifications.notifyUser.mockClear();
    notifications.notifyClient.mockClear();
    email.sendTransactionalEmail.mockClear();

    const second = await scheduler.runAllChecks(
      new Date('2026-12-01T09:00:00Z'),
    );
    expect(second).toEqual({
      lowStockCount: 0,
      expiringProformasCount: 0,
      delayedOrdersCount: 1, // iterates order loop but skips inner dispatch logs
    });
    expect(notifications.notifyUsersByRole).not.toHaveBeenCalled();
    expect(notifications.notifyUser).not.toHaveBeenCalled();
    expect(notifications.notifyClient).not.toHaveBeenCalled();
    expect(email.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('persists and queries CLIENT notifications separately from staff USER notifications', async () => {
    const create = jest.fn().mockImplementation(async ({ data }) => ({
      id: data.id,
      ...data,
    }));
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(2);
    const sse = new NotificationsSseService();
    const service = new NotificationsService(
      { notification: { create, findMany, count } } as never,
      sse,
    );

    const created = await service.notifyClient('CNT-9', {
      title: 'BAT prêt',
      message: 'Validez votre BAT',
      type: NotificationType.BAT_TO_VALIDATE,
      orderId: 'ORD-9',
    });

    expect(created.recipientType).toBe(RecipientType.CLIENT);
    expect(created.recipientId).toBe('CNT-9');
    expect(created.userId).toBeNull();

    await expect(service.getClientUnreadCount('CNT-9')).resolves.toEqual({
      count: 2,
    });
    expect(count).toHaveBeenCalledWith({
      where: {
        recipientId: 'CNT-9',
        recipientType: RecipientType.CLIENT,
        read: false,
      },
    });
  });
});
