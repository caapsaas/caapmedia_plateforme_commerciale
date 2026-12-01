import { Injectable, Logger, Optional } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { randomUUID } from 'crypto';
import { EmailService } from 'src/common/utils/email/email.service';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { WhatsappNotifierService } from './whatsapp-notifier.service';

export interface CustomerMilestoneInput {
  contactId: string;
  recipientName?: string | null;
  email?: string | null;
  phone?: string | null;
  orderId?: string;
  type: NotificationType;
  title: string;
  message: string;
  event: string;
  ctaLabel?: string;
  ctaPath?: string;
  dedupeKey?: string;
  extraData?: Record<string, unknown>;
}

@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly email?: EmailService,
    @Optional() private readonly whatsapp?: WhatsappNotifierService,
  ) {}

  async hasBeenDelivered(dedupeKey: string): Promise<boolean> {
    if (!this.prisma.notificationDeliveryLog?.findUnique) return false;
    const existing = await this.prisma.notificationDeliveryLog.findUnique({
      where: { dedupeKey },
      select: { id: true, status: true },
    });
    return existing?.status === 'SENT';
  }

  async logDelivery(entry: {
    dedupeKey: string;
    channel: string;
    recipient: string;
    status: 'SENT' | 'SKIPPED' | 'FAILED';
    error?: string;
  }): Promise<void> {
    if (!this.prisma.notificationDeliveryLog?.upsert) return;
    try {
      await this.prisma.notificationDeliveryLog.upsert({
        where: { dedupeKey: entry.dedupeKey },
        update: {
          status: entry.status,
          error: entry.error ?? null,
        },
        create: {
          id: randomUUID(),
          dedupeKey: entry.dedupeKey,
          channel: entry.channel,
          recipient: entry.recipient.slice(0, 255),
          status: entry.status,
          error: entry.error ?? null,
        },
      });
    } catch (err) {
      this.logger.warn(
        `Impossible de journaliser NotificationDeliveryLog (${entry.dedupeKey}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Dispatch in-app client notification + optional SMTP email + optional
   * WhatsApp milestone message without ever failing the caller's business transaction.
   */
  async notifyCustomerMilestone(input: CustomerMilestoneInput): Promise<void> {
    const inAppKey = input.dedupeKey ? `${input.dedupeKey}:IN_APP` : null;
    if (inAppKey && (await this.hasBeenDelivered(inAppKey))) {
      return;
    }

    try {
      await this.notifications.notifyClient(input.contactId, {
        title: input.title,
        message: input.message,
        type: input.type,
        orderId: input.orderId,
        data: {
          event: input.event,
          ...(input.orderId ? { orderId: input.orderId } : {}),
          ...(input.extraData ?? {}),
        },
      });
      if (inAppKey) {
        await this.logDelivery({
          dedupeKey: inAppKey,
          channel: 'IN_APP',
          recipient: input.contactId,
          status: 'SENT',
        });
      }
    } catch (err) {
      if (inAppKey) {
        await this.logDelivery({
          dedupeKey: inAppKey,
          channel: 'IN_APP',
          recipient: input.contactId,
          status: 'FAILED',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (input.email && this.email) {
      const emailKey = input.dedupeKey ? `${input.dedupeKey}:EMAIL` : null;
      if (!emailKey || !(await this.hasBeenDelivered(emailKey))) {
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        const res = await this.email.sendTransactionalEmail({
          to: input.email,
          recipientName: input.recipientName ?? undefined,
          subject: input.title,
          body: input.message,
          ctaLabel: input.ctaLabel,
          ctaUrl: input.ctaPath ? `${frontendUrl}${input.ctaPath}` : undefined,
        });
        if (emailKey) {
          await this.logDelivery({
            dedupeKey: emailKey,
            channel: 'EMAIL',
            recipient: input.email,
            status: res.sent ? 'SENT' : res.skipped ? 'SKIPPED' : 'FAILED',
            error: res.error,
          });
        }
      }
    }

    if (input.phone && this.whatsapp?.isConfigured()) {
      const waKey = input.dedupeKey ? `${input.dedupeKey}:WHATSAPP` : null;
      if (!waKey || !(await this.hasBeenDelivered(waKey))) {
        const waRes = await this.whatsapp.sendMilestoneMessage(
          input.phone,
          `${input.title}\n${input.message}`,
        );
        if (waKey) {
          await this.logDelivery({
            dedupeKey: waKey,
            channel: 'WHATSAPP',
            recipient: input.phone,
            status: waRes.sent ? 'SENT' : waRes.skipped ? 'SKIPPED' : 'FAILED',
            error: waRes.error,
          });
        }
      }
    }
  }
}
