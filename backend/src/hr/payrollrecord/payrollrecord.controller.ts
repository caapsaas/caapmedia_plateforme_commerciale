import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  Delete,
  UseGuards,
  Request,
  Res,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { PayrollRecordService } from './payrollrecord.service';
import { PayrollBonusAndChargeService } from './payroll-bonus-and-charge.service';
import { PayrollCumulativeService } from './payroll-cumulative.service';
import { CameroonPayrollCalculatorService } from './cameroonpayrollcalculator.service';
import { PayrollWorkflowService } from './payroll-workflow.service';
import { PayslipPdfService } from './payslip-pdf.service';
import { PayrollTransferOrderPdfService } from './payroll-transfer-order-pdf.service';
import {
  CreatePayrollBatchDto,
  PeriodActionDto,
  UpdatePayrollVariablesDto,
} from './dto/payroll-workflow.dto';
import {
  CreatePayrollRecordDto,
  UpdatePayrollRecordDto,
} from './dto/payrollrecord.dto';
import {
  GenerateThirteenthMonthDto,
  ApproveBonusDto,
  RecordBonusPaymentDto,
  CancelBonusDto,
  AccumulateChargesDto,
  RecordChargePaymentDto,
  CreateSalaryChargeDto,
} from './dto/payroll-bonus-and-charge.dto';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import { RoleGuard } from '../../common/auth/role/role.guard';
import {
  AuthenticatedOnly,
  Roles,
} from '../../common/auth/role/role.decorator';
import {
  resolveScopeContext,
  resolveEffectiveSubsidiaryId,
  assertSubsidiaryAccess,
} from '../../common/utils/subsidiary-scope';
import { PaginationQueryDto } from '../../common/pagination/dto/pagination-query.dto';

@Controller('hr/payroll-records')
@UseGuards(JwtAuthGuard, RoleGuard)
export class PayrollRecordController {
  constructor(
    private readonly payrollRecordService: PayrollRecordService,
    private readonly bonusAndChargeService: PayrollBonusAndChargeService,
    private readonly cumulativeService: PayrollCumulativeService,
    private readonly calculator: CameroonPayrollCalculatorService,
    private readonly workflowService: PayrollWorkflowService,
    private readonly payslipPdf: PayslipPdfService,
    private readonly transferOrderPdf: PayrollTransferOrderPdfService,
  ) {}

  // ============================================================
  // CRÉATION
  // ============================================================

  /**
   * Créer une fiche de paie manuellement
   * POST /hr/payroll-records
   */
  @Post()
  @Roles('HR_MANAGER', 'ADMIN')
  create(@Body() dto: CreatePayrollRecordDto, @Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId =
      resolveEffectiveSubsidiaryId(
        ctx,
        (dto as { subsidiaryId?: string }).subsidiaryId,
      ) ?? ctx.subsidiaryId;

    return this.payrollRecordService.create(dto, dto.employeeId, subsidiaryId);
  }

  // ============================================================
  // LECTURE
  // ============================================================

  /**
   * Liste toutes les fiches de paie de la filiale de l'utilisateur
   * GET /hr/payroll-records
   */
  @Get()
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  findAll(@Request() req: any, @Query() query: any) {
    const paginationQuery = new PaginationQueryDto();
    paginationQuery.page = query.page ? Number(query.page) : 1;
    paginationQuery.limit = query.limit ? Number(query.limit) : 10;
    paginationQuery.search = query.search;

    const ctx = resolveScopeContext(req.user);
    const targetSubsidiaryId = resolveEffectiveSubsidiaryId(
      ctx,
      query.subsidiaryId,
    );

    return this.payrollRecordService.findAll(
      targetSubsidiaryId,
      paginationQuery,
    );
  }

  /**
   * Vue globale : toutes les fiches de paie de toutes les filiales (SUPER_ADMIN uniquement)
   * GET /hr/payroll-records/global
   */
  @Get('global')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles('SUPER_ADMIN')
  findAllGlobal(@Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    if (!ctx.hasGlobalScope) {
      throw new ForbiddenException('Accès réservé au SUPER_ADMIN');
    }

    return this.payrollRecordService.findAllGlobal();
  }

