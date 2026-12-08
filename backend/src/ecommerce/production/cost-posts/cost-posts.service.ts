import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CostPostKind, ItemType, Prisma } from '@prisma/client';
import { ID_PREFIXES } from '../../../common/constants/id-prefixes.const';
import { generateId } from '../../../common/utils/generate-id.util';
import { PrismaService } from '../../../common/utils/prisma/prisma.service';
import {
  CreateCostPostDto,
  SetCostPostRateDto,
  UpdateCostPostDto,
} from './dto/cost-post.dto';

/** Postes dont le tarif est saisi par filiale ; les autres le lisent ailleurs. */
export const RATED_KINDS: readonly CostPostKind[] = [
  CostPostKind.PER_PIECE,
  CostPostKind.PER_UNIT,
  CostPostKind.FLAT,
];

const withLinks = {
  materialItem: { select: { id: true, name: true } },
  equipment: { select: { id: true, equipmentName: true } },
} as const;

type CostPostRow = Prisma.CostPostGetPayload<{ include: typeof withLinks }>;

export interface CostPostView {
  id: string;
  code: string | null;
  label: string;
  kind: CostPostKind;
  unitLabel: string | null;
  displayOrder: number;
  isActive: boolean;
  materialItem: { id: string; name: string } | null;
  equipment: { id: string; equipmentName: string } | null;
  /** Tarif de la filiale active (postes PER_PIECE / PER_UNIT / FLAT). */
  rate: number | null;
  /** Prix lu ailleurs : coût moyen de la matière ou taux horaire de la machine. */
  referenceCost: number | null;
}

const blankToNull = (value?: string | null) => value?.trim() || null;

