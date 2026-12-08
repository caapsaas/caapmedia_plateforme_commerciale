import { letterheadFrom } from '../common/pdf/letterhead';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  NotificationType,
  Prisma,
  RaciProjectStatus,
  RaciRole,
  RaciStepStatus,
  RecordSequenceKind,
  UserRole,
} from '@prisma/client';
import { SystemAuditService } from '../common/audit/system-audit.service';
import type { JwtUser } from '../common/auth/jwt/jwt-user.interface';
import { getActiveRole, isSuperAdmin } from '../common/auth/role/role-identity';
import { ID_PREFIXES } from '../common/constants/id-prefixes.const';
import { deriveSubsidiaryCode } from '../common/subsidiaries/subsidiaries/subsidiary-code';
import { nextRecordNumber } from '../common/utils/record-number';
import { generateId } from '../common/utils/generate-id.util';
import { PrismaService } from '../common/utils/prisma/prisma.service';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
  withSubsidiaryScope,
} from '../common/utils/subsidiary-scope';
import { NotificationsService } from '../notifications/notifications.service';
import {
  BulkReassignRaciUserDto,
  CreateRaciMatrixDto,
  CreateRaciProjectDto,
  CreateRaciTemplateDto,
  DecideRaciStepDto,
  DelegateRaciAssignmentDto,
  RaciStepInputDto,
  RespondRaciConsultationDto,
  SubmitRaciDeliverableDto,
  UpdateRaciProjectDto,
  UpdateRaciTemplateDto,
} from './dto/raci.dto';
import { RaciPdfService } from './raci-pdf.service';
import {
  isDelegationActive,
  userHoldsRoleInAssignments,
  validateStepAssignments,
  type RaciStepRuleInput,
} from './raci-rules';

type ActiveLeaveInfo = {
  onLeave: boolean;
  leaveType: string;
  endDate: string;
};

const SUBMITTABLE_STATUSES: RaciStepStatus[] = [
  RaciStepStatus.PENDING,
  RaciStepStatus.IN_PROGRESS,
  RaciStepStatus.REWORK_REQUIRED,
];
const DECIDABLE_STATUSES: RaciStepStatus[] = [
  RaciStepStatus.CONSULTATION_OPEN,
  RaciStepStatus.SUBMITTED_FOR_APPROVAL,
];

@Injectable()
export class RaciService {
  private readonly logger = new Logger(RaciService.name);
  private escalationRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: SystemAuditService,
    private readonly pdfService: RaciPdfService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private readonly userSelect = {
    id: true,
    userName: true,
    email: true,
    userRole: true,
    subsidiaryId: true,
  };

