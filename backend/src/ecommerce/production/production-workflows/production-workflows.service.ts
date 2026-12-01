import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { CreateWorkflowDto, UpdateWorkflowDto } from './dto/workflow.dto';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { isSuperAdmin } from 'src/common/auth/role/role-identity';

@Injectable()
export class ProductionWorkflowsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateWorkflowDto, user?: JwtUser) {
    if (user && !isSuperAdmin(user) && !user.subsidiaryId) {
      throw new ForbiddenException('Aucune filiale associée à ce compte.');
    }
    const targetSubsidiaryId =
      user && !isSuperAdmin(user)
        ? user.subsidiaryId
        : (dto.subsidiaryId ?? null);

    if (dto.itemId) {
      const existing = await this.prisma.productionWorkflow.findFirst({
        where: {
          itemId: dto.itemId,
          subsidiaryId: targetSubsidiaryId,
        },
      });
      if (existing) {
        throw new ConflictException(
          targetSubsidiaryId
            ? 'Cette filiale possède déjà une surcharge workflow pour ce service.'
            : 'Ce service a déjà un workflow global de production associé.',
        );
      }
    }

    await this.assertStepMachines(
      dto.steps.map((s) => s.equipmentId),
      targetSubsidiaryId,
    );

    return this.prisma.productionWorkflow.create({
      data: {
        id: generateId(ID_PREFIXES.PRODUCTIONWORKFLOW),
        name: dto.name,
        description: dto.description,
        itemId: dto.itemId ?? null,
        subsidiaryId: targetSubsidiaryId,
        isActive: dto.isActive ?? true,
        steps: {
          create: dto.steps.map((s) => ({
            id: generateId(ID_PREFIXES.PRODUCTIONWORKFLOWSTEP),
            equipmentId: s.equipmentId,
            stepOrder: s.stepOrder,
          })),
        },
      },
      include: this.fullInclude(),
    });
  }

  findAll(subsidiaryId: string | undefined, user: JwtUser) {
    const scope = isSuperAdmin(user) ? subsidiaryId : user.subsidiaryId;
    return this.prisma.productionWorkflow.findMany({
      where:
        isSuperAdmin(user) && !scope
          ? {}
          : {
              OR: [
                { subsidiaryId: null },
                ...(scope ? [{ subsidiaryId: scope }] : []),
              ],
            },
      include: this.fullInclude(),
      orderBy: [{ subsidiaryId: 'asc' }, { name: 'asc' }],
    });
  }

  async findOne(id: string, user?: JwtUser) {
    const wf = await this.prisma.productionWorkflow.findUnique({
      where: { id },
      include: this.fullInclude(),
    });
    const isHidden =
      user &&
      !isSuperAdmin(user) &&
      wf?.subsidiaryId &&
      wf.subsidiaryId !== user.subsidiaryId;
    if (!wf || isHidden) {
      throw new NotFoundException(`Workflow ${id} introuvable.`);
    }
    return wf;
  }

  // Résout d'abord la surcharge filiale, sinon retombe sur le workflow global.
  async resolve(itemId: string, subsidiaryId?: string | null) {
    let wf = subsidiaryId
      ? await this.prisma.productionWorkflow.findFirst({
          where: { itemId, subsidiaryId, isActive: true },
          include: this.fullInclude(),
        })
      : null;

    if (!wf) {
      wf = await this.prisma.productionWorkflow.findFirst({
        where: { itemId, subsidiaryId: null, isActive: true },
        include: this.fullInclude(),
      });
    }

    if (!wf || !wf.isActive) return null;

    return {
      workflowId: wf.id,
      workflowName: wf.name,
      subsidiaryId: wf.subsidiaryId,
      isOverride: Boolean(wf.subsidiaryId),
      steps: wf.steps.map((s) => ({
        equipmentId: s.equipment.id,
        equipmentName: s.equipment.equipmentName,
        subsidiaryId: s.equipment.subsidiaryId,
        subsidiaryName: s.equipment.subsidiary.subsidiaryName,
        stepOrder: s.stepOrder,
        hourlyRate: s.equipment.costConfig?.hourlyRate ?? null,
        isConfigured: s.equipment.costConfig !== null,
      })),
    };
  }

  async update(id: string, dto: UpdateWorkflowDto, user?: JwtUser) {
    const existing = await this.findOne(id);
    this.assertCanManageWorkflow(existing, user);

    const nextItemId = dto.itemId !== undefined ? dto.itemId : existing.itemId;
    const nextSubsidiaryId =
      dto.subsidiaryId !== undefined && (!user || isSuperAdmin(user))
        ? dto.subsidiaryId
        : existing.subsidiaryId;

    if (nextItemId) {
      const conflict = await this.prisma.productionWorkflow.findFirst({
        where: {
          itemId: nextItemId,
          subsidiaryId: nextSubsidiaryId ?? null,
          NOT: { id },
        },
      });
      if (conflict) {
        throw new ConflictException(
          nextSubsidiaryId
            ? 'Cette filiale possède déjà une surcharge workflow pour ce service.'
            : 'Ce service a déjà un autre workflow global de production associé.',
        );
      }
    }

    if (dto.steps !== undefined || nextSubsidiaryId !== existing.subsidiaryId) {
      await this.assertStepMachines(
        (dto.steps ?? existing.steps).map((s) => s.equipmentId),
        nextSubsidiaryId,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.steps !== undefined) {
        await tx.productionWorkflowStep.deleteMany({
          where: { workflowId: id },
        });
        await tx.productionWorkflowStep.createMany({
          data: dto.steps.map((s) => ({
            id: generateId(ID_PREFIXES.PRODUCTIONWORKFLOWSTEP),
            workflowId: id,
            equipmentId: s.equipmentId,
            stepOrder: s.stepOrder,
          })),
        });
      }

      return tx.productionWorkflow.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.description !== undefined && {
            description: dto.description,
          }),
          ...(dto.itemId !== undefined && { itemId: dto.itemId }),
          ...(dto.subsidiaryId !== undefined &&
            (!user || isSuperAdmin(user)) && {
              subsidiaryId: dto.subsidiaryId,
            }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
        include: this.fullInclude(),
      });
    });
  }

  async remove(id: string, user?: JwtUser) {
    const existing = await this.findOne(id);
    this.assertCanManageWorkflow(existing, user);
    return this.prisma.productionWorkflow.delete({ where: { id } });
  }

  // Les commandes d'une filiale n'acceptent que ses propres machines.
  private async assertStepMachines(
    equipmentIds: string[],
    subsidiaryId: string | null | undefined,
  ) {
    if (!subsidiaryId) return;
    const ids = [...new Set(equipmentIds)];
    const count = await this.prisma.equipment.count({
      where: { id: { in: ids }, subsidiaryId, isActive: true },
    });
    if (count !== ids.length) {
      throw new ConflictException(
        'Toutes les machines doivent être actives et appartenir à la filiale.',
      );
    }
  }

  private assertCanManageWorkflow(
    wf: { subsidiaryId: string | null },
    user?: JwtUser,
  ) {
    if (!user || isSuperAdmin(user)) return;
    if (!wf.subsidiaryId || wf.subsidiaryId !== user.subsidiaryId) {
      throw new ForbiddenException(
        'Vous ne pouvez modifier ou supprimer que les surcharges de votre propre filiale.',
      );
    }
  }

  private fullInclude() {
    return {
      item: { select: { id: true, name: true, category: true } },
      subsidiary: { select: { id: true, subsidiaryName: true } },
      steps: {
        include: {
          equipment: {
            include: {
              costConfig: { select: { hourlyRate: true } },
              subsidiary: { select: { id: true, subsidiaryName: true } },
            },
          },
        },
        orderBy: { stepOrder: 'asc' as const },
      },
    };
  }
}
