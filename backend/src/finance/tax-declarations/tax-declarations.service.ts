import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TaxDeclarationStatus, UserRole } from '@prisma/client';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  assertSubsidiaryAccess,
  resolveEffectiveSubsidiaryId,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import {
  DeclarationPeriodDto,
  ListDeclarationsQueryDto,
  PayDeclarationDto,
  TeledeclareDto,
} from './dto/tax-declaration.dto';
import { TaxDeclarationCalculatorService } from './tax-declaration-calculator.service';
import { TaxDeclarationPaymentService } from './tax-declaration-payment.service';

const GLOBAL_SCOPE_ROLES = [UserRole.FINANCIAL_DIRECTOR];

/**
 * Cycle d'une déclaration : calculée → télédéclarée (n° DGI/CNPS) →
 * approuvée par la direction financière → payée.
 */
@Injectable()
export class TaxDeclarationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: TaxDeclarationCalculatorService,
    private readonly payments: TaxDeclarationPaymentService,
  ) {}

  async list(user: JwtUser, query: ListDeclarationsQueryDto) {
    const subsidiaryId = this.subsidiaryOf(user, query.subsidiaryId);
    return this.prisma.taxDeclaration.findMany({
      where: { year: query.year, ...(subsidiaryId ? { subsidiaryId } : {}) },
      include: { subsidiary: { select: { subsidiaryName: true } } },
      orderBy: [{ month: 'desc' }, { type: 'asc' }],
    });
  }

  async compute(user: JwtUser, dto: DeclarationPeriodDto) {
    const subsidiaryId =
      this.subsidiaryOf(user, dto.subsidiaryId) ?? user.subsidiaryId;
    return this.calculator.computeMonth(subsidiaryId, dto.year, dto.month);
  }

  async teledeclare(user: JwtUser, id: string, dto: TeledeclareDto) {
    const declaration = await this.load(user, id);
    if (declaration.declaredAt) {
      throw new ConflictException('Cette déclaration est déjà télédéclarée.');
    }
    return this.prisma.taxDeclaration.update({
      where: { id },
      data: {
        status: TaxDeclarationStatus.TELEDECLARED,
        declarationNumber: dto.declarationNumber.trim(),
        declaredAt: new Date(),
        declaredById: user.id,
      },
    });
  }

  async approve(user: JwtUser, id: string) {
    const declaration = await this.load(user, id);
    if (!declaration.declaredAt || declaration.approvedAt) {
      throw new ConflictException(
        'Seule une déclaration télédéclarée et non approuvée peut être approuvée.',
      );
    }
    return this.prisma.taxDeclaration.update({
      where: { id },
      data: {
        status: TaxDeclarationStatus.APPROVED,
        approvedAt: new Date(),
        approvedById: user.id,
      },
    });
  }

  async pay(user: JwtUser, id: string, dto: PayDeclarationDto) {
    const declaration = await this.load(user, id);
    return this.payments.pay(user, declaration, dto);
  }

  private subsidiaryOf(user: JwtUser, requested?: string) {
    const ctx = resolveScopeContext(user, GLOBAL_SCOPE_ROLES);
    return resolveEffectiveSubsidiaryId(ctx, requested);
  }

  private async load(user: JwtUser, id: string) {
    const declaration = await this.prisma.taxDeclaration.findUnique({
      where: { id },
    });
    if (!declaration) throw new NotFoundException('Déclaration introuvable.');
    assertSubsidiaryAccess(
      declaration.subsidiaryId,
      resolveScopeContext(user, GLOBAL_SCOPE_ROLES),
    );
    return declaration;
  }
}