  private readonly matrixInclude = {
    subsidiary: { select: { id: true, subsidiaryName: true, niu: true } },
    template: { select: { id: true, name: true, category: true } },
    project: {
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        dueDate: true,
      },
    },
    order: { select: { id: true, customerName: true, status: true } },
    meeting: { select: { id: true, title: true, meetingDateTime: true } },
    steps: {
      orderBy: { stepOrder: 'asc' as const },
      include: {
        submittedBy: { select: { id: true, userName: true } },
        approvedBy: { select: { id: true, userName: true } },
        assignments: {
          include: {
            user: {
              select: {
                id: true,
                userName: true,
                email: true,
                userRole: true,
                subsidiaryId: true,
              },
            },
            delegatedToUser: {
              select: { id: true, userName: true, email: true, userRole: true },
            },
          },
          orderBy: { role: 'asc' as const },
        },
        consultations: {
          include: {
            consultant: {
              select: { id: true, userName: true, email: true, userRole: true },
            },
          },
        },
      },
    },
  };

  private assertCanManage(user: JwtUser, ownerId?: string | null) {
    const isOwner = !!ownerId && ownerId === user.id;
    if (
      isSuperAdmin(user) ||
      (getActiveRole(user) !== UserRole.ADMIN && !isOwner)
    ) {
      throw new ForbiddenException(
        'Seul un Admin ou le responsable du projet peut effectuer cette action.',
      );
    }
  }

  private async assertUsersInSubsidiary(
    userIds: string[],
    subsidiaryId: string,
  ) {
    const ids = [...new Set(userIds)];
    if (!ids.length) return;
    const count = await this.prisma.user.count({
      where: {
        id: { in: ids },
        OR: [
          { subsidiaryId },
          { subsidiaryAccesses: { some: { subsidiaryId } } },
        ],
      },
    });
    if (count !== ids.length) {
      throw new BadRequestException(
        'Une personne affectée n’a pas accès à cette filiale.',
      );
    }
  }

  private async assertValidSteps(
    steps: RaciStepRuleInput[],
    subsidiaryId: string,
  ) {
    steps.forEach((step) => validateStepAssignments(step));
    await this.assertUsersInSubsidiary(
      steps.flatMap((step) => step.assignments.map((a) => a.userId)),
      subsidiaryId,
    );
  }

  listAssignableUsers(user: JwtUser, subsidiaryId?: string) {
    const ctx = resolveScopeContext(user);
    const targetSub =
      ctx.hasGlobalScope && subsidiaryId ? subsidiaryId : user.subsidiaryId;
    return this.prisma.user.findMany({
      where: {
        OR: [
          { subsidiaryId: targetSub },
          { subsidiaryAccesses: { some: { subsidiaryId: targetSub } } },
        ],
      },
      select: this.userSelect,
      orderBy: { userName: 'asc' },
    });
  }

  async ensureDefaultTemplates() {
    const count = await this.prisma.raciTemplate.count();
    if (count > 0) return;

    const defaults: CreateRaciTemplateDto[] = [
      {
        name: 'Campagne Grand Format & Pose',
        category: 'PROJECT',
        description:
          'Modèle standard pour campagnes signalétiques multi-services (Design, Production, Pose, Contrôle client).',
        steps: [
          {
            stepOrder: 1,
            title: 'Brief créatif & validation BAT client',
            isFinancialControl: false,
            blockingConsultation: true,
            defaultDurationDays: 2,
            suggestedRolesJson: {
              R: ['COMMERCIAL'],
              A: ['ADMIN'],
              C: ['PRODUCTION_DIRECTOR'],
              I: ['FINANCIAL_DIRECTOR'],
            },
          },
          {
            stepOrder: 2,
            title: 'Engagement coûts matières & acompte',
            isFinancialControl: true,
            blockingConsultation: false,
            defaultDurationDays: 1,
            suggestedRolesJson: {
              R: ['COMMERCIAL'],
              A: ['FINANCIAL_DIRECTOR'],
              C: ['PRODUCTION_DIRECTOR'],
              I: ['ADMIN'],
            },
          },
          {
            stepOrder: 3,
            title: 'Impression, Finition & Contrôle Qualité',
            isFinancialControl: false,
            blockingConsultation: true,
            defaultDurationDays: 3,
            suggestedRolesJson: {
              R: ['PRODUCTION_DIRECTOR'],
              A: ['ADMIN'],
              C: ['COMMERCIAL'],
              I: ['FINANCIAL_DIRECTOR'],
            },
          },
        ],
      },
      {
        name: 'Commande B2B à crédit (Contrôle R≠A)',
        category: 'ORDER',
        description:
          'Circuit sécurisé pour commandes B2B importantes nécessitant dérogation acompte et suivi recouvrement.',
        steps: [
          {
            stepOrder: 1,
            title: 'Analyse solvabilité & autorisation crédit',
            isFinancialControl: true,
            blockingConsultation: true,
            defaultDurationDays: 1,
            suggestedRolesJson: {
              R: ['COMMERCIAL'],
              A: ['FINANCIAL_DIRECTOR'],
              C: ['CAISSIER'],
              I: ['ADMIN'],
            },
          },
          {
            stepOrder: 2,
            title: 'Fabrication & Livraison certifiée (BL)',
            isFinancialControl: false,
            blockingConsultation: false,
            defaultDurationDays: 3,
            suggestedRolesJson: {
              R: ['PRODUCTION_DIRECTOR'],
              A: ['ADMIN'],
              C: ['COMMERCIAL'],
              I: ['FINANCIAL_DIRECTOR'],
            },
          },
          {
            stepOrder: 3,
            title: 'Facturation DGI & Recouvrement',
            isFinancialControl: true,
            blockingConsultation: false,
            defaultDurationDays: 5,
            suggestedRolesJson: {
              R: ['CAISSIER'],
              A: ['FINANCIAL_DIRECTOR'],
              C: ['COMMERCIAL'],
              I: ['ADMIN'],
            },
          },
        ],
      },
      {
        name: 'Clôture Paie & Déclarations DGI / CNPS',
        category: 'GOVERNANCE',
        description:
          'Processus mensuel de préparation RH, validation budgétaire DAF et paiement sécurisé.',
        steps: [
          {
            stepOrder: 1,
            title: 'Consolidation variables paie & absences',
            isFinancialControl: false,
            blockingConsultation: true,
            defaultDurationDays: 2,
            suggestedRolesJson: {
              R: ['HR_MANAGER'],
              A: ['ADMIN'],
              C: ['FINANCIAL_DIRECTOR'],
              I: ['SECRETARY'],
            },
          },
          {
            stepOrder: 2,
            title: 'Contrôle budgétaire & Mise en paiement',
            isFinancialControl: true,
            blockingConsultation: true,
            defaultDurationDays: 2,
            suggestedRolesJson: {
              R: ['HR_MANAGER'],
              A: ['FINANCIAL_DIRECTOR'],
              C: ['ADMIN'],
              I: ['CAISSIER'],
            },
          },
        ],
      },
    ];

    for (const tpl of defaults) {
      await this.prisma.raciTemplate.create({
        data: {
          id: generateId(ID_PREFIXES.RACITEMPLATE),
          name: tpl.name,
          category: tpl.category ?? 'PROJECT',
          description: tpl.description,
          subsidiaryId: null,
          steps: {
            create: tpl.steps.map((s) => ({
              stepOrder: s.stepOrder,
              title: s.title,
              description: s.description,
              isFinancialControl: Boolean(s.isFinancialControl),
              blockingConsultation: Boolean(s.blockingConsultation),
              defaultDurationDays: s.defaultDurationDays ?? 2,
              suggestedRolesJson: (s.suggestedRolesJson ?? undefined) as
                | Prisma.InputJsonValue
                | undefined,
            })),
          },
        },
      });
    }
  }

  async findTemplates(user: JwtUser, subsidiaryId?: string) {
    await this.ensureDefaultTemplates();
    const ctx = resolveScopeContext(user);
    const filterSubId = ctx.hasGlobalScope ? subsidiaryId : ctx.subsidiaryId;

    return this.prisma.raciTemplate.findMany({
      where: {
        isActive: true,
        ...(filterSubId
          ? { OR: [{ subsidiaryId: null }, { subsidiaryId: filterSubId }] }
          : {}),
      },
      include: {
        subsidiary: { select: { id: true, subsidiaryName: true } },
        steps: { orderBy: { stepOrder: 'asc' } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createTemplate(dto: CreateRaciTemplateDto, user: JwtUser) {
    const subId = isSuperAdmin(user)
      ? (dto.subsidiaryId ?? null)
      : user.subsidiaryId;
    if (!isSuperAdmin(user) && getActiveRole(user) !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Seuls Admin et Super Admin peuvent créer des modèles RACI.',
      );
    }

    return this.prisma.raciTemplate.create({
      data: {
        id: generateId(ID_PREFIXES.RACITEMPLATE),
        name: dto.name,
        category: dto.category ?? 'PROJECT',
        description: dto.description,
        subsidiaryId: subId,
        steps: {
          create: dto.steps.map((s) => ({
            stepOrder: s.stepOrder,
            title: s.title,
            description: s.description,
            isFinancialControl: Boolean(s.isFinancialControl),
            blockingConsultation: Boolean(s.blockingConsultation),
            defaultDurationDays: s.defaultDurationDays ?? 2,
            suggestedRolesJson: (s.suggestedRolesJson ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
          })),
        },
      },
      include: {
        subsidiary: { select: { id: true, subsidiaryName: true } },
        steps: { orderBy: { stepOrder: 'asc' } },
      },
    });
  }

  async updateTemplate(id: string, dto: UpdateRaciTemplateDto, user: JwtUser) {
    const tpl = await this.prisma.raciTemplate.findUnique({ where: { id } });
    if (!tpl) throw new NotFoundException('Modèle RACI introuvable.');
    if (!isSuperAdmin(user)) {
      if (
        getActiveRole(user) !== UserRole.ADMIN ||
        tpl.subsidiaryId !== user.subsidiaryId
      ) {
        throw new ForbiddenException(
          'Vous ne pouvez modifier que les modèles de votre filiale.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.steps !== undefined) {
        await tx.raciTemplateStep.deleteMany({ where: { templateId: id } });
        await tx.raciTemplateStep.createMany({
          data: dto.steps.map((s) => ({
            templateId: id,
            stepOrder: s.stepOrder,
            title: s.title,
            description: s.description,
            isFinancialControl: Boolean(s.isFinancialControl),
            blockingConsultation: Boolean(s.blockingConsultation),
            defaultDurationDays: s.defaultDurationDays ?? 2,
            suggestedRolesJson: (s.suggestedRolesJson ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
          })),
        });
      }
      return tx.raciTemplate.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.category !== undefined && { category: dto.category }),
          ...(dto.description !== undefined && {
            description: dto.description,
          }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
        include: {
          subsidiary: { select: { id: true, subsidiaryName: true } },
          steps: { orderBy: { stepOrder: 'asc' } },
        },
      });
    });
  }

  async deleteTemplate(id: string, user: JwtUser) {
    const tpl = await this.prisma.raciTemplate.findUnique({ where: { id } });
    if (!tpl) throw new NotFoundException('Modèle RACI introuvable.');
    if (!isSuperAdmin(user)) {
      if (
        getActiveRole(user) !== UserRole.ADMIN ||
        tpl.subsidiaryId !== user.subsidiaryId
      ) {
        throw new ForbiddenException(
          'Vous ne pouvez archiver que les modèles de votre filiale.',
        );
      }
    }
    return this.prisma.raciTemplate.update({
      where: { id },
      data: { isActive: false },
    });
  }

  async findProjects(
    user: JwtUser,
    subsidiaryId?: string,
    status?: RaciProjectStatus,
  ) {
    const where: Prisma.RaciProjectWhereInput = withSubsidiaryScope(
      status ? { status } : {},
      resolveScopeContext(user),
      subsidiaryId,
    );
    const projects = await this.prisma.raciProject.findMany({
      where,
      include: {
        subsidiary: { select: { id: true, subsidiaryName: true } },
        owner: { select: this.userSelect },
        template: { select: { id: true, name: true } },
        raciMatrix: { include: this.matrixInclude },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const leaveMap = await this.loadActiveLeaveMap(
      subsidiaryId || (!isSuperAdmin(user) ? user.subsidiaryId : undefined),
    );
    return projects.map((p) => ({
      ...p,
      raciMatrix: p.raciMatrix
        ? this.annotateMatrixLeaves(p.raciMatrix, leaveMap)
        : null,
    }));
  }

  async createProject(dto: CreateRaciProjectDto, user: JwtUser) {
    if (isSuperAdmin(user)) {
      throw new ForbiddenException(
        'Le Super Admin supervise en lecture seule la création opérationnelle de projets.',
      );
    }
    const subsidiaryId = dto.subsidiaryId || user.subsidiaryId;
    assertSubsidiaryAccess(subsidiaryId, resolveScopeContext(user));

    const stepsInput = await this.resolveStepsOrTemplate(
      dto.steps,
      dto.templateId,
      subsidiaryId,
      user.id,
    );

    await this.assertValidSteps(stepsInput, subsidiaryId);

    const project = await this.prisma.$transaction(async (tx) => {
      const sub = await tx.subsidiary.findUnique({
        where: { id: subsidiaryId },
        select: { code: true, subsidiaryName: true },
      });
      const subCode =
        sub?.code || deriveSubsidiaryCode(sub?.subsidiaryName ?? 'HQ', []);
      const code = await nextRecordNumber(
        tx,
        { id: subsidiaryId, code: subCode },
        RecordSequenceKind.PROJECT,
        new Date(),
      );
      const projectId = generateId(ID_PREFIXES.RACIPROJECT);

      const createdProject = await tx.raciProject.create({
        data: {
          id: projectId,
          code,
          title: dto.title,
          description: dto.description,
          category: dto.category ?? 'PROJET',
          status:
            stepsInput.length > 0
              ? RaciProjectStatus.ACTIVE
              : RaciProjectStatus.DRAFT,
          startDate: dto.startDate ? new Date(dto.startDate) : new Date(),
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          subsidiaryId,
          templateId: dto.templateId ?? null,
          ownerId: user.id,
        },
      });

      const matrixId = generateId(ID_PREFIXES.RACIMATRIX);
      await tx.raciMatrix.create({
        data: {
          id: matrixId,
          title: dto.title,
          subsidiaryId,
          templateId: dto.templateId ?? null,
          projectId: createdProject.id,
        },
      });

      if (stepsInput.length > 0) {
        await this.insertMatrixSteps(tx, matrixId, stepsInput);
      }

      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId,
          action: 'RACI_PROJECT_CREATED',
          entityType: 'RaciProject',
          entityId: createdProject.id,
          summary: `Création du projet RACI ${code} — ${dto.title}`,
        },
        tx,
      );

      return tx.raciProject.findUniqueOrThrow({
        where: { id: createdProject.id },
        include: {
          subsidiary: { select: { id: true, subsidiaryName: true } },
          owner: { select: this.userSelect },
          raciMatrix: { include: this.matrixInclude },
        },
      });
    });

    if (project.raciMatrix) {
      await this.notifyNewMatrix(project.raciMatrix);
    }
    return project;
  }

  async updateProject(id: string, dto: UpdateRaciProjectDto, user: JwtUser) {
    const existing = await this.prisma.raciProject.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Projet RACI introuvable.');
    assertSubsidiaryAccess(existing.subsidiaryId, resolveScopeContext(user));
    this.assertCanManage(user, existing.ownerId);

    return this.prisma.raciProject.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.startDate !== undefined && {
          startDate: new Date(dto.startDate),
        }),
        ...(dto.dueDate !== undefined && { dueDate: new Date(dto.dueDate) }),
      },
      include: {
        subsidiary: { select: { id: true, subsidiaryName: true } },
        owner: { select: this.userSelect },
        raciMatrix: { include: this.matrixInclude },
      },
    });
  }

  async findMatrices(user: JwtUser, subsidiaryId?: string) {
    const where: Prisma.RaciMatrixWhereInput = withSubsidiaryScope(
      {},
      resolveScopeContext(user),
      subsidiaryId,
    );
    const matrices = await this.prisma.raciMatrix.findMany({
      where,
      include: this.matrixInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const leaveMap = await this.loadActiveLeaveMap(
      subsidiaryId || (!isSuperAdmin(user) ? user.subsidiaryId : undefined),
    );
    return matrices.map((m) => this.annotateMatrixLeaves(m, leaveMap));
  }

  async findMatrix(id: string, user: JwtUser) {
    const matrix = await this.prisma.raciMatrix.findUnique({
      where: { id },
      include: this.matrixInclude,
    });
    if (!matrix) throw new NotFoundException('Matrice RACI introuvable.');
    assertSubsidiaryAccess(matrix.subsidiaryId, resolveScopeContext(user));
    const leaveMap = await this.loadActiveLeaveMap(matrix.subsidiaryId);
    return this.annotateMatrixLeaves(matrix, leaveMap);
  }

  async findMatrixByTarget(
    targetType: 'PROJECT' | 'ORDER' | 'MEETING',
    targetId: string,
    user: JwtUser,
  ) {
    const matrix = await this.prisma.raciMatrix.findFirst({
      where:
        targetType === 'PROJECT'
          ? { projectId: targetId }
          : targetType === 'ORDER'
            ? { orderId: targetId }
            : { meetingId: targetId },
      include: this.matrixInclude,
    });
    if (!matrix) return null;
    assertSubsidiaryAccess(matrix.subsidiaryId, resolveScopeContext(user));
    const leaveMap = await this.loadActiveLeaveMap(matrix.subsidiaryId);
    return this.annotateMatrixLeaves(matrix, leaveMap);
  }

  async createMatrix(dto: CreateRaciMatrixDto, user: JwtUser) {
    if (isSuperAdmin(user)) {
      throw new ForbiddenException(
        'Le Super Admin supervise en lecture seule.',
      );
    }
    const target = await this.resolveTarget(dto.targetType, dto.targetId, user);

    const existingForTarget = await this.prisma.raciMatrix.findFirst({
      where: {
        ...(dto.targetType === 'PROJECT' && { projectId: dto.targetId }),
        ...(dto.targetType === 'ORDER' && { orderId: dto.targetId }),
        ...(dto.targetType === 'MEETING' && { meetingId: dto.targetId }),
      },
    });
    if (existingForTarget) {
      throw new ConflictException(
        'Une matrice RACI est déjà rattachée à cet élément.',
      );
    }

    const stepsInput = await this.resolveStepsOrTemplate(
      dto.steps,
      dto.templateId,
      target.subsidiaryId,
      user.id,
    );
    await this.assertValidSteps(stepsInput, target.subsidiaryId);

    const created = await this.prisma.$transaction(async (tx) => {
      const matrixId = generateId(ID_PREFIXES.RACIMATRIX);
      await tx.raciMatrix.create({
        data: {
          id: matrixId,
          title: dto.title,
          subsidiaryId: target.subsidiaryId,
          templateId: dto.templateId ?? null,
          ...(dto.targetType === 'PROJECT' && { projectId: dto.targetId }),
          ...(dto.targetType === 'ORDER' && { orderId: dto.targetId }),
          ...(dto.targetType === 'MEETING' && { meetingId: dto.targetId }),
        },
      });
      if (stepsInput.length > 0) {
        await this.insertMatrixSteps(tx, matrixId, stepsInput);
      }
      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: target.subsidiaryId,
          action: 'RACI_MATRIX_CREATED',
          entityType: 'RaciMatrix',
          entityId: matrixId,
          summary: `Création matrice RACI "${dto.title}" sur ${dto.targetType} ${dto.targetId}`,
        },
        tx,
      );
      return tx.raciMatrix.findUniqueOrThrow({
        where: { id: matrixId },
        include: this.matrixInclude,
      });
    });

    await this.notifyNewMatrix(created);
    const leaveMap = await this.loadActiveLeaveMap(created.subsidiaryId);
    return this.annotateMatrixLeaves(created, leaveMap);
  }

  async replaceMatrixSteps(
    matrixId: string,
    steps: RaciStepInputDto[],
    user: JwtUser,
  ) {
    const matrix = await this.prisma.raciMatrix.findUnique({
      where: { id: matrixId },
      include: { project: { select: { ownerId: true } } },
    });
    if (!matrix) throw new NotFoundException('Matrice RACI introuvable.');
    assertSubsidiaryAccess(matrix.subsidiaryId, resolveScopeContext(user));
    this.assertCanManage(user, matrix.project?.ownerId);
    await this.assertValidSteps(steps, matrix.subsidiaryId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const started = await tx.raciStep.count({
        where: { matrixId, status: { not: RaciStepStatus.PENDING } },
      });
      if (started) {
        throw new ConflictException(
          'Des étapes ont déjà commencé : les remplacer effacerait leurs validations.',
        );
      }
      await tx.raciStep.deleteMany({ where: { matrixId } });
      await this.insertMatrixSteps(tx, matrixId, steps);
      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: matrix.subsidiaryId,
          action: 'RACI_MATRIX_UPDATED',
          entityType: 'RaciMatrix',
          entityId: matrixId,
          summary: `Mise à jour de la matrice RACI "${matrix.title}" (${steps.length} étapes)`,
        },
        tx,
      );
      return tx.raciMatrix.findUniqueOrThrow({
        where: { id: matrixId },
        include: this.matrixInclude,
      });
    });

    const leaveMap = await this.loadActiveLeaveMap(updated.subsidiaryId);
    return this.annotateMatrixLeaves(updated, leaveMap);
  }

  async submitStep(
    stepId: string,
    dto: SubmitRaciDeliverableDto,
    user: JwtUser,
  ) {
    const step = await this.loadStepOrFail(stepId, user);
    const isAdmin = getActiveRole(user) === UserRole.ADMIN;
    if (
      !isAdmin &&
      !userHoldsRoleInAssignments(step.assignments, user.id, RaciRole.R)
    ) {
      throw new ForbiddenException(
        'Seul un Réalisateur (R) assigné (ou son suppléant) peut soumettre ce livrable.',
      );
    }
    if (!SUBMITTABLE_STATUSES.includes(step.status)) {
      throw new ConflictException(
        'Cette étape a déjà été soumise ou approuvée.',
      );
    }

    const consultants = step.assignments.filter((a) => a.role === RaciRole.C);
    const nextStatus =
      consultants.length > 0 && step.blockingConsultation
        ? RaciStepStatus.CONSULTATION_OPEN
        : RaciStepStatus.SUBMITTED_FOR_APPROVAL;

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const c of consultants) {
        const effectiveConsultantId = isDelegationActive(c)
          ? c.delegatedToUserId
          : c.userId;
        await tx.raciConsultation.upsert({
          where: {
            stepId_consultantId: {
              stepId,
              consultantId: effectiveConsultantId,
            },
          },
          // Un avis ne vaut que pour le livrable sur lequel il a été donné.
          update: { advice: null, comment: null, respondedAt: null },
          create: {
            stepId,
            consultantId: effectiveConsultantId,
          },
        });
      }

      return tx.raciStep.update({
        where: { id: stepId },
        data: {
          status: nextStatus,
          deliverableNotes: dto.deliverableNotes ?? step.deliverableNotes,
          submittedAt: new Date(),
          submittedById: user.id,
          reworkReason: null,
        },
        include: this.matrixInclude.steps.include,
      });
    });

    await this.notifyStepTransition(step, updated, 'SUBMITTED');
    return updated;
  }

  async respondConsultation(
    stepId: string,
    dto: RespondRaciConsultationDto,
    user: JwtUser,
  ) {
    const step = await this.loadStepOrFail(stepId, user);
    if (!userHoldsRoleInAssignments(step.assignments, user.id, RaciRole.C)) {
      throw new ForbiddenException(
        'Seuls les membres Consultés (C) sur cette étape peuvent déposer un avis.',
      );
    }
    if (!DECIDABLE_STATUSES.includes(step.status)) {
      throw new ConflictException(
        'Un avis se donne sur un livrable soumis et non approuvé.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.raciConsultation.upsert({
        where: {
          stepId_consultantId: { stepId, consultantId: user.id },
        },
        update: {
          advice: dto.advice,
          comment: dto.comment ?? null,
          respondedAt: new Date(),
        },
        create: {
          stepId,
          consultantId: user.id,
          advice: dto.advice,
          comment: dto.comment ?? null,
          respondedAt: new Date(),
        },
      });

      if (step.status === RaciStepStatus.CONSULTATION_OPEN) {
        const cHolders = step.assignments.filter((a) => a.role === RaciRole.C);
        const respondedCount = await tx.raciConsultation.count({
          where: { stepId, advice: { not: null } },
        });
        if (respondedCount >= cHolders.length) {
          await tx.raciStep.update({
            where: { id: stepId },
            data: { status: RaciStepStatus.SUBMITTED_FOR_APPROVAL },
          });
        }
      }

      return tx.raciStep.findUniqueOrThrow({
        where: { id: stepId },
        include: this.matrixInclude.steps.include,
      });
    });

    await this.notifyStepTransition(step, updated, 'CONSULTATION');
    return updated;
  }

  async decideStep(stepId: string, dto: DecideRaciStepDto, user: JwtUser) {
    const step = await this.loadStepOrFail(stepId, user);
    const isHolderA = userHoldsRoleInAssignments(
      step.assignments,
      user.id,
      RaciRole.A,
    );
    if (!isHolderA) {
      throw new ForbiddenException(
        'Seul l’Approbateur unique (A) (ou son suppléant délégué) peut valider ou renvoyer cette étape.',
      );
    }
    if (!DECIDABLE_STATUSES.includes(step.status)) {
      throw new ConflictException(
        'Seul un livrable soumis et non approuvé peut être validé ou renvoyé.',
      );
    }
    // Revérifié ici : un Admin ou un suppléant a pu soumettre à la place de R.
    if (
      dto.approved &&
      step.isFinancialControl &&
      step.submittedById === user.id
    ) {
      throw new ForbiddenException(
        'Contrôle interne : vous ne pouvez pas approuver une étape financière que vous avez soumise.',
      );
    }

    if (dto.approved) {
      if (step.blockingConsultation) {
        const cHolders = step.assignments.filter((a) => a.role === RaciRole.C);
        const pendingC = cHolders.filter((c) => {
          const targetId = isDelegationActive(c)
            ? c.delegatedToUserId
            : c.userId;
          const response = step.consultations.find(
            (co) =>
              co.consultantId === targetId || co.consultantId === c.userId,
          );
          return !response?.advice;
        });
        if (pendingC.length > 0) {
          throw new ConflictException(
            `Avis bloquant requis : ${pendingC.length} membre(s) Consulté(s) (C) n'ont pas encore émis leur avis.`,
          );
        }
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        const res = await tx.raciStep.update({
          where: { id: stepId },
          data: {
            status: RaciStepStatus.APPROVED,
            approvedAt: new Date(),
            approvedById: user.id,
            reworkReason: null,
          },
          include: this.matrixInclude.steps.include,
        });

        if (step.matrix.projectId) {
          const unapproved = await tx.raciStep.count({
            where: {
              matrixId: step.matrixId,
              status: { not: RaciStepStatus.APPROVED },
            },
          });
          if (unapproved === 0) {
            await tx.raciProject.update({
              where: { id: step.matrix.projectId },
              data: { status: RaciProjectStatus.COMPLETED },
            });
          }
        }

        await this.audit.log(
          {
            actorId: user.id,
            actorEmail: user.email,
            actorRole: getActiveRole(user),
            subsidiaryId: step.matrix.subsidiaryId,
            action: 'RACI_STEP_APPROVED',
            entityType: 'RaciStep',
            entityId: stepId,
            summary: `Étape RACI "${step.title}" approuvée par (A)`,
          },
          tx,
        );
        return res;
      });

      await this.notifyStepTransition(step, updated, 'APPROVED');
      return updated;
    }

    if (!dto.reworkReason?.trim()) {
      throw new BadRequestException(
        'Un motif est obligatoire pour renvoyer une étape « À reprendre ».',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.raciStep.update({
        where: { id: stepId },
        data: {
          status: RaciStepStatus.REWORK_REQUIRED,
          reworkReason: dto.reworkReason.trim(),
        },
        include: this.matrixInclude.steps.include,
      });
      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: step.matrix.subsidiaryId,
          action: 'RACI_STEP_REWORK',
          entityType: 'RaciStep',
          entityId: stepId,
          summary: `Étape RACI "${step.title}" renvoyée pour reprise : ${dto.reworkReason}`,
        },
        tx,
      );
      return res;
    });

    await this.notifyStepTransition(step, updated, 'REWORK');
    return updated;
  }

  async delegateAssignment(
    assignmentId: string,
    dto: DelegateRaciAssignmentDto,
    user: JwtUser,
  ) {
    const assignment = await this.prisma.raciAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        user: { select: this.userSelect },
        step: { include: { matrix: true } },
      },
    });
    if (!assignment) {
      throw new NotFoundException('Affectation RACI introuvable.');
    }
    assertSubsidiaryAccess(
      assignment.step.matrix.subsidiaryId,
      resolveScopeContext(user),
    );

    if (assignment.userId !== user.id) this.assertCanManage(user);
    if (new Date(dto.delegatedUntil) < new Date(dto.delegatedFrom)) {
      throw new BadRequestException(
        'La fin de la délégation doit suivre son début.',
      );
    }
    await this.assertUsersInSubsidiary(
      [dto.delegatedToUserId],
      assignment.step.matrix.subsidiaryId,
    );

    const delegate = await this.prisma.user.findUnique({
      where: { id: dto.delegatedToUserId },
      select: { id: true, userName: true, subsidiaryId: true },
    });
    if (!delegate) {
      throw new NotFoundException('Suppléant introuvable.');
    }
    if (dto.delegatedToUserId === assignment.userId) {
      throw new BadRequestException(
        'Le suppléant doit être différent du titulaire.',
      );
    }

    if (
      assignment.step.isFinancialControl &&
      (assignment.role === RaciRole.A || assignment.role === RaciRole.R)
    ) {
      const counterpartRole =
        assignment.role === RaciRole.A ? RaciRole.R : RaciRole.A;
      const peers = await this.prisma.raciAssignment.findMany({
        where: { stepId: assignment.stepId, role: counterpartRole },
      });
      if (
        peers.some(
          (p) =>
            p.userId === dto.delegatedToUserId ||
            p.delegatedToUserId === dto.delegatedToUserId,
        )
      ) {
        throw new BadRequestException(
          'Règle Maker-Checker : le suppléant ne peut pas cumuler R et A sur cette étape financière.',
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.raciAssignment.update({
        where: { id: assignmentId },
        data: {
          delegatedToUserId: dto.delegatedToUserId,
          delegationReason: dto.delegationReason,
          delegatedFrom: new Date(dto.delegatedFrom),
          delegatedUntil: new Date(dto.delegatedUntil),
          delegatedById: user.id,
        },
        include: {
          user: { select: this.userSelect },
          delegatedToUser: { select: this.userSelect },
        },
      });
      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: assignment.step.matrix.subsidiaryId,
          action: 'RACI_DELEGATED',
          entityType: 'RaciAssignment',
          entityId: assignmentId,
          summary: `Délégation ${assignment.role} de ${assignment.user.userName} vers ${delegate.userName} (${dto.delegationReason})`,
        },
        tx,
      );
      return res;
    });

    if (this.notifications) {
      await this.notifications
        .createNotification(dto.delegatedToUserId, {
          title: `Délégation RACI (${assignment.role}) — ${assignment.step.title}`,
          message: `Vous suppléez ${assignment.user.userName} jusqu'au ${dto.delegatedUntil.split('T')[0]} : ${dto.delegationReason}`,
          type: NotificationType.RACI_ACTION_REQUIRED,
          data: {
            matrixId: assignment.step.matrixId,
            stepId: assignment.stepId,
          },
        })
        .catch(() => undefined);
    }

    return updated;
  }

  async bulkReassignUser(dto: BulkReassignRaciUserDto, user: JwtUser) {
    const scope = resolveScopeContext(user);
    const targetSubId = scope.hasGlobalScope
      ? dto.subsidiaryId
      : user.subsidiaryId;
    if (dto.fromUserId === dto.toUserId) {
      throw new BadRequestException('Sélectionnez un remplaçant distinct.');
    }

    const toUser = await this.prisma.user.findUnique({
      where: { id: dto.toUserId },
      select: { id: true, userName: true },
    });
    if (!toUser) throw new NotFoundException('Remplaçant introuvable.');

    const openAssignments = await this.prisma.raciAssignment.findMany({
      where: {
        userId: dto.fromUserId,
        step: {
          status: { not: RaciStepStatus.APPROVED },
          matrix: targetSubId ? { subsidiaryId: targetSubId } : undefined,
        },
      },
      include: { step: { include: { assignments: true, matrix: true } } },
    });

    for (const { step } of openAssignments) {
      const holders = new Map(
        step.assignments.map((a) => {
          const userId = a.userId === dto.fromUserId ? dto.toUserId : a.userId;
          return [`${userId}:${a.role}`, { userId, role: a.role }];
        }),
      );
      await this.assertValidSteps(
        [{ ...step, assignments: [...holders.values()] }],
        step.matrix.subsidiaryId,
      );
    }

    let reassignedCount = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const a of openAssignments) {
        const alreadyHas = a.step.assignments.some(
          (peer) => peer.userId === dto.toUserId && peer.role === a.role,
        );
        if (alreadyHas) {
          await tx.raciAssignment.delete({ where: { id: a.id } });
        } else {
          await tx.raciAssignment.update({
            where: { id: a.id },
            data: {
              userId: dto.toUserId,
              delegatedToUserId: null,
              delegationReason: null,
              delegatedFrom: null,
              delegatedUntil: null,
            },
          });
        }
        reassignedCount += 1;
      }

      await this.audit.log(
        {
          actorId: user.id,
          actorEmail: user.email,
          actorRole: getActiveRole(user),
          subsidiaryId: targetSubId ?? user.subsidiaryId,
          action: 'RACI_BULK_REASSIGNED',
          entityType: 'User',
          entityId: dto.fromUserId,
          summary: `Réaffectation en masse RACI (${reassignedCount} ligne(s)) vers ${toUser.userName} : ${dto.reason}`,
        },
        tx,
      );
    });

    return { reassignedCount, toUserId: dto.toUserId };
  }

  async getMyCockpit(
    user: JwtUser,
    roleFilter?: 'ALL' | RaciRole,
    subsidiaryId?: string,
  ) {
    const now = new Date();
    const ctx = resolveScopeContext(user);
    const scopeWhere: Prisma.RaciMatrixWhereInput = ctx.hasGlobalScope
      ? subsidiaryId
        ? { subsidiaryId }
        : {}
      : { subsidiaryId: user.subsidiaryId };

    const steps = await this.prisma.raciStep.findMany({
      where: {
        matrix: scopeWhere,
        // « Mes actions » : une étape approuvée n'attend plus rien.
        status: { not: RaciStepStatus.APPROVED },
        assignments: {
          some: {
            OR: [{ userId: user.id }, { delegatedToUserId: user.id }],
          },
        },
      },
      include: {
        matrix: {
          select: {
            id: true,
            title: true,
            subsidiaryId: true,
            project: { select: { id: true, code: true, title: true } },
            order: { select: { id: true, customerName: true } },
            meeting: { select: { id: true, title: true } },
          },
        },
        assignments: {
          include: {
            user: { select: { id: true, userName: true } },
            delegatedToUser: { select: { id: true, userName: true } },
          },
        },
        consultations: true,
      },
      orderBy: [{ dueDate: 'asc' }, { stepOrder: 'asc' }],
      take: 200,
    });

    const leaveMap = await this.loadActiveLeaveMap(
      ctx.hasGlobalScope ? subsidiaryId : user.subsidiaryId,
    );

    const enriched = steps.map((step) => {
      const myRoles = Array.from(
        new Set(
          step.assignments
            .filter(
              (a) =>
                a.userId === user.id ||
                (a.delegatedToUserId === user.id && isDelegationActive(a, now)),
            )
            .map((a) => a.role),
        ),
      );
      const isOverdue =
        Boolean(step.dueDate) &&
        step.dueDate < now &&
        step.status !== RaciStepStatus.APPROVED;
      const hasLeaveConflict = step.assignments.some(
        (a) => leaveMap.has(a.userId) && !isDelegationActive(a, now),
      );

      return {
        ...step,
        myRoles,
        isOverdue,
        hasLeaveConflict,
      };
    });

    const counts = {
      R: enriched.filter(
        (s) =>
          s.myRoles.includes(RaciRole.R) &&
          s.status !== RaciStepStatus.APPROVED,
      ).length,
      A: enriched.filter(
        (s) =>
          s.myRoles.includes(RaciRole.A) &&
          s.status !== RaciStepStatus.APPROVED,
      ).length,
      C: enriched.filter(
        (s) =>
          s.myRoles.includes(RaciRole.C) &&
          s.status !== RaciStepStatus.APPROVED,
      ).length,
      I: enriched.filter((s) => s.myRoles.includes(RaciRole.I)).length,
      overdue: enriched.filter((s) => s.isOverdue).length,
      leaveConflicts: enriched.filter((s) => s.hasLeaveConflict).length,
    };

    const items =
      !roleFilter || roleFilter === 'ALL'
        ? enriched
        : enriched.filter((s) => s.myRoles.includes(roleFilter));

    return { counts, items };
  }

  async exportMatrixPdf(matrixId: string, user: JwtUser): Promise<Buffer> {
    const matrix = await this.findMatrix(matrixId, user);
    const letterhead = await this.prisma.subsidiary.findUnique({
      where: { id: matrix.subsidiaryId },
    });
    return this.pdfService.renderMatrixPdf(
      matrix,
      letterheadFrom(letterhead ?? matrix.subsidiary ?? {}),
    );
  }

  async exportMatricesCsv(
    user: JwtUser,
    subsidiaryId?: string,
  ): Promise<string> {
    const matrices = await this.findMatrices(user, subsidiaryId);
    const esc = (v: string | number | null | undefined) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;

    const headers = [
      'Matrice',
      'Filiale',
      'Objet',
      '#',
      'Étape',
      'Contrôle R≠A',
      'R (Réalisateurs)',
      'A (Approbateur)',
      'C (Consultés)',
      'I (Informés)',
      'Statut',
      'Échéance',
    ];
    const rows: string[] = [headers.map(esc).join(';')];

    for (const m of matrices) {
      const objLabel = m.project
        ? `Projet ${m.project.code}`
        : m.order
          ? `Commande ${m.order.id}`
          : m.meeting
            ? `Réunion ${m.meeting.title}`
            : 'Matrice';
      for (const s of m.steps) {
        const names = (role: RaciRole) =>
          s.assignments
            .filter((a) => a.role === role)
            .map((a) => a.user.userName)
            .join(', ');
        rows.push(
          [
            m.title,
            m.subsidiary?.subsidiaryName ?? '',
            objLabel,
            s.stepOrder,
            s.title,
            s.isFinancialControl ? 'Oui' : 'Non',
            names(RaciRole.R),
            names(RaciRole.A),
            names(RaciRole.C),
            names(RaciRole.I),
            s.status,
            s.dueDate ? new Date(s.dueDate).toISOString().split('T')[0] : '',
          ]
            .map(esc)
            .join(';'),
        );
      }
    }
    return '\uFEFF' + rows.join('\n');
  }

  @Cron('0 0 */6 * * *', { timeZone: 'Africa/Douala' })
  async escalateOverdueSteps(): Promise<{ escalatedCount: number }> {
    if (this.escalationRunning) return { escalatedCount: 0 };
    this.escalationRunning = true;
    try {
      const now = new Date();
      const todayKey = now.toISOString().split('T')[0];
      const overdue = await this.prisma.raciStep.findMany({
        where: {
          dueDate: { lt: now },
          status: { not: RaciStepStatus.APPROVED },
        },
        include: {
          matrix: {
            include: {
              project: { select: { ownerId: true, code: true } },
            },
          },
          assignments: {
            where: { role: RaciRole.A },
            select: { userId: true, delegatedToUserId: true },
          },
        },
        take: 100,
      });

      let escalatedCount = 0;
      for (const step of overdue) {
        const dedupeKey = `raci_overdue:${step.id}:${todayKey}`;
        const existingLog =
          await this.prisma.notificationDeliveryLog.findUnique({
            where: { dedupeKey },
          });
        if (existingLog) continue;

        if (this.notifications) {
          const targets = new Set<string>();
          step.assignments.forEach((a) => {
            targets.add(a.userId);
            if (a.delegatedToUserId) targets.add(a.delegatedToUserId);
          });
          if (step.matrix.project?.ownerId) {
            targets.add(step.matrix.project.ownerId);
          }

          await Promise.all(
            [...targets].map((uid) =>
              this.notifications.createNotification(uid, {
                title: `Retard RACI — ${step.title}`,
                message: `L'étape "${step.title}" (${step.matrix.title}) a dépassé son échéance (${step.dueDate?.toISOString().split('T')[0]}).`,
                type: NotificationType.RACI_OVERDUE_ESCALATION,
                data: { matrixId: step.matrixId, stepId: step.id },
              }),
            ),
          );
          await this.notifications.notifyUsersByRole(
            step.matrix.subsidiaryId,
            UserRole.ADMIN,
            {
              title: `Escalade retard RACI — ${step.matrix.title}`,
              message: `L'étape "${step.title}" est en retard (${step.status}).`,
              type: NotificationType.RACI_OVERDUE_ESCALATION,
              data: { matrixId: step.matrixId, stepId: step.id },
            },
          );
        }

        await this.prisma.$transaction([
          this.prisma.raciStep.update({
            where: { id: step.id },
            data: { escalatedAt: now },
          }),
          this.prisma.notificationDeliveryLog.create({
            data: {
              dedupeKey,
              channel: 'IN_APP',
              recipient: step.matrix.subsidiaryId,
              status: 'SENT',
            },
          }),
        ]);
        escalatedCount += 1;
      }
      return { escalatedCount };
    } catch (err) {
      this.logger.error(
        `Erreur escalade RACI : ${err instanceof Error ? err.message : String(err)}`,
      );
      return { escalatedCount: 0 };
    } finally {
      this.escalationRunning = false;
    }
  }

  private async resolveStepsOrTemplate(
    steps: RaciStepInputDto[] | undefined,
    templateId: string | undefined,
    subsidiaryId: string,
    fallbackUserId: string,
  ): Promise<RaciStepInputDto[]> {
    if (steps && steps.length > 0) return steps;
    if (!templateId) return [];

    const template = await this.prisma.raciTemplate.findUnique({
      where: { id: templateId },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    if (
      !template?.isActive ||
      (template.subsidiaryId && template.subsidiaryId !== subsidiaryId)
    ) {
      throw new NotFoundException('Modèle RACI introuvable.');
    }

    const subUsers = await this.prisma.user.findMany({
      where: { subsidiaryId },
      select: { id: true, userRole: true, roles: true },
    });
    const findUserByRole = (roleName: string): string => {
      const found = subUsers.find(
        (u) =>
          u.userRole === roleName || (u.roles as string[])?.includes(roleName),
      );
      return found?.id ?? fallbackUserId;
    };

    return template.steps.map((ts) => {
      const rolesMap =
        (ts.suggestedRolesJson as Record<string, string[]>) ?? {};
      const assignments: { userId: string; role: RaciRole }[] = [];
      const added = new Set<string>();
      const pushRole = (role: RaciRole, roleNames?: string[]) => {
        for (const rn of roleNames ?? []) {
          const uid = findUserByRole(rn);
          const key = `${uid}:${role}`;
          if (!added.has(key)) {
            added.add(key);
            assignments.push({ userId: uid, role });
          }
        }
      };
      pushRole(RaciRole.R, rolesMap.R);
      pushRole(RaciRole.A, rolesMap.A);
      pushRole(RaciRole.C, rolesMap.C);
      pushRole(RaciRole.I, rolesMap.I);

      if (!assignments.some((a) => a.role === RaciRole.A)) {
        const fallbackA = subUsers[0]?.id ?? fallbackUserId;
        assignments.push({ userId: fallbackA, role: RaciRole.A });
      }
      if (!assignments.some((a) => a.role === RaciRole.R)) {
        const aHolder = assignments.find((a) => a.role === RaciRole.A)?.userId;
        const distinctR =
          subUsers.find((u) => u.id !== aHolder)?.id ?? fallbackUserId;
        assignments.push({ userId: distinctR, role: RaciRole.R });
      }
      if (ts.isFinancialControl) {
        const aHolder = assignments.find((a) => a.role === RaciRole.A)?.userId;
        const rConflict = assignments.findIndex(
          (a) => a.role === RaciRole.R && a.userId === aHolder,
        );
        if (rConflict >= 0 && subUsers.some((u) => u.id !== aHolder)) {
          assignments[rConflict].userId = subUsers.find(
            (u) => u.id !== aHolder,
          ).id;
        }
      }

      const due = new Date();
      due.setDate(due.getDate() + (ts.defaultDurationDays || 2));

      return {
        stepOrder: ts.stepOrder,
        title: ts.title,
        description: ts.description ?? undefined,
        isFinancialControl: ts.isFinancialControl,
        blockingConsultation: ts.blockingConsultation,
        dueDate: due.toISOString(),
        assignments,
      };
    });
  }

  private async insertMatrixSteps(
    tx: Prisma.TransactionClient,
    matrixId: string,
    steps: RaciStepInputDto[],
  ) {
    for (const s of steps) {
      const stepId = generateId(ID_PREFIXES.RACISTEP);
      await tx.raciStep.create({
        data: {
          id: stepId,
          matrixId,
          stepOrder: s.stepOrder,
          title: s.title,
          description: s.description,
          isFinancialControl: Boolean(s.isFinancialControl),
          blockingConsultation: Boolean(s.blockingConsultation),
          dueDate: s.dueDate ? new Date(s.dueDate) : null,
          assignments: {
            create: s.assignments.map((a) => ({
              userId: a.userId,
              role: a.role,
            })),
          },
        },
      });
    }
  }

  private async resolveTarget(
    type: 'PROJECT' | 'ORDER' | 'MEETING',
    id: string,
    user: JwtUser,
  ) {
    if (type === 'PROJECT') {
      const p = await this.prisma.raciProject.findUnique({ where: { id } });
      if (!p) throw new NotFoundException('Projet introuvable.');
      assertSubsidiaryAccess(p.subsidiaryId, resolveScopeContext(user));
      return p;
    }
    if (type === 'ORDER') {
      const o = await this.prisma.order.findUnique({ where: { id } });
      if (!o) throw new NotFoundException('Commande introuvable.');
      assertSubsidiaryAccess(o.subsidiaryId, resolveScopeContext(user));
      return o;
    }
    const m = await this.prisma.meeting.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Réunion introuvable.');
    assertSubsidiaryAccess(m.subsidiaryId, resolveScopeContext(user));
    return m;
  }

  private async loadStepOrFail(stepId: string, user: JwtUser) {
    const step = await this.prisma.raciStep.findUnique({
      where: { id: stepId },
      include: {
        matrix: {
          include: {
            project: { select: { id: true, ownerId: true } },
          },
        },
        assignments: true,
        consultations: true,
      },
    });
    if (!step) throw new NotFoundException('Étape RACI introuvable.');
    assertSubsidiaryAccess(step.matrix.subsidiaryId, resolveScopeContext(user));
    return step;
  }

  private async loadActiveLeaveMap(
    subsidiaryId?: string,
  ): Promise<Map<string, ActiveLeaveInfo>> {
    const now = new Date();
    const map = new Map<string, ActiveLeaveInfo>();
    try {
      const leaves = await this.prisma.employeeLeaveRecord.findMany({
        where: {
          startDate: { lte: now },
          endDate: { gte: now },
          ...(subsidiaryId ? { employee: { subsidiaryId } } : {}),
        },
        include: {
          employee: {
            select: { userId: true, email: true, subsidiaryId: true },
          },
        },
      });
      if (!leaves.length) return map;

      const users = await this.prisma.user.findMany({
        where: subsidiaryId ? { subsidiaryId } : undefined,
        select: { id: true, email: true },
      });
      const emailToUserId = new Map(
        users.map((u) => [u.email.toLowerCase(), u.id]),
      );

      for (const l of leaves) {
        const uid =
          l.employee.userId ||
          emailToUserId.get(l.employee.email.toLowerCase());
        if (uid) {
          map.set(uid, {
            onLeave: true,
            leaveType: l.leaveRecordType,
            endDate: l.endDate.toISOString().split('T')[0],
          });
        }
      }
    } catch {
      // Non-blocking leave enrichment
    }
    return map;
  }

  private annotateMatrixLeaves<
    T extends {
      steps: Array<{
        assignments: Array<{
          userId: string;
          delegatedToUserId?: string | null;
          delegatedFrom?: Date | null;
          delegatedUntil?: Date | null;
        }>;
      }>;
    },
  >(matrix: T, leaveMap: Map<string, ActiveLeaveInfo>): T {
    return {
      ...matrix,
      steps: matrix.steps.map((s) => ({
        ...s,
        assignments: s.assignments.map((a) => ({
          ...a,
          leaveInfo: leaveMap.get(a.userId) ?? null,
          delegationActive: isDelegationActive(a),
        })),
      })),
    };
  }

  private async notifyNewMatrix(matrix: {
    id: string;
    title: string;
    steps: Array<{
      title: string;
      assignments: Array<{ userId: string; role: RaciRole }>;
    }>;
  }) {
    if (!this.notifications) return;
    try {
      const notifiedI = new Set<string>();
      for (const step of matrix.steps) {
        for (const a of step.assignments) {
          if (a.role === RaciRole.I && !notifiedI.has(a.userId)) {
            notifiedI.add(a.userId);
            await this.notifications.createNotification(a.userId, {
              title: `Suivi RACI (I) — ${matrix.title}`,
              message: `Vous êtes informé(e) de l'avancement du processus "${matrix.title}".`,
              type: NotificationType.RACI_INFO_UPDATE,
              data: { matrixId: matrix.id },
            });
          } else if (a.role === RaciRole.R) {
            await this.notifications.createNotification(a.userId, {
              title: `Action RACI (R) — ${step.title}`,
              message: `Vous êtes Réalisateur (R) sur "${step.title}" (${matrix.title}).`,
              type: NotificationType.RACI_ACTION_REQUIRED,
              data: { matrixId: matrix.id },
            });
          }
        }
      }
    } catch {
      // Non-blocking
    }
  }

  private async notifyStepTransition(
    step: {
      id: string;
      matrixId: string;
      title: string;
      matrix: { title: string };
      assignments: Array<{
        userId: string;
        role: RaciRole;
        delegatedToUserId?: string | null;
        delegatedFrom?: Date | null;
        delegatedUntil?: Date | null;
      }>;
    },
    updated: { status: RaciStepStatus; reworkReason?: string | null },
    event: 'SUBMITTED' | 'CONSULTATION' | 'APPROVED' | 'REWORK',
  ) {
    if (!this.notifications) return;
    try {
      const now = new Date();
      const targetUserIds = (role: RaciRole) =>
        step.assignments
          .filter((a) => a.role === role)
          .map((a) =>
            isDelegationActive(a, now) && a.delegatedToUserId
              ? a.delegatedToUserId
              : a.userId,
          );

      if (event === 'SUBMITTED') {
        await Promise.all([
          ...targetUserIds(RaciRole.A).map((uid) =>
            this.notifications.createNotification(uid, {
              title: `Approbation RACI requise (A) — ${step.title}`,
              message: `Le livrable de "${step.title}" (${step.matrix.title}) a été soumis pour validation.`,
              type: NotificationType.RACI_ACTION_REQUIRED,
              data: { matrixId: step.matrixId, stepId: step.id },
            }),
          ),
          ...targetUserIds(RaciRole.C).map((uid) =>
            this.notifications.createNotification(uid, {
              title: `Avis consultatif demandé (C) — ${step.title}`,
              message: `Votre avis (Favorable / Avec réserve / Défavorable) est attendu sur "${step.title}".`,
              type: NotificationType.RACI_CONSULTATION_REQUESTED,
              data: { matrixId: step.matrixId, stepId: step.id },
            }),
          ),
        ]);
      }

      if (event === 'REWORK') {
        await Promise.all(
          targetUserIds(RaciRole.R).map((uid) =>
            this.notifications.createNotification(uid, {
              title: `À reprendre (R) — ${step.title}`,
              message: `L'Approbateur (A) demande une reprise : ${updated.reworkReason ?? ''}`,
              type: NotificationType.RACI_ACTION_REQUIRED,
              data: { matrixId: step.matrixId, stepId: step.id },
            }),
          ),
        );
      }

      const iLabels: Record<typeof event, string> = {
        SUBMITTED: 'Livrable soumis pour validation',
        CONSULTATION: 'Nouvel avis consultatif (C) déposé',
        APPROVED: 'Étape approuvée définitivement par (A)',
        REWORK: `Étape renvoyée « À reprendre » : ${updated.reworkReason ?? ''}`,
      };
      await Promise.all(
        targetUserIds(RaciRole.I).map((uid) =>
          this.notifications.createNotification(uid, {
            title: `Suivi RACI (I) — ${step.title}`,
            message: `${step.matrix.title} : ${iLabels[event]}`,
            type: NotificationType.RACI_INFO_UPDATE,
            data: { matrixId: step.matrixId, stepId: step.id },
          }),
        ),
      );
    } catch {
      // Non-blocking
    }
  }
}
