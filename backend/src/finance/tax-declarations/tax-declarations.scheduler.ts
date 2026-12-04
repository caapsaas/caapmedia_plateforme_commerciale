import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  NotificationType,
  TaxDeclaration,
  TaxDeclarationStatus,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { daysUntil, REMINDER_DAYS_BEFORE_DUE } from './declaration-rules';
import { TaxDeclarationCalculatorService } from './tax-declaration-calculator.service';

const FIRST_DAY_OF_MONTH = 1;
const RECIPIENT_ROLES = [UserRole.FINANCIAL_DIRECTOR, UserRole.ADMIN];

@Injectable()
export class TaxDeclarationsScheduler {
  private readonly logger = new Logger(TaxDeclarationsScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: TaxDeclarationCalculatorService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron('0 7 * * *', { timeZone: 'Africa/Douala' })
  async runDaily(today = new Date()): Promise<void> {
    if (today.getDate() === FIRST_DAY_OF_MONTH) {
      await this.computePreviousMonth(today);
    }
    await this.remindAndFlagOverdue(today);
  }

  /** Le 1er du mois, les déclarations du mois écoulé sont préparées d'office. */
  private async computePreviousMonth(today: Date): Promise<void> {
    const previous = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const subsidiaries = await this.prisma.subsidiary.findMany({
      select: { id: true },
    });
    for (const { id } of subsidiaries) {
      try {
        await this.calculator.computeMonth(
          id,
          previous.getFullYear(),
          previous.getMonth() + 1,
        );
      } catch (error) {
        // Une filiale en erreur ne doit pas bloquer les autres.
        this.logger.error(
          `Calcul des déclarations impossible pour ${id}`,
          (error as Error).stack,
        );
      }
    }
  }

  private async remindAndFlagOverdue(today: Date): Promise<void> {
    const pending = await this.prisma.taxDeclaration.findMany({
      where: { paidAt: null },
    });
    for (const declaration of pending) {
      const days = daysUntil(declaration.dueDate, today);
      if (REMINDER_DAYS_BEFORE_DUE.includes(days)) {
        await this.notify(
          declaration,
          NotificationType.TAX_DEADLINE_REMINDER,
          days === 0
            ? 'Échéance fiscale aujourd’hui'
            : `Échéance fiscale dans ${days} jours`,
        );
      } else if (
        days < 0 &&
        declaration.status !== TaxDeclarationStatus.OVERDUE
      ) {
        await this.prisma.taxDeclaration.update({
          where: { id: declaration.id },
          data: { status: TaxDeclarationStatus.OVERDUE },
        });
        await this.notify(
          declaration,
          NotificationType.TAX_OVERDUE_ALERT,
          'Déclaration fiscale en retard',
        );
      }
    }
  }

  private async notify(
    declaration: TaxDeclaration,
    type: NotificationType,
    title: string,
  ): Promise<void> {
    const period = `${String(declaration.month).padStart(2, '0')}/${declaration.year}`;
    for (const role of RECIPIENT_ROLES) {
      await this.notifications.notifyUsersByRole(
        declaration.subsidiaryId,
        role,
        {
          title,
          message: `${declaration.type} ${period} : ${Number(declaration.totalDue)} FCFA, échéance le ${declaration.dueDate.toISOString().slice(0, 10)}.`,
          type,
          data: { taxDeclarationId: declaration.id },
        },
      );
    }
  }
}
