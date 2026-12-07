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
  InstallmentStatus,
  NotificationType,
  PayrollBatchStatus,
  PayrollStatus,
  Prisma,
  TransactionStatus,
  TransactionType,
  TreasuryTransactionType,
  UserRole,
} from '@prisma/client';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { AccountingOutboxService } from 'src/accounting/outbox/accounting-outbox.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { CameroonPayrollCalculatorService } from './cameroonpayrollcalculator.service';
import { PayrollBonusAndChargeService } from './payroll-bonus-and-charge.service';
import {
  CreatePayrollBatchDto,
  UpdatePayrollVariablesDto,
} from './dto/payroll-workflow.dto';

@Injectable()
export class PayrollWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: CameroonPayrollCalculatorService,
    private readonly outbox: AccountingOutboxService,
    private readonly notifications: NotificationsService,
    private readonly chargesService: PayrollBonusAndChargeService,
  ) {}

  async findMyPayrolls(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!employee) return [];
    return this.prisma.payrollRecord.findMany({
      where: { employeeId: employee.id },
      include: {
        subsidiary: { select: { id: true, subsidiaryName: true } },
        paymentBatch: {
          select: {
            id: true,
            reference: true,
            paymentMethod: true,
            paidAt: true,
          },
        },
      },
      orderBy: { payrollPeriod: 'desc' },
    });
  }

  /**
   * Étape 1 : ajuster les variables d'une fiche DRAFT/PENDING avant validation DAF.
   */
  async updateVariables(id: string, dto: UpdatePayrollVariablesDto) {
    const record = await this.prisma.payrollRecord.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!record) {
      throw new NotFoundException(`Fiche de paie ${id} introuvable.`);
    }
    const editable: PayrollStatus[] = [
      PayrollStatus.DRAFT,
      PayrollStatus.PENDING,
    ];
    if (!editable.includes(record.status)) {
      throw new ConflictException(
        'Les variables ne sont modifiables qu’en phase de préparation (Brouillon).',
      );
    }

    const payrollConfig = await this.prisma.payrollConfiguration.findUnique({
      where: { subsidiaryId: record.subsidiaryId },
    });

    const bonus = dto.bonus ?? Number(record.bonus);
    const allowances = dto.allowances ?? Number(record.allowances);
    const overtime = dto.overtime ?? Number(record.overtime);
    const otherEarnings = dto.otherEarnings ?? Number(record.otherEarnings);
    const overtimeHours = dto.overtimeHours ?? Number(record.overtimeHours);
    const isAbsenceDeducted = dto.isAbsenceDeducted ?? record.isAbsenceDeducted;
    const absenceDeduction = isAbsenceDeducted
      ? Number(record.absenceDeduction)
      : 0;
    const advanceDeduction = Number(record.advanceDeduction);

    const extraDeductions =
      dto.otherDeductions ??
      Math.round((absenceDeduction + advanceDeduction) * 100) / 100;

    const riskGroup: 'A' | 'B' | 'C' =
      record.employee.categoryCodeCNPS === 'A'
        ? 'A'
        : record.employee.categoryCodeCNPS === 'C'
          ? 'C'
          : 'B';

    const calc = this.calculator.calculate({
      baseSalary: Number(record.baseSalary),
      bonus,
      allowances,
      overtime,
      otherTaxable: otherEarnings,
      riskGroup,
      applyCfc: true,
      applyFne: true,
      payrollConfig: payrollConfig
        ? {
            cnpsEmployeeRate: Number(payrollConfig.cnpsEmployeeRate),
            cnpsEmployerRate: Number(payrollConfig.cnpsEmployerRate),
            cfcEmployeeRate: Number(payrollConfig.cfcEmployeeRate),
            cfcEmployerRate: Number(payrollConfig.cfcEmployerRate),
            fneRate: Number(payrollConfig.fneRate),
            cnpsCap: Number(payrollConfig.cnpsCap),
            professionalExpenseRate: Number(
              payrollConfig.professionalExpenseRate,
            ),
            fixedAbatementAnnual: Number(payrollConfig.fixedAbatementAnnual),
            riskGroupARate: Number(payrollConfig.riskGroupARate),
            riskGroupBRate: Number(payrollConfig.riskGroupBRate),
            riskGroupCRate: Number(payrollConfig.riskGroupCRate),
          }
        : undefined,
    });

    const totalDeductions =
      Math.round((calc.totalDeductions + extraDeductions) * 100) / 100;
    const netSalary = Math.max(
      0,
      Math.round((calc.grossSalary - totalDeductions) * 100) / 100,
    );

    const details = [
      ...calc.deductionsDetail,
      ...(absenceDeduction > 0
        ? [
            {
              label: `Retenue absences injustifiées (${record.unjustifiedAbsenceDays} j)`,
              amount: absenceDeduction,
              type: 'ABSENCE_DEDUCTION',
            },
          ]
        : []),
      ...(advanceDeduction > 0
        ? [
            {
              label: 'Retenue avances / prêts employés',
              amount: advanceDeduction,
              type: 'ADVANCE_LOAN',
            },
          ]
        : []),
    ];

    return this.prisma.payrollRecord.update({
      where: { id },
      data: {
        bonus,
        allowances,
        overtime,
        overtimeHours,
        otherEarnings,
        grossSalary: calc.grossSalary,
        cnpsEmployee: calc.cnpsEmployee,
        cfcEmployee: calc.cfcEmployee,
        irpp: calc.irpp,
        cac: calc.cac,
        isAbsenceDeducted,
        otherDeductions: extraDeductions,
        deductions: totalDeductions,
        netSalary,
        cnpsEmployer:
          calc.cnpsEmployerPension +
          calc.cnpsFamilyBenefits +
          calc.cnpsAccidentRisk,
        cfcEmployer: calc.cfcEmployer,
        fne: calc.fne,
        totalEmployerCost: calc.totalEmployerCost,
        deductionsDetail: details as Prisma.InputJsonValue,
        ...(dto.notes !== undefined && { notes: dto.notes }),
      },
    });
  }

  /**
   * Étape 1 -> 2 notification : soumettre la période au DAF pour validation budgétaire.
   */
  async submitPeriod(
    subsidiaryId: string,
    period: string,
    userId: string,
    recordIds?: string[],
  ) {
    const updated = await this.prisma.payrollRecord.updateMany({
      where: {
        subsidiaryId,
        payrollPeriod: period,
        status: { in: [PayrollStatus.DRAFT, PayrollStatus.PENDING] },
        ...(recordIds?.length ? { id: { in: recordIds } } : {}),
      },
      data: {
        submittedById: userId,
        submittedAt: new Date(),
      },
    });
    if (updated.count === 0) {
      throw new BadRequestException(
        `Aucune fiche en préparation pour ${period}.`,
      );
    }

    const validators = await this.prisma.user.findMany({
      where: {
        subsidiaryId,
        OR: [
          {
            userRole: {
              in: [UserRole.FINANCIAL_DIRECTOR, UserRole.ADMIN],
            },
          },
          {
            roles: {
              hasSome: [UserRole.FINANCIAL_DIRECTOR, UserRole.ADMIN],
            },
          },
        ],
      },
      select: { id: true },
    });
    for (const u of validators) {
      await this.notifications.createNotification(u.id, {
        title: `Paie ${period} soumise pour validation`,
        message: `${updated.count} fiche(s) de paie de ${period} attendent la validation budgétaire DAF.`,
        type: NotificationType.PAYROLL_SUBMITTED,
        data: { period, subsidiaryId, count: updated.count },
        targetRole: UserRole.FINANCIAL_DIRECTOR,
      });
    }

    return { submittedCount: updated.count, period };
  }

  /**
   * Étape 2 : Validation budgétaire DAF / Direction (DRAFT/PENDING → VALIDATED).
   */
  async validatePeriod(
    subsidiaryId: string,
    period: string,
    userId: string,
    recordIds?: string[],
  ) {
    const records = await this.prisma.payrollRecord.findMany({
      where: {
        subsidiaryId,
        payrollPeriod: period,
        status: { in: [PayrollStatus.DRAFT, PayrollStatus.PENDING] },
        ...(recordIds?.length ? { id: { in: recordIds } } : {}),
      },
      select: { id: true, netSalary: true, totalEmployerCost: true },
    });
    if (records.length === 0) {
      throw new BadRequestException(
        `Aucune fiche en attente de validation budgétaire pour ${period}.`,
      );
    }

    await this.prisma.payrollRecord.updateMany({
      where: { id: { in: records.map((r) => r.id) } },
      data: {
        status: PayrollStatus.VALIDATED,
        validatedById: userId,
        validatedAt: new Date(),
      },
    });

    // Accumuler automatiquement toutes les dettes CNPS/IRPP/CAC/CFC/FNE du mois
    await this.chargesService.accumulateEmployerCharges(subsidiaryId, period);

    const hrUsers = await this.prisma.user.findMany({
      where: {
        subsidiaryId,
        OR: [
          { userRole: UserRole.HR_MANAGER },
          { roles: { has: UserRole.HR_MANAGER } },
        ],
      },
      select: { id: true },
    });
    for (const u of hrUsers) {
      await this.notifications.createNotification(u.id, {
        title: `Budget paie ${period} validé`,
        message: `${records.length} fiche(s) validée(s) et prêtes pour mise en paiement.`,
        type: NotificationType.PAYROLL_VALIDATED,
        data: { period, subsidiaryId },
        targetRole: UserRole.HR_MANAGER,
      });
    }

    return {
      validatedCount: records.length,
      totalNet: records.reduce((s, r) => s + Number(r.netSalary), 0),
      totalEmployerCost: records.reduce(
        (s, r) => s + Number(r.totalEmployerCost),
        0,
      ),
    };
  }

  /** Filiale d'un lot, pour le contrôle d'accès du contrôleur. */
  async getBatchSubsidiaryId(batchId: string): Promise<string> {
    const batch = await this.prisma.payrollPaymentBatch.findUnique({
      where: { id: batchId },
      select: { subsidiaryId: true },
    });
    if (!batch) throw new NotFoundException('Lot de paiement introuvable.');
    return batch.subsidiaryId;
  }

  async listBatches(subsidiaryId?: string, period?: string) {
    return this.prisma.payrollPaymentBatch.findMany({
      where: {
        ...(subsidiaryId ? { subsidiaryId } : {}),
        ...(period ? { payrollPeriod: period } : {}),
      },
      include: {
        treasuryAccount: {
          select: { id: true, accountName: true, accountType: true },
        },
        subsidiary: { select: { id: true, subsidiaryName: true } },
        _count: { select: { payrollRecords: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Étape 3 : Paiement réel par lots (groupé par canal BANK_TRANSFER / CHECK / CASH).
   * - Pour DAF / SUPER_ADMIN : exécute immédiatement (ou passe Maker-Checker si créé par HR_MANAGER).
   */
  async createPaymentBatch(
    subsidiaryId: string,
    dto: CreatePayrollBatchDto,
    user: { id: string; activeRole?: UserRole; userRole?: UserRole },
  ) {
    const treasury = await this.prisma.treasuryAccount.findUnique({
      where: { id: dto.treasuryAccountId },
    });
    if (!treasury || treasury.subsidiaryId !== subsidiaryId) {
      throw new NotFoundException('Compte de trésorerie introuvable.');
    }

    const role = user.activeRole ?? user.userRole;
    const isFinanceOrSuper =
      role === UserRole.FINANCIAL_DIRECTOR || role === UserRole.SUPER_ADMIN;

    const candidates = await this.prisma.payrollRecord.findMany({
      where: {
        subsidiaryId,
        payrollPeriod: dto.period,
        status: PayrollStatus.VALIDATED,
        ...(dto.recordIds?.length
          ? { id: { in: dto.recordIds } }
          : {
              OR: [
                { paymentMethod: dto.paymentMethod },
                { employee: { paymentMethod: dto.paymentMethod } },
              ],
            }),
      },
      include: {
        employee: { select: { userId: true } },
      },
    });

    if (candidates.length === 0) {
      throw new BadRequestException(
        `Aucune fiche VALIDÉE trouvée pour ${dto.period} (${dto.paymentMethod}).`,
      );
    }

    const totalAmount =
      Math.round(
        candidates.reduce((s, r) => s + Number(r.netSalary), 0) * 100,
      ) / 100;

    if (Number(treasury.balance) < totalAmount) {
      throw new BadRequestException(
        `Solde insuffisant sur "${treasury.accountName}" (${Number(treasury.balance).toLocaleString('fr-FR')} < ${totalAmount.toLocaleString('fr-FR')} FCFA).`,
      );
    }

    const batchId = `PRB-${randomUUID()}`;
    const ref = `PAIE-${dto.period.replace('-', '')}-${dto.paymentMethod.slice(0, 3)}-${batchId.slice(-6).toUpperCase()}`;

    // Maker-Checker: si initié par HR_MANAGER/ADMIN sur Banque/Coffre -> PENDING_MAKER_CHECKER ; si DAF/SUPER_ADMIN -> exécution immédiate
    const executeNow = isFinanceOrSuper;

    const batch = await this.prisma.$transaction(async (tx) => {
      const createdBatch = await tx.payrollPaymentBatch.create({
        data: {
          id: batchId,
          reference: ref,
          subsidiaryId,
          payrollPeriod: dto.period,
          paymentMethod: dto.paymentMethod,
          treasuryAccountId: treasury.id,
          totalAmount,
          recordsCount: candidates.length,
          // Toujours créé en attente : finalizeBatchSettlement le « réclame »
          // atomiquement, ce qui interdit tout double décaissement.
          status: PayrollBatchStatus.PENDING_MAKER_CHECKER,
          createdById: user.id,
          notes: dto.notes ?? null,
        },
      });

      // Réservation gardée : une fiche déjà prise par un lot concurrent fait échouer celui-ci.
      const claimed = await tx.payrollRecord.updateMany({
        where: {
          id: { in: candidates.map((c) => c.id) },
          status: PayrollStatus.VALIDATED,
          paymentBatchId: null,
        },
        data: {
          paymentBatchId: createdBatch.id,
          paymentMethod: dto.paymentMethod,
          status: executeNow ? PayrollStatus.PAID : PayrollStatus.IN_PAYMENT,
          ...(executeNow && {
            paidById: user.id,
            paymentDate: new Date(),
          }),
        },
      });
      if (claimed.count !== candidates.length) {
        throw new ConflictException(
          'Des fiches de ce lot viennent d’être mises en paiement ailleurs. Rechargez puis recommencez.',
        );
      }

      if (executeNow) {
        await this.finalizeBatchSettlement(tx, createdBatch.id, user.id);
      }

      return tx.payrollPaymentBatch.findUniqueOrThrow({
        where: { id: createdBatch.id },
        include: {
          treasuryAccount: { select: { id: true, accountName: true } },
          _count: { select: { payrollRecords: true } },
        },
      });
    });

    if (executeNow) {
      await this.notifyEmployeesPaid(candidates, dto.period);
    }

    return batch;
  }

  /**
   * Validation Maker-Checker d'un lot en attente (`PENDING_MAKER_CHECKER → PAID`).
   */
  async approvePaymentBatch(batchId: string, approverId: string) {
    const batch = await this.prisma.payrollPaymentBatch.findUnique({
      where: { id: batchId },
      include: {
        payrollRecords: {
          include: { employee: { select: { userId: true } } },
        },
      },
    });
    if (!batch) {
      throw new NotFoundException('Lot de paiement introuvable.');
    }
    if (batch.status !== PayrollBatchStatus.PENDING_MAKER_CHECKER) {
      throw new ConflictException(
        'Ce lot n’est plus en attente de validation.',
      );
    }
    if (batch.createdById === approverId) {
      throw new ForbiddenException(
        'Principe Maker-Checker : le validateur doit être distinct de l’initiateur du lot.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.payrollRecord.updateMany({
        where: { paymentBatchId: batch.id },
        data: {
          status: PayrollStatus.PAID,
          paidById: approverId,
          paymentDate: new Date(),
        },
      });
      await this.finalizeBatchSettlement(tx, batch.id, approverId);
      return tx.payrollPaymentBatch.findUniqueOrThrow({
        where: { id: batch.id },
        include: {
          treasuryAccount: { select: { id: true, accountName: true } },
          _count: { select: { payrollRecords: true } },
        },
      });
    });

    await this.notifyEmployeesPaid(batch.payrollRecords, batch.payrollPeriod);
    return updated;
  }

  private async finalizeBatchSettlement(
    tx: Prisma.TransactionClient,
    batchId: string,
    actorId: string,
  ) {
    const batch = await tx.payrollPaymentBatch.findUniqueOrThrow({
      where: { id: batchId },
      include: {
        treasuryAccount: true,
        payrollRecords: true,
      },
    });
    const totalAmount = Number(batch.totalAmount);

    const claim = await tx.payrollPaymentBatch.updateMany({
      where: {
        id: batch.id,
        status: PayrollBatchStatus.PENDING_MAKER_CHECKER,
      },
      data: { status: PayrollBatchStatus.PAID },
    });
    if (claim.count !== 1) {
      throw new ConflictException('Ce lot a déjà été réglé.');
    }

    const debit = await tx.treasuryAccount.updateMany({
      where: { id: batch.treasuryAccountId, balance: { gte: totalAmount } },
      data: { balance: { decrement: totalAmount } },
    });
    if (debit.count !== 1) {
      throw new BadRequestException(
        `Solde insuffisant sur "${batch.treasuryAccount.accountName}".`,
      );
    }
    const { balance: afterBalance } =
      await tx.treasuryAccount.findUniqueOrThrow({
        where: { id: batch.treasuryAccountId },
        select: { balance: true },
      });

    const treasuryType = TreasuryTransactionType.SALARY_PAYMENT;

    const ft = await tx.financialTransaction.create({
      data: {
        transactionDate: new Date(),
        description: `Paiement lot paie ${batch.payrollPeriod} (${batch.reference}) — ${batch.recordsCount} salarié(s)`,
        amount: totalAmount,
        subsidiaryId: batch.subsidiaryId,
        financialTransactionType: TransactionType.DEPENSE,
        treasuryAccountId: batch.treasuryAccountId,
        sourceAccountId: batch.treasuryAccountId,
        status: TransactionStatus.VALIDE,
        treasuryType,
        reference: batch.reference,
        relatedDocumentId: batch.id,
        createdByUserId: batch.createdById,
        approvedByUserId: actorId,
        approvedAt: new Date(),
        balanceBeforeSource: batch.treasuryAccount.balance,
        balanceAfterSource: afterBalance,
      },
    });

    await tx.payrollPaymentBatch.update({
      where: { id: batch.id },
      data: {
        status: PayrollBatchStatus.PAID,
        approvedById: actorId,
        paidAt: new Date(),
        financialTransactionId: ft.id,
      },
    });

    // Comptabiliser l'engagement de chaque fiche non encore engagée + la sortie trésorerie du lot
    for (const rec of batch.payrollRecords) {
      await this.outbox.enqueue(tx, {
        eventType: 'PAYROLL_ENTRY',
        subsidiaryId: batch.subsidiaryId,
        payload: {
          userId: actorId,
          operationDate: new Date().toISOString(),
          amount: Number(rec.grossSalary),
          description: `Engagement paie ${rec.payrollPeriod} - ${rec.employeeName}`,
          sourceId: rec.id,
        },
      });
    }

    await this.outbox.enqueue(tx, {
      eventType: 'PAYROLL_BATCH_PAYMENT',
      subsidiaryId: batch.subsidiaryId,
      payload: {
        userId: actorId,
        operationDate: new Date().toISOString(),
        amount: totalAmount,
        description: `Règlement paie ${batch.payrollPeriod} (${batch.reference})`,
        sourceId: batch.id,
        treasuryAccountId: batch.treasuryAccountId,
        accountType: batch.treasuryAccount.accountType ?? AccountType.BANQUE,
      },
    });

    // Solder les échéances d'avances / prêts attachées à ces fiches
    const recordIds = batch.payrollRecords.map((r) => r.id);
    const installments = await tx.loanInstallment.findMany({
      where: {
        payrollRecordId: { in: recordIds },
        status: InstallmentStatus.PENDING,
      },
    });
    for (const inst of installments) {
      await tx.loanInstallment.update({
        where: { id: inst.id },
        data: { status: InstallmentStatus.DEDUCTED, deductedAt: new Date() },
      });
      const updatedLoan = await tx.salaryAdvanceLoan.update({
        where: { id: inst.advanceLoanId },
        data: {
          remainingAmount: { decrement: Number(inst.amount) },
        },
      });
      if (Number(updatedLoan.remainingAmount) <= 0.01) {
        await tx.salaryAdvanceLoan.update({
          where: { id: updatedLoan.id },
          data: { remainingAmount: 0, status: AdvanceLoanStatus.COMPLETED },
        });
      }
    }
  }

  private async notifyEmployeesPaid(
    records: Array<{ id: string; employee?: { userId?: string | null } }>,
    period: string,
  ) {
    for (const rec of records) {
      if (rec.employee?.userId) {
        await this.notifications.createNotification(rec.employee.userId, {
          title: `Salaire ${period} réglé — Émargement requis`,
          message: `Votre salaire de ${period} a été payé. Consultez et signez votre bulletin de paie.`,
          type: NotificationType.PAYROLL_PAID_TO_SIGN,
          data: { payrollRecordId: rec.id, period },
        });
      }
    }
  }
}
