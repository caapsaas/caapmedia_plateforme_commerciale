import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { UpsertEquipmentCostDto } from './dto/upsert-equipment-cost.dto';
import { Prisma, UserRole } from '@prisma/client';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';

@Injectable()
export class EquipmentCostConfigService {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(dto: UpsertEquipmentCostDto, user: JwtUser) {
    const equipment = await this.prisma.equipment.findUnique({
      where: { id: dto.equipmentId },
    });
    if (!equipment) {
      throw new NotFoundException(`Équipement ${dto.equipmentId} introuvable.`);
    }

    return this.prisma.equipementCostConfig.upsert({
      where: { equipmentId: dto.equipmentId },
      create: {
        id: generateId(ID_PREFIXES.EQUIPEMENTCOSTCONFIG),
        equipmentId: dto.equipmentId,
        hourlyRate: new Prisma.Decimal(dto.hourlyRate),
        updatedById: user.id,
      },
      update: {
        hourlyRate: new Prisma.Decimal(dto.hourlyRate),
        updatedById: user.id,
      },
      include: { equipment: true },
    });
  }

  async findAll(subsidiaryId?: string, user?: JwtUser) {
    const isSuperAdmin =
      user?.role === UserRole.SUPER_ADMIN ||
      user?.roles?.includes(UserRole.SUPER_ADMIN);

    const subsidiaryFilter = isSuperAdmin
      ? subsidiaryId
        ? { subsidiaryId }
        : {}
      : { subsidiaryId: user?.subsidiaryId };

    const equipments = await this.prisma.equipment.findMany({
      where: subsidiaryFilter,
      include: {
        costConfig: true,
        subsidiary: { select: { id: true, subsidiaryName: true } },
      },
      orderBy: [
        { subsidiary: { subsidiaryName: 'asc' } },
        { equipmentName: 'asc' },
      ],
    });

    return equipments.map((eq) => ({
      id: eq.id,
      equipmentName: eq.equipmentName,
      status: eq.status,
      subsidiaryId: eq.subsidiaryId,
      subsidiaryName: eq.subsidiary.subsidiaryName,
      hourlyRate: eq.costConfig?.hourlyRate ?? null,
      costConfigId: eq.costConfig?.id ?? null,
      isConfigured: eq.costConfig !== null,
    }));
  }

  async findOne(equipmentId: string) {
    const equipment = await this.prisma.equipment.findUnique({
      where: { id: equipmentId },
      include: {
        costConfig: true,
        subsidiary: { select: { id: true, subsidiaryName: true } },
      },
    });
    if (!equipment)
      throw new NotFoundException(`Équipement ${equipmentId} introuvable.`);

    return {
      id: equipment.id,
      equipmentName: equipment.equipmentName,
      status: equipment.status,
      subsidiaryId: equipment.subsidiaryId,
      subsidiaryName: equipment.subsidiary.subsidiaryName,
      hourlyRate: equipment.costConfig?.hourlyRate ?? null,
      isConfigured: equipment.costConfig !== null,
    };
  }

  async findConfigured(
    subsidiaryId?: string,
    user?: JwtUser,
    includeUnpriced = false,
  ) {
    const role = user?.activeRole ?? user?.role ?? user?.userRole;
    const isCashier = role === UserRole.CAISSIER;
    if (isCashier && !user?.subsidiaryId) {
      throw new ForbiddenException(
        'Filiale requise pour consulter les machines.',
      );
    }
    // Un caissier ne consulte que les machines opérationnelles de sa filiale,
    // même si un subsidiaryId différent est fourni dans la requête.
    const scopedSubsidiaryId = isCashier ? user.subsidiaryId : subsidiaryId;
    const configuredCost = { costConfig: { isNot: null } };
    let costFilter: Prisma.EquipmentWhereInput = configuredCost;
    if (includeUnpriced && (isCashier || role === UserRole.SUPER_ADMIN)) {
      costFilter = {};
    } else if (includeUnpriced && user?.subsidiaryId) {
      costFilter = {
        OR: [configuredCost, { subsidiaryId: user.subsidiaryId }],
      };
    }
    const equipments = await this.prisma.equipment.findMany({
      where: {
        ...(scopedSubsidiaryId ? { subsidiaryId: scopedSubsidiaryId } : {}),
        ...costFilter,
        status: 'OPERATIONAL',
        isActive: true,
      },
      include: {
        costConfig: true,
        subsidiary: { select: { id: true, subsidiaryName: true } },
      },
      orderBy: { equipmentName: 'asc' },
    });

    return equipments.map((eq) => ({
      id: eq.id,
      equipmentName: eq.equipmentName,
      status: eq.status,
      subsidiaryId: eq.subsidiaryId,
      subsidiaryName: eq.subsidiary.subsidiaryName,
      hourlyRate: eq.costConfig?.hourlyRate ?? null,
      costConfigId: eq.costConfig?.id ?? null,
    }));
  }
}
