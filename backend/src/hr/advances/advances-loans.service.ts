import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  AccountType,
  AdvanceLoanStatus,
  AdvanceLoanType,
  InstallmentStatus,
  NotificationType,
  TransactionStatus,
  TransactionType,
  TreasuryTransactionType,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { AccountingOutboxService } from 'src/accounting/outbox/accounting-outbox.service';
import {
  CreateAdvanceLoanDto,
  DisburseAdvanceLoanDto,
} from './dto/advance-loan.dto';
import {
  assertCanRequestForEmployee,
  assertNotOwnRequest,
} from '../shared/employee-request-guards';

function addMonths(period: string, offset: number): string {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

@Injectable()
export class AdvancesLoansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly outbox: AccountingOutboxService,
  ) {}

  async findAll(subsidiaryId?: string, status?: AdvanceLoanStatus) {
    return this.prisma.salaryAdvanceLoan.findMany({
      where: {
        ...(subsidiaryId ? { subsidiaryId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            department: true,
            baseSalary: true,
          },
        },
        treasuryAccount: {
          select: { id: true, accountName: true, accountType: true },
        },
        installments: { orderBy: { installmentNo: 'asc' } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async findMy(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) return [];
    return this.prisma.salaryAdvanceLoan.findMany({
      where: { employeeId: employee.id },
      include: { installments: { orderBy: { installmentNo: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const item = await this.prisma.salaryAdvanceLoan.findUnique({
      where: { id },
      include: {
        employee: true,
        installments: { orderBy: { installmentNo: 'asc' } },
      },
    });
    if (!item) {
      throw new NotFoundException('Demande d’avance / prêt introuvable.');
    }
    return item;
  }

  async create(
    dto: CreateAdvanceLoanDto,
    requester: Parameters<typeof assertCanRequestForEmployee>[0],
  ) {
    const requesterId = requester.id;
    const employee = dto.employeeId
      ? await this.prisma.employee.findUnique({
          where: { id: dto.employeeId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            subsidiaryId: true,
            isActive: true,
            userId: true,
          },
        })
      : await this.prisma.employee.findUnique({
          where: { userId: requesterId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            subsidiaryId: true,
            isActive: true,
            userId: true,
          },
        });

    if (!employee || !employee.isActive) {
      throw new NotFoundException(
        'Employé introuvable ou aucun profil employé rattaché.',
      );
    }
    assertCanRequestForEmployee(requester, employee);

    const installmentsCount =
      dto.type === AdvanceLoanType.SALARY_ADVANCE
        ? 1
        : Math.max(1, dto.installmentsCount ?? 1);

    const created = await this.prisma.salaryAdvanceLoan.create({
      data: {
        id: `ADV-${randomUUID()}`,
        employeeId: employee.id,
        subsidiaryId: employee.subsidiaryId,
        type: dto.type,
        amount: dto.amount,
        remainingAmount: dto.amount,
        installmentsCount,
        startPeriod: dto.startPeriod,
        reason: dto.reason.trim(),
        status: AdvanceLoanStatus.REQUESTED,
        requestedById: requesterId,
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    const validators = await this.prisma.user.findMany({
      where: {
        subsidiaryId: employee.subsidiaryId,
        OR: [
          {
            userRole: {
              in: [
                UserRole.FINANCIAL_DIRECTOR,
                UserRole.HR_MANAGER,
                UserRole.ADMIN,
              ],
            },
          },
          {
            roles: {
              hasSome: [
                UserRole.FINANCIAL_DIRECTOR,
                UserRole.HR_MANAGER,
                UserRole.ADMIN,
              ],
            },
          },
        ],
      },
      select: { id: true },
    });
    for (const u of validators) {
      await this.notifications.createNotification(u.id, {
        title:
          dto.type === AdvanceLoanType.SALARY_ADVANCE
            ? 'Demande d’avance sur salaire'
            : 'Demande de prêt employé',
        message: `${employee.firstName} ${employee.lastName} sollicite ${dto.amount.toLocaleString('fr-FR')} FCFA (${installmentsCount} échéance(s) dès ${dto.startPeriod}).`,
        type: NotificationType.ADVANCE_REQUESTED,
        data: { advanceLoanId: created.id, employeeId: employee.id },
        targetRole: UserRole.FINANCIAL_DIRECTOR,
      });
    }

    return created;
  }

  async approve(id: string, deciderId: string) {
    const loan = await this.findOne(id);
    if (loan.status !== AdvanceLoanStatus.REQUESTED) {
      throw new ConflictException(
        'Cette demande n’est plus en attente d’approbation.',
      );
    }
    assertNotOwnRequest(loan, deciderId);
    const updated = await this.prisma.salaryAdvanceLoan.update({
      where: { id },
      data: {
        status: AdvanceLoanStatus.APPROVED,
        approvedById: deciderId,
        approvedAt: new Date(),
      },
    });

    if (loan.employee.userId || loan.requestedById) {
      await this.notifications.createNotification(
        loan.employee.userId || loan.requestedById,
        {
          title: 'Avance / Prêt approuvé',
          message: `Votre demande de ${Number(loan.amount).toLocaleString('fr-FR')} FCFA a été approuvée et attend son décaissement.`,
          type: NotificationType.ADVANCE_DECISION,
          data: { advanceLoanId: id, status: 'APPROVED' },
        },
      );
    }

    return updated;
  }

  async reject(id: string, rejectionReason: string, deciderId: string) {
    const loan = await this.findOne(id);
    if (loan.status !== AdvanceLoanStatus.REQUESTED) {
      throw new ConflictException('Cette demande n’est plus en attente.');
    }
    const updated = await this.prisma.salaryAdvanceLoan.update({
      where: { id },
      data: {
        status: AdvanceLoanStatus.REJECTED,
        rejectionReason: rejectionReason.trim(),
        rejectedById: deciderId,
        rejectedAt: new Date(),
      },
    });

    if (loan.employee.userId || loan.requestedById) {
      await this.notifications.createNotification(
        loan.employee.userId || loan.requestedById,
        {
          title: 'Avance / Prêt refusé',
          message: `Votre demande a été refusée : ${rejectionReason}`,
          type: NotificationType.ADVANCE_DECISION,
          data: { advanceLoanId: id, status: 'REJECTED' },
        },
      );
    }

    return updated;
  }

  async disburse(id: string, dto: DisburseAdvanceLoanDto, userId: string) {
    const loan = await this.findOne(id);
    if (loan.status !== AdvanceLoanStatus.APPROVED) {
      throw new ConflictException(
        'La demande doit être approuvée avant le décaissement.',
      );
    }
    assertNotOwnRequest(loan, userId);

    const amount = Number(loan.amount);
    const empName = `${loan.employee.firstName} ${loan.employee.lastName}`;

    const result = await this.prisma.$transaction(async (tx) => {
      // Réclamation atomique : un second décaissement concurrent échoue ici.
      const claim = await tx.salaryAdvanceLoan.updateMany({
        where: { id: loan.id, status: AdvanceLoanStatus.APPROVED },
        data: { status: AdvanceLoanStatus.DISBURSED },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Cette demande a déjà été décaissée.');
      }
      const treasury = await tx.treasuryAccount.findUnique({
        where: { id: dto.treasuryAccountId },
      });
      if (!treasury || treasury.subsidiaryId !== loan.subsidiaryId) {
        throw new NotFoundException('Compte de trésorerie introuvable.');
      }

      if (treasury.accountType === AccountType.EXPENSE_BOX) {
        const sub = await tx.subsidiary.findUnique({
          where: { id: loan.subsidiaryId },
          select: { expenseBoxUnitLimit: true },
        });
        const limit =
          sub?.expenseBoxUnitLimit != null
            ? Number(sub.expenseBoxUnitLimit)
            : null;
        if (limit !== null && amount > limit) {
          throw new BadRequestException(
            `Montant supérieur au plafond Caisse Dépense (${limit.toLocaleString('fr-FR')} FCFA). Utilisez Coffre-fort ou Banque.`,
          );
        }
      }

      const debit = await tx.treasuryAccount.updateMany({
        where: { id: treasury.id, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });
      if (debit.count !== 1) {
        throw new BadRequestException(
          `Solde insuffisant dans "${treasury.accountName}".`,
        );
      }
      const { balance: afterBalance } =
        await tx.treasuryAccount.findUniqueOrThrow({
          where: { id: treasury.id },
          select: { balance: true },
        });

      const txRecord = await tx.financialTransaction.create({
        data: {
          transactionDate: new Date(),
          description: `${loan.type === AdvanceLoanType.SALARY_ADVANCE ? 'Avance salaire' : 'Prêt employé'} — ${empName}`,
          amount,
          subsidiaryId: loan.subsidiaryId,
          financialTransactionType: TransactionType.DEPENSE,
          treasuryAccountId: treasury.id,
          sourceAccountId: treasury.id,
          status: TransactionStatus.VALIDE,
          treasuryType:
            treasury.accountType === AccountType.BANQUE
              ? TreasuryTransactionType.SALARY_PAYMENT
              : TreasuryTransactionType.OTHER_EXPENSE,
          reference:
            dto.reference?.trim() || `ADV-${loan.id.slice(-8).toUpperCase()}`,
          relatedDocumentId: loan.id,
          createdByUserId: userId,
          approvedByUserId: userId,
          approvedAt: new Date(),
          balanceBeforeSource: treasury.balance,
          balanceAfterSource: afterBalance,
        },
      });

      // Générer l'échéancier des mensualités retenues sur les bulletins
      const n = Math.max(1, loan.installmentsCount);
      const baseInstallment = Math.floor((amount * 100) / n) / 100;
      let distributed = 0;
      for (let i = 0; i < n; i++) {
        const dueAmount =
          i === n - 1
            ? Math.round((amount - distributed) * 100) / 100
            : baseInstallment;
        distributed = Math.round((distributed + dueAmount) * 100) / 100;
        await tx.loanInstallment.create({
          data: {
            id: `INST-${randomUUID()}`,
            advanceLoanId: loan.id,
            installmentNo: i + 1,
            dueMonth: addMonths(loan.startPeriod, i),
            amount: dueAmount,
            status: InstallmentStatus.PENDING,
          },
        });
      }

      const updatedLoan = await tx.salaryAdvanceLoan.update({
        where: { id: loan.id },
        data: {
          status: AdvanceLoanStatus.REPAYING,
          treasuryAccountId: treasury.id,
          financialTransactionId: txRecord.id,
          disbursedById: userId,
          disbursedAt: new Date(),
        },
        include: { installments: { orderBy: { installmentNo: 'asc' } } },
      });

      await this.outbox.enqueue(tx, {
        eventType: 'SALARY_ADVANCE_DISBURSEMENT',
        subsidiaryId: loan.subsidiaryId,
        payload: {
          userId,
          operationDate: new Date().toISOString(),
          amount,
          description: `${loan.type === AdvanceLoanType.SALARY_ADVANCE ? 'Avance salaire' : 'Prêt employé'} — ${empName}`,
          sourceId: loan.id,
          treasuryAccountId: treasury.id,
          accountType: treasury.accountType,
        },
      });

      return updatedLoan;
    });

    if (loan.employee.userId || loan.requestedById) {
      await this.notifications.createNotification(
        loan.employee.userId || loan.requestedById,
        {
          title: 'Avance / Prêt décaissé',
          message: `Le versement de ${amount.toLocaleString('fr-FR')} FCFA a été effectué. L’échéancier démarrera sur la paie ${loan.startPeriod}.`,
          type: NotificationType.ADVANCE_DECISION,
          data: { advanceLoanId: id, status: 'REPAYING' },
        },
      );
    }

    return result;
  }

  async cancel(id: string, userId: string) {
    const loan = await this.findOne(id);
    if (loan.status !== AdvanceLoanStatus.REQUESTED) {
      throw new ConflictException(
        'Seule une demande non approuvée peut être annulée.',
      );
    }
    if (loan.requestedById !== userId && loan.employee.userId !== userId) {
      throw new ForbiddenException(
        'Vous ne pouvez annuler que vos propres demandes.',
      );
    }
    return this.prisma.salaryAdvanceLoan.update({
      where: { id },
      data: { status: AdvanceLoanStatus.CANCELLED },
    });
  }
}