@Injectable()
export class CostPostsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    subsidiaryId: string,
    includeInactive: boolean,
  ): Promise<CostPostView[]> {
    const posts = await this.prisma.costPost.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: withLinks,
      orderBy: [{ displayOrder: 'asc' }, { label: 'asc' }],
    });
    const [rates, materials, machines] = await Promise.all([
      this.ratesFor(posts, subsidiaryId),
      this.materialCostsFor(posts, subsidiaryId),
      this.machineRatesFor(posts),
    ]);
    return posts.map((post) => ({
      ...toView(post),
      rate: rates.get(post.id) ?? null,
      referenceCost:
        (post.materialItemId && materials.get(post.materialItemId)) ||
        (post.equipmentId && machines.get(post.equipmentId)) ||
        null,
    }));
  }

  async create(dto: CreateCostPostDto) {
    const links = await this.checkedLinks(dto, dto.kind);
    const last = await this.prisma.costPost.aggregate({
      _max: { displayOrder: true },
    });
    return this.prisma.costPost.create({
      data: {
        id: generateId(ID_PREFIXES.COSTPOST),
        label: dto.label.trim(),
        kind: dto.kind,
        ...links,
        displayOrder: dto.displayOrder ?? (last._max.displayOrder ?? -1) + 1,
        isActive: dto.isActive ?? true,
      },
      include: withLinks,
    });
  }

  async update(id: string, dto: UpdateCostPostDto) {
    const post = await this.findOrFail(id);
    const links = await this.checkedLinks(dto, dto.kind ?? post.kind, post);
    return this.prisma.costPost.update({
      where: { id },
      data: {
        ...links,
        ...(dto.label !== undefined && { label: dto.label.trim() }),
        ...(dto.kind !== undefined && { kind: dto.kind }),
        ...(dto.displayOrder !== undefined && {
          displayOrder: dto.displayOrder,
        }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      include: withLinks,
    });
  }

  // Un poste repris dans un devis se désactive : on ne le supprime pas.
  async remove(id: string) {
    await this.findOrFail(id);
    const used = await this.prisma.quoteCostLine.count({
      where: { costPostId: id },
    });
    if (used) {
      throw new ConflictException(
        'Ce poste figure sur des devis : désactivez-le plutôt.',
      );
    }
    await this.prisma.costPost.delete({ where: { id } });
  }

  async reorder(ids: string[]) {
    const found = await this.prisma.costPost.count({
      where: { id: { in: ids } },
    });
    if (found !== ids.length) {
      throw new BadRequestException('Liste de postes inconnue.');
    }
    await this.prisma.$transaction(
      ids.map((id, displayOrder) =>
        this.prisma.costPost.update({ where: { id }, data: { displayOrder } }),
      ),
    );
  }

  async setRate(id: string, subsidiaryId: string, dto: SetCostPostRateDto) {
    const post = await this.findOrFail(id);
    if (!RATED_KINDS.includes(post.kind)) {
      throw new BadRequestException(
        'Ce poste n’a pas de tarif : son prix vient du stock ou de la machine.',
      );
    }
    const saved = await this.prisma.costPostRate.upsert({
      where: { costPostId_subsidiaryId: { costPostId: id, subsidiaryId } },
      create: {
        id: generateId(ID_PREFIXES.COSTPOSTRATE),
        costPostId: id,
        subsidiaryId,
        rate: dto.rate,
      },
      update: { rate: dto.rate },
    });
    return { costPostId: id, subsidiaryId, rate: Number(saved.rate) };
  }

  private async findOrFail(id: string) {
    const post = await this.prisma.costPost.findUnique({ where: { id } });
    if (!post) throw new NotFoundException('Poste de coût introuvable.');
    return post;
  }

  /**
   * Normalise code, unité et liens, et vérifie qu'ils vont avec le type :
   * un poste ne garde que le lien utile (matière OU machine).
   */
  private async checkedLinks(
    dto: UpdateCostPostDto,
    kind: CostPostKind,
    current?: {
      id: string;
      materialItemId: string | null;
      equipmentId: string | null;
    },
  ) {
    const code = dto.code === undefined ? undefined : blankToNull(dto.code);
    const materialItemId =
      dto.materialItemId === undefined
        ? (current?.materialItemId ?? null)
        : blankToNull(dto.materialItemId);
    const equipmentId =
      dto.equipmentId === undefined
        ? (current?.equipmentId ?? null)
        : blankToNull(dto.equipmentId);
    const links = {
      ...(code !== undefined && { code }),
      ...(dto.unitLabel !== undefined && {
        unitLabel: blankToNull(dto.unitLabel),
      }),
      materialItemId: kind === CostPostKind.MATERIAL ? materialItemId : null,
      equipmentId: kind === CostPostKind.MACHINE ? equipmentId : null,
    };
    if (kind === CostPostKind.MACHINE && !links.equipmentId) {
      throw new BadRequestException('Un poste machine doit viser une machine.');
    }
    await Promise.all([
      this.assertMaterial(links.materialItemId),
      this.assertEquipment(links.equipmentId),
      this.assertCodeFree(code, current?.id),
    ]);
    return links;
  }

  private async assertMaterial(itemId: string | null) {
    if (!itemId) return;
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (item?.type !== ItemType.STOCK_PRODUCT) {
      throw new BadRequestException('La matière doit être un article stocké.');
    }
  }

  private async assertEquipment(equipmentId: string | null) {
    if (!equipmentId) return;
    const found = await this.prisma.equipment.count({
      where: { id: equipmentId },
    });
    if (!found) throw new BadRequestException('Machine introuvable.');
  }

  private async assertCodeFree(
    code: string | null | undefined,
    selfId?: string,
  ) {
    if (!code) return;
    const taken = await this.prisma.costPost.count({
      where: { code, ...(selfId && { id: { not: selfId } }) },
    });
    if (taken) throw new ConflictException('Ce code est déjà utilisé.');
  }

  private async ratesFor(posts: CostPostRow[], subsidiaryId: string) {
    const rows = await this.prisma.costPostRate.findMany({
      where: { subsidiaryId, costPostId: { in: posts.map((p) => p.id) } },
    });
    return new Map(rows.map((row) => [row.costPostId, Number(row.rate)]));
  }

  private async materialCostsFor(posts: CostPostRow[], subsidiaryId: string) {
    const itemIds = posts.flatMap((p) => p.materialItemId ?? []);
    if (!itemIds.length) return new Map<string, number>();
    const rows = await this.prisma.itemStock.findMany({
      where: { subsidiaryId, itemId: { in: itemIds } },
    });
    return new Map(rows.map((row) => [row.itemId, Number(row.averageCost)]));
  }

  private async machineRatesFor(posts: CostPostRow[]) {
    const equipmentIds = posts.flatMap((p) => p.equipmentId ?? []);
    if (!equipmentIds.length) return new Map<string, number>();
    const rows = await this.prisma.equipementCostConfig.findMany({
      where: { equipmentId: { in: equipmentIds } },
    });
    return new Map(
      rows.map((row) => [row.equipmentId, Number(row.hourlyRate)]),
    );
  }
}

function toView(
  post: CostPostRow,
): Omit<CostPostView, 'rate' | 'referenceCost'> {
  return {
    id: post.id,
    code: post.code,
    label: post.label,
    kind: post.kind,
    unitLabel: post.unitLabel,
    displayOrder: post.displayOrder,
    isActive: post.isActive,
    materialItem: post.materialItem,
    equipment: post.equipment,
  };
}
