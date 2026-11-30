import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TaxKind } from '@prisma/client';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { CreateTaxRegimeDto, UpdateTaxRegimeDto } from './dto/tax-regime.dto';

const withAirRate = { airTaxRate: true } as const;

@Injectable()
export class TaxRegimesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.taxRegime.findMany({
      include: withAirRate,
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateTaxRegimeDto) {
    const existing = await this.prisma.taxRegime.findUnique({
      where: { code: dto.code },
    });
    if (existing) throw new ConflictException('Ce code de régime existe déjà.');
    await this.assertAirRate(dto.airTaxRateId);
    return this.prisma.taxRegime.create({ data: dto, include: withAirRate });
  }

  async update(code: string, dto: UpdateTaxRegimeDto) {
    const regime = await this.prisma.taxRegime.findUnique({ where: { code } });
    if (!regime) throw new NotFoundException('Régime fiscal introuvable.');
    if (dto.isActive === false) await this.assertUnused(code);
    await this.assertAirRate(dto.airTaxRateId);
    return this.prisma.taxRegime.update({
      where: { code },
      data: dto,
      include: withAirRate,
    });
  }

  private async assertUnused(code: string) {
    const count = await this.prisma.subsidiary.count({
      where: { taxRegime: code },
    });
    if (count) {
      throw new ConflictException(
        'Ce régime est utilisé par une filiale. Changez d’abord son régime.',
      );
    }
  }

  private async assertAirRate(id?: string | null) {
    if (!id) return;
    const rate = await this.prisma.taxRate.findUnique({ where: { id } });
    if (rate?.kind !== TaxKind.AIR) {
      throw new BadRequestException(
        'Le taux associé à un régime doit être de type AIR.',
      );
    }
  }
}
