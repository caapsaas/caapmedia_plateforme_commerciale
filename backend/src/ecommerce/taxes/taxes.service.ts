import {
  Injectable,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { CreateTaxDto, UpdateTaxDto } from './dto/create-taxe.dto';
import { Prisma, TaxKind } from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { isSuperAdmin } from '../../common/auth/role/role-identity';
import { UpdateTaxSettingDto } from './dto/tax-regime.dto';
import { isEnabledByDefault } from './tax-settings';
import { generateId } from 'src/common/utils/generate-id.util';
import { ID_PREFIXES } from 'src/common/constants/id-prefixes.const';

@Injectable()
export class TaxesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Créer une taxe
   * @param createTaxDto Dto contenant les donnees de la taxe a creer
   * @returns Taxe creee
   */
  async create(createTaxDto: CreateTaxDto) {
    this.assertDefaultAllowed(createTaxDto.kind, createTaxDto.isDefault);
    return this.prisma.$transaction(async (tx) => {
      // Si la nouvelle taxe est définie par défaut, on désactive les autres.
      if (createTaxDto.isDefault) {
        await tx.taxRate.updateMany({
          where: { kind: createTaxDto.kind, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.taxRate.create({
        data: {
          id: generateId(ID_PREFIXES.TAXRATE),
          ...createTaxDto,
          rate: new Prisma.Decimal(createTaxDto.rate),
        },
      });
    });
  }

  /**
   * Recuperer toutes les taxes
   * @returns Liste des taxes
   */
  findAll() {
    return this.prisma.taxRate.findMany({
      orderBy: { taxRatesName: 'asc' },
    });
  }

  /**
   * Recuperer une taxe par son id
   * @param id Id de la taxe a recuperer
   * @returns Taxe trouvee
   */
  findOne(id: string) {
    return this.prisma.taxRate.findUniqueOrThrow({ where: { id } });
  }

  /**
   * Mettre a jour une taxe
   * @param id Id de la taxe a mettre a jour
   * @param updateTaxDto Dto contenant les donnees de la taxe a mettre a jour
   * @returns Taxe mise a jour
   */
  async update(id: string, updateTaxDto: UpdateTaxDto) {
    // Règle : On ne peut pas désactiver manuellement une taxe par défaut.
    // La seule façon de le faire est de définir une autre taxe comme étant par défaut.
    const currentTax = await this.findOne(id);
    this.assertDefaultAllowed(currentTax.kind, updateTaxDto.isDefault);
    if (updateTaxDto.isDefault === false && currentTax.isDefault) {
      throw new BadRequestException(
        'Impossible de désactiver la taxe par défaut. Veuillez définir une autre taxe comme étant par défaut pour la remplacer.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // Si on définit cette taxe comme étant la nouvelle par défaut, on désactive les autres.
      if (updateTaxDto.isDefault) {
        await tx.taxRate.updateMany({
          where: { kind: currentTax.kind, isDefault: true, NOT: { id } },
          data: { isDefault: false },
        });
      }
      return tx.taxRate.update({
        where: { id },
        data: {
          ...updateTaxDto,
          ...(updateTaxDto.rate && {
            rate: new Prisma.Decimal(updateTaxDto.rate),
          }),
        },
      });
    });
  }

  /**
   * Supprimer une taxe
   * @param id Id de la taxe a supprimer
   * @returns Taxe supprimee
   */
  async remove(id: string) {
    const tax = await this.findOne(id);
    if (tax.isDefault) {
      throw new BadRequestException(
        'Impossible de supprimer la taxe par défaut.',
      );
    }
    const [orders, regimes] = await Promise.all([
      this.prisma.order.count({ where: { taxRateId: id } }),
      this.prisma.taxRegime.count({ where: { airTaxRateId: id } }),
    ]);
    if (orders || regimes) {
      throw new ConflictException(
        'Cette taxe est utilisée par une commande ou un régime fiscal.',
      );
    }
    return this.prisma.taxRate.delete({ where: { id } });
  }

  /** Activation et taux effectif de chaque taxe pour une filiale. */
  async findSettings(user: JwtUser, requestedSubsidiaryId?: string) {
    const subsidiaryId = this.resolveSubsidiaryId(user, requestedSubsidiaryId);
    const [subsidiary, defaults] = await Promise.all([
      this.prisma.subsidiary.findUniqueOrThrow({
        where: { id: subsidiaryId },
        select: {
          taxSettings: true,
          taxRegimeConfig: { include: { airTaxRate: true } },
        },
      }),
      this.prisma.taxRate.findMany({ where: { isDefault: true } }),
    ]);

    return Object.values(TaxKind).map((kind) => {
      // L'AIR dépend du régime de la filiale ; les autres, du taux par défaut.
      const tax =
        kind === TaxKind.AIR
          ? subsidiary.taxRegimeConfig?.airTaxRate
          : defaults.find((rate) => rate.kind === kind);
      return {
        kind,
        isEnabled:
          subsidiary.taxSettings.find((setting) => setting.kind === kind)
            ?.isEnabled ?? isEnabledByDefault(kind),
        taxName: tax?.taxRatesName ?? null,
        rate: tax ? Number(tax.rate) : null,
      };
    });
  }

  async updateSetting(
    kind: TaxKind,
    { isEnabled, subsidiaryId: requestedId }: UpdateTaxSettingDto,
    user: JwtUser,
  ) {
    const subsidiaryId = this.resolveSubsidiaryId(user, requestedId);
    await this.prisma.subsidiaryTaxSetting.upsert({
      where: { subsidiaryId_kind: { subsidiaryId, kind } },
      create: { subsidiaryId, kind, isEnabled },
      update: { isEnabled },
    });
    return this.findSettings(user, subsidiaryId);
  }

  private resolveSubsidiaryId(user: JwtUser, requestedId?: string): string {
    const subsidiaryId =
      (isSuperAdmin(user) && requestedId?.trim()) || user.subsidiaryId;
    if (!subsidiaryId) throw new BadRequestException('Filiale requise.');
    return subsidiaryId;
  }

  private assertDefaultAllowed(kind: TaxKind, isDefault?: boolean) {
    if (kind === TaxKind.AIR && isDefault) {
      throw new BadRequestException(
        'Le taux d’AIR se choisit par régime fiscal, pas par défaut.',
      );
    }
  }
}