  /**
   * Récupérer les fiches de paie d'une période précise
   * GET /hr/payroll-records/by-period?period=2026-07
   */
  @Get('by-period')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  findByPeriod(
    @Query('period') period: string,
    @Request() req: any,
    @Query('subsidiaryId') subsidiaryIdFilter?: string,
  ) {
    const ctx = resolveScopeContext(req.user);
    const targetSubsidiaryId = resolveEffectiveSubsidiaryId(
      ctx,
      subsidiaryIdFilter,
    );

    return this.payrollRecordService.findByPeriod(targetSubsidiaryId, period);
  }

  /**
   * Récupérer l'historique de paie d'un employé
   * GET /hr/payroll-records/by-employee/:employeeId
   */
  @Get('by-employee/:employeeId')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async findByEmployee(
    @Param('employeeId') employeeId: string,
    @Request() req: any,
  ) {
    // Pas de ParseUUIDPipe : les IDs du projet ne sont pas des UUID
    const employee =
      await this.payrollRecordService.findEmployeeForScope(employeeId);
    assertSubsidiaryAccess(
      employee.subsidiaryId,
      resolveScopeContext(req.user),
    );
    return this.payrollRecordService.findByEmployee(
      employeeId,
      employee.subsidiaryId,
    );
  }

  /** GET /hr/payroll-records/payment-summary?month=YYYY-MM */
  @Get('payment-summary')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR', 'SUPER_ADMIN')
  async getPaymentSummary(
    @Query('month') month: string,
    @Request() req: any,
    @Query('subsidiaryId') subsidiaryIdFilter?: string,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx, subsidiaryIdFilter);
    return this.bonusAndChargeService.getPaymentSummary(subsidiaryId, month);
  }

  /**
   * Mes bulletins de paie (self-service employé)
   * GET /hr/payroll-records/my
   */
  @Get('my')
  @AuthenticatedOnly()
  findMy(@Request() req: any) {
    return this.workflowService.findMyPayrolls(req.user.id);
  }

  /**
   * Lister les lots de paiement de paie
   * GET /hr/payroll-records/batches
   */
  @Get('batches')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  listBatches(
    @Request() req: any,
    @Query('period') period?: string,
    @Query('subsidiaryId') subsidiaryIdFilter?: string,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx, subsidiaryIdFilter);
    return this.workflowService.listBatches(subsidiaryId, period);
  }

  /**
   * Télécharger l'ordre de virement / paiement groupé en PDF
   * GET /hr/payroll-records/batches/:batchId/transfer-order-pdf
   */
  @Get('batches/:batchId/transfer-order-pdf')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async downloadBatchOrderPdf(
    @Param('batchId') batchId: string,
    @Request() req: any,
    @Res() res: Response,
  ) {
    assertSubsidiaryAccess(
      await this.workflowService.getBatchSubsidiaryId(batchId),
      resolveScopeContext(req.user),
    );
    const pdf = await this.transferOrderPdf.renderBatchOrder(batchId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ordre-virement-paie-${batchId}.pdf"`,
    );
    res.send(pdf);
  }

  /**
   * Télécharger le bulletin de paie officiel PDF (RH/DAF/Admin ou salarié propriétaire)
   * GET /hr/payroll-records/:id/pdf
   */
  @Get(':id/pdf')
  @AuthenticatedOnly()
  async downloadPayslipPdf(
    @Param('id') id: string,
    @Request() req: any,
    @Res() res: Response,
  ) {
    const record = await this.payrollRecordService.findOne(id);
    const myPayrolls = await this.workflowService.findMyPayrolls(req.user.id);
    const isOwner = myPayrolls.some((p) => p.id === id);
    if (!isOwner) {
      const ctx = resolveScopeContext(req.user);
      const role = req.user?.activeRole ?? req.user?.userRole;
      if (
        !['HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR', 'SUPER_ADMIN'].includes(
          role,
        )
      ) {
        throw new ForbiddenException(
          'Vous ne pouvez télécharger que votre propre bulletin.',
        );
      }
      assertSubsidiaryAccess(record.subsidiaryId, ctx);
    }
    const pdf = await this.payslipPdf.renderPayslip(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="bulletin-${record.payrollPeriod}-${record.id.slice(-6)}.pdf"`,
    );
    res.send(pdf);
  }

  /**
   * Récupérer une fiche de paie par ID
   * GET /hr/payroll-records/:id
   */
  @Get(':id')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async findOne(@Param('id') id: string, @Request() req: any) {
    // Pas de ParseUUIDPipe
    const record = await this.payrollRecordService.findOne(id);
    assertSubsidiaryAccess(record.subsidiaryId, resolveScopeContext(req.user));
    return record;
  }

  // ============================================================
  // TRAITEMENT DE PAIE (génération automatique)
  // ============================================================

  /**
   * Générer automatiquement les fiches de paie pour tous les employés actifs
   * POST /hr/payroll-records/process
   */
  @Post('process')
  @Roles('HR_MANAGER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  processPayroll(
    @Body()
    body: {
      period: string;
      subsidiaryId?: string;
      riskGroup?: 'A' | 'B' | 'C';
      applyCfc?: boolean;
      applyFne?: boolean;
      forceRegenerate?: boolean; // Regénérer même si une fiche existe déjà
    },
    @Request() req: any,
  ) {
    const ctx = resolveScopeContext(req.user);
    const targetSubsidiaryId = resolveEffectiveSubsidiaryId(
      ctx,
      body.subsidiaryId,
    );

    return this.payrollRecordService.processPayroll(
      targetSubsidiaryId,
      body.period,
      {
        riskGroup: body.riskGroup,
        applyCfc: body.applyCfc,
        applyFne: body.applyFne,
        forceRegenerate: body.forceRegenerate,
      },
    );
  }

  /**
   * Simuler le calcul de paie d'un employé (sans sauvegarder)
   * POST /hr/payroll-records/simulate
   */
  @Post('simulate')
  @Roles('HR_MANAGER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  simulatePayroll(
    @Body()
    body: {
      employeeId: string;
      bonus?: number;
      allowances?: number;
      overtime?: number;
      riskGroup?: 'A' | 'B' | 'C';
    },
  ) {
    return this.payrollRecordService.simulatePayroll(body.employeeId, {
      bonus: body.bonus,
      allowances: body.allowances,
      overtime: body.overtime,
      riskGroup: body.riskGroup,
    });
  }

  /**
   * Simuler le calcul inverse : net → base (pour formulaire employé)
   * POST /hr/payroll-records/simulate-net-to-gross
   */
  @Post('simulate-net-to-gross')
  @Roles('HR_MANAGER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  simulateNetToGross(
    @Body()
    body: {
      targetNetSalary: number;
      bonus?: number;
      riskGroup?: 'A' | 'B' | 'C';
    },
  ) {
    const result = this.calculator.calculateFromNetSalary({
      targetNetSalary: body.targetNetSalary,
      bonus: body.bonus ?? 0,
      riskGroup: body.riskGroup ?? 'A',
      applyCfc: true,
      applyFne: true,
    });
    return result;
  }

  // ============================================================
  // MISE À JOUR
  // ============================================================

  /**
   * Modifier une fiche de paie (uniquement si non payée)
   * PATCH /hr/payroll-records/:id
   */
  @Patch(':id')
  @Roles('HR_MANAGER', 'ADMIN')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePayrollRecordDto,
    @Request() req: any,
  ) {
    const record = await this.payrollRecordService.findOne(id);
    const ctx = resolveScopeContext(req.user);
    assertSubsidiaryAccess(record.subsidiaryId, ctx);
    return this.payrollRecordService.update(id, dto);
  }

  /**
   * Modifier les variables d'une fiche (Étape 1 Brouillon uniquement)
   * PATCH /hr/payroll-records/:id/variables
   */
  @Patch(':id/variables')
  @Roles('HR_MANAGER', 'ADMIN')
  async updateVariables(
    @Param('id') id: string,
    @Body() dto: UpdatePayrollVariablesDto,
    @Request() req: any,
  ) {
    const record = await this.payrollRecordService.findOne(id);
    assertSubsidiaryAccess(record.subsidiaryId, resolveScopeContext(req.user));
    return this.workflowService.updateVariables(id, dto);
  }

  /**
   * Soumettre la période pour validation budgétaire DAF (Étape 1 → 2)
   * POST /hr/payroll-records/submit-period
   */
  @Post('submit-period')
  @Roles('HR_MANAGER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  submitPeriod(@Body() dto: PeriodActionDto, @Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId =
      resolveEffectiveSubsidiaryId(ctx, dto.subsidiaryId) ?? ctx.subsidiaryId;
    return this.workflowService.submitPeriod(
      subsidiaryId,
      dto.period,
      req.user.id,
      dto.recordIds,
    );
  }

  /**
   * Valider budgétairement une période de paie (Étape 2 DAF / Direction)
   * POST /hr/payroll-records/validate-period
   */
  @Post('validate-period')
  @Roles('FINANCIAL_DIRECTOR', 'ADMIN', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  validatePeriod(@Body() dto: PeriodActionDto, @Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId =
      resolveEffectiveSubsidiaryId(ctx, dto.subsidiaryId) ?? ctx.subsidiaryId;
    return this.workflowService.validatePeriod(
      subsidiaryId,
      dto.period,
      req.user.id,
      dto.recordIds,
    );
  }

  /**
   * Créer / exécuter un paiement par lot (Étape 3 : Banque / Chèque / Espèces)
   * POST /hr/payroll-records/batches
   */
  @Post('batches')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR', 'SUPER_ADMIN')
  createBatch(@Body() dto: CreatePayrollBatchDto, @Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId =
      resolveEffectiveSubsidiaryId(ctx, dto.subsidiaryId) ?? ctx.subsidiaryId;
    return this.workflowService.createPaymentBatch(subsidiaryId, dto, req.user);
  }

  /**
   * Valider (Maker-Checker) un lot de paiement en attente
   * POST /hr/payroll-records/batches/:batchId/approve
   */
  @Post('batches/:batchId/approve')
  @Roles('FINANCIAL_DIRECTOR', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  async approveBatch(@Param('batchId') batchId: string, @Request() req: any) {
    assertSubsidiaryAccess(
      await this.workflowService.getBatchSubsidiaryId(batchId),
      resolveScopeContext(req.user),
    );
    return this.workflowService.approvePaymentBatch(batchId, req.user.id);
  }

  /**
   * Émarger sa propre fiche de paie (Étape 4 self-service employé)
   * PATCH /hr/payroll-records/:id/my-sign
   */
  @Patch(':id/my-sign')
  @AuthenticatedOnly()
  @HttpCode(HttpStatus.OK)
  async signOwnPayrollRecord(
    @Param('id') id: string,
    @Body() body: { signature: string },
    @Request() req: any,
  ) {
    const myPayrolls = await this.workflowService.findMyPayrolls(req.user.id);
    if (!myPayrolls.some((p) => p.id === id)) {
      throw new ForbiddenException(
        'Vous ne pouvez émarger que votre propre bulletin de paie.',
      );
    }
    return this.payrollRecordService.signPayrollRecord(
      id,
      body.signature,
      req.user.id,
    );
  }

  /**
   * Signer / Émarger une fiche de paie
   * PATCH /hr/payroll-records/:id/sign
   */
  @Patch(':id/sign')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  @HttpCode(HttpStatus.OK)
  async signPayrollRecord(
    @Param('id') id: string,
    @Body() body: { signature: string },
    @Request() req: any,
  ) {
    const record = await this.payrollRecordService.findOne(id);
    const ctx = resolveScopeContext(req.user);
    assertSubsidiaryAccess(record.subsidiaryId, ctx);
    return this.payrollRecordService.signPayrollRecord(
      id,
      body.signature,
      req.user?.id,
    );
  }

  // ============================================================
  // BONUS & CHARGES (GESTION UNIFIÉE)
  // ============================================================

  /**
   * Générer le 13e mois pour un employé
   * POST /hr/payroll-records/bonus/thirteenth-month
   */
  @Post('bonus/thirteenth-month')
  @Roles('HR_MANAGER', 'ADMIN')
  async generateThirteenthMonth(
    @Body() dto: GenerateThirteenthMonthDto,
    @Request() req: any,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx);
    return this.bonusAndChargeService.generateThirteenthMonth(
      dto.employeeId,
      dto.month,
      dto.year,
    );
  }

  /**
   * Lister les bonus en attente d'approbation
   * GET /hr/payroll-records/bonus/pending
   */
  @Get('bonus/pending')
  @Roles('HR_MANAGER', 'ADMIN')
  async getPendingBonuses(@Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx);
    return this.bonusAndChargeService.getPendingBonuses(subsidiaryId);
  }

  /**
   * Lister les bonus en attente de paiement
   * GET /hr/payroll-records/bonus/approved
   */
  @Get('bonus/approved')
  @Roles('HR_MANAGER', 'ADMIN')
  async getApprovedBonuses(@Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx);
    return this.bonusAndChargeService.getApprovedBonuses(subsidiaryId);
  }

  /**
   * Approuver un bonus (PENDING → APPROVED)
   * POST /hr/payroll-records/bonus/:bonusId/approve
   */
  @Post('bonus/:bonusId/approve')
  @Roles('HR_MANAGER', 'ADMIN')
  async approveBonus(@Param('bonusId') bonusId: string, @Request() req: any) {
    await this.assertBonusScope(bonusId, req.user);
    return this.bonusAndChargeService.approveBonus(bonusId, req.user.id);
  }

  /**
   * Enregistrer le paiement d'un bonus (APPROVED → PAID)
   * POST /hr/payroll-records/bonus/:bonusId/pay
   */
  @Post('bonus/:bonusId/pay')
  @Roles('HR_MANAGER', 'ADMIN')
  async recordBonusPayment(
    @Param('bonusId') bonusId: string,
    @Body() dto: RecordBonusPaymentDto,
    @Request() req: any,
  ) {
    await this.assertBonusScope(bonusId, req.user);
    return this.bonusAndChargeService.recordBonusPayment(
      bonusId,
      dto.bankTransferId,
      dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
      req.user?.id,
    );
  }

  /**
   * Annuler un bonus
   * POST /hr/payroll-records/bonus/:bonusId/cancel
   */
  @Post('bonus/:bonusId/cancel')
  @Roles('HR_MANAGER', 'ADMIN')
  async cancelBonus(
    @Param('bonusId') bonusId: string,
    @Body() dto: CancelBonusDto,
    @Request() req: any,
  ) {
    await this.assertBonusScope(bonusId, req.user);
    return this.bonusAndChargeService.cancelBonus(bonusId, dto.reason);
  }

  /**
   * Extraire les bonus des fiches de paie et créer des PayrollBonus
   * POST /hr/payroll-records/bonus/extract-from-payroll
   */
  @Post('bonus/extract-from-payroll')
  @Roles('HR_MANAGER', 'ADMIN')
  async extractBonusesFromPayroll(
    @Body() dto: { month: string },
    @Request() req: any,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx);
    return this.bonusAndChargeService.extractBonusesFromPayroll(
      subsidiaryId,
      dto.month,
    );
  }

  /**
   * Accumuler les charges patronales pour un mois
   * POST /hr/payroll-records/charges/accumulate
   */
  @Post('charges/accumulate')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async accumulateCharges(
    @Body() dto: AccumulateChargesDto,
    @Request() req: any,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx, dto.subsidiaryId);
    return this.bonusAndChargeService.accumulateEmployerCharges(
      subsidiaryId,
      dto.month,
    );
  }

  /**
   * Créer une charge de salaire pour un type de paiement spécifique
   * POST /hr/payroll-records/charges/salary
   * Le montant est automatiquement rempli à partir des données accumulées
   */
  @Post('charges/salary')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async createSalaryCharge(
    @Body() dto: CreateSalaryChargeDto,
    @Request() req: any,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx, dto.subsidiaryId);
    return this.bonusAndChargeService.createSalaryCharge(
      subsidiaryId,
      dto.month,
      dto.paymentMethod,
    );
  }

  /**
   * Lister les charges en retard
   * GET /hr/payroll-records/charges/overdue
   */
  @Get('charges/overdue')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async getOverdueCharges(@Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx);
    return this.bonusAndChargeService.getOverdueCharges(subsidiaryId);
  }

  /**
   * Lister les charges dues ce mois-ci
   * GET /hr/payroll-records/charges/due-this-month
   */
  @Get('charges/due-this-month')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async getChargesDueThisMonth(@Request() req: any) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx);
    return this.bonusAndChargeService.getChargesDueThisMonth(subsidiaryId);
  }

  /**
   * Résumé des charges pour une période
   * GET /hr/payroll-records/charges/summary?startMonth=2024-01&endMonth=2024-12
   */
  @Get('charges/summary')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async getChargesSummary(
    @Query('startMonth') startMonth: string,
    @Query('endMonth') endMonth: string,
    @Request() req: any,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx);
    return this.bonusAndChargeService.getChargesSummary(
      subsidiaryId,
      startMonth,
      endMonth,
    );
  }

  /**
   * Enregistrer le paiement d'une charge
   * POST /hr/payroll-records/charges/:chargePaymentId/pay
   */
  @Post('charges/:chargePaymentId/pay')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async recordChargePayment(
    @Param('chargePaymentId') chargePaymentId: string,
    @Body() dto: RecordChargePaymentDto,
    @Request() req: any,
  ) {
    const subsidiaryId =
      await this.bonusAndChargeService.getChargeSubsidiaryId(chargePaymentId);
    assertSubsidiaryAccess(subsidiaryId, resolveScopeContext(req.user));
    return this.bonusAndChargeService.recordChargePayment(
      chargePaymentId,
      dto.bankTransferId,
      dto.paidAmount,
      dto.declarationNumber,
      req.user?.id,
    );
  }

  private async assertBonusScope(bonusId: string, user: any): Promise<void> {
    const subsidiaryId =
      await this.bonusAndChargeService.getBonusSubsidiaryId(bonusId);
    assertSubsidiaryAccess(subsidiaryId, resolveScopeContext(user));
  }

  // ============================================================
  // CUMULS & DÉTAILS DÉDUCTIONS (Phase 3-4)
  // ============================================================

  /**
   * Obtenir le cumul annuel d'un employé
   * GET /hr/payroll-records/cumulative/:employeeId?year=2026
   */
  @Get('cumulative/:employeeId')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async getAnnualCumulative(
    @Param('employeeId') employeeId: string,
    @Query('year') year?: string,
  ) {
    const queryYear = year || new Date().getFullYear().toString();
    return this.cumulativeService.getAnnualCumulative(employeeId, queryYear);
  }

  /**
   * Obtenir les détails de déductions d'une fiche de paie
   * GET /hr/payroll-records/:payrollRecordId/deduction-details
   */
  @Get(':payrollRecordId/deduction-details')
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  async getDeductionDetails(
    @Param('payrollRecordId') payrollRecordId: string,
    @Request() req: any,
  ) {
    // Vérifier l'accès subsidiaire
    const payroll = await this.payrollRecordService.findOne(payrollRecordId);
    const ctx = resolveScopeContext(req.user);
    assertSubsidiaryAccess(payroll.subsidiaryId, ctx);

    return this.cumulativeService.getDeductionDetails(payrollRecordId);
  }

  // ============================================================
  // SUPPRESSION
  // ============================================================

  /**
   * Supprimer une fiche de paie (uniquement si non payée)
   * DELETE /hr/payroll-records/:id
   */
  @Delete(':id')
  @Roles('HR_MANAGER', 'ADMIN')
  async remove(@Param('id') id: string, @Request() req: any) {
    const record = await this.payrollRecordService.findOne(id);
    const ctx = resolveScopeContext(req.user);
    assertSubsidiaryAccess(record.subsidiaryId, ctx);
    return this.payrollRecordService.remove(id);
  }
}
