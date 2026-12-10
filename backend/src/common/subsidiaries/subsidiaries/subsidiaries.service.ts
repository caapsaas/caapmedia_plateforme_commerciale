import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../utils/prisma/prisma.service';
import { deriveSubsidiaryCode } from './subsidiary-code';
import { LoggerService } from '../../utils/logger/logger.service';
import { FileUploadService } from '../../utils/file-upload.service';
import { Prisma, UserRole } from '@prisma/client';
import { generateId } from '../../utils/generate-id.util';
import { ID_PREFIXES } from '../../constants/id-prefixes.const';
import { PaginationQueryDto } from '../../pagination/dto/pagination-query.dto';
import { paginate } from '../../pagination/pagination';
import { getActiveRole, isSuperAdmin } from '../../auth/role/role-identity';
import type { ScopableUser } from '../../utils/subsidiary-scope';

const LETTERHEAD_FIELDS = [
  'legalName',
  'brandName',
  'activityLine1',
  'activityLine2',
  'documentPhone',
  'documentEmail',
] as const;
type LetterheadInput = Partial<
  Record<(typeof LETTERHEAD_FIELDS)[number], string | null>
>;

// A blank field is stored as null so documents fall back to the subsidiary's
// name, phone and email.
function letterheadData(data: LetterheadInput): LetterheadInput {
  const result: LetterheadInput = {};
  for (const field of LETTERHEAD_FIELDS) {
    if (data[field] !== undefined) result[field] = data[field]?.trim() || null;
  }
  return result;
}

@Injectable()
export class SubsidiaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: LoggerService,
    private readonly fileUploadService: FileUploadService,
  ) {}

  private hasAdminPrivileges(currentUser?: {
    role?: UserRole;
    roles?: UserRole[];
  }): boolean {
    const callerRoles = currentUser?.roles?.length
      ? currentUser.roles
      : currentUser?.role
        ? [currentUser.role]
        : [];
    return (
      callerRoles.includes(UserRole.ADMIN) ||
      callerRoles.includes(UserRole.SUPER_ADMIN)
    );
  }

  private hasSuperAdminPrivileges(currentUser?: {
    role?: UserRole;
    roles?: UserRole[];
  }): boolean {
    const callerRoles = currentUser?.roles?.length
      ? currentUser.roles
      : currentUser?.role
        ? [currentUser.role]
        : [];
    return callerRoles.includes(UserRole.SUPER_ADMIN);
  }

  private async resolveNewCode(name: string, requested?: string) {
    if (requested) {
      await this.assertCodeAvailable(requested);
      return requested;
    }
    const existing = await this.prisma.subsidiary.findMany({
      where: { code: { not: null } },
      select: { code: true },
    });
    return deriveSubsidiaryCode(
      name,
      existing.flatMap(({ code }) => code ?? []),
    );
  }

  private async assertCodeAvailable(code: string) {
    const owner = await this.prisma.subsidiary.findUnique({ where: { code } });
    if (owner) {
      throw new ConflictException('Ce code est déjà utilisé par une filiale.');
    }
  }

  // Le code figure dans les numéros fiscaux, qui doivent rester continus.
  private async assertCodeEditable(subsidiaryId: string) {
    const numbered = await this.prisma.fiscalDocumentSequence.count({
      where: { subsidiaryId },
    });
    if (numbered) {
      throw new ConflictException(
        'Le code ne peut plus changer : des documents numérotés l’utilisent déjà.',
      );
    }
  }

  async createSubsidiary(
    data: LetterheadInput & {
      subsidiaryName: string;
      logoSvg?: string;
      address: string;
      phone: string;
      email: string;
      niu: string;
      rccm: string;
      taxCenter?: string;
      taxRegime?: string;
      code?: string;
      bankName: string;
      accountNumber: string;
      swiftCode: string;
      shareCapital: number;
      taxRate?: number;
      isHeadquarter?: boolean;
      expenseBoxUnitLimit?: number | null;
      expenseBoxImprestCeiling?: number | null;
      safeMakerCheckerThreshold?: number | null;
      latitude?: number | null;
      longitude?: number | null;
      geofenceRadius?: number;
      maxGpsAccuracyMeters?: number;
      attendanceRequirePin?: boolean;
      attendanceRequireGeofence?: boolean;
      attendanceStartTime?: string;
      lateToleranceMinutes?: number;
    },
    currentUser: {
      id: string;
      role?: UserRole;
      roles?: UserRole[];
      subsidiaryId: string;
    },
  ) {
    // Vérifier les autorisations (seul ADMIN ou SUPER_ADMIN peut créer une filiale)
    if (!this.hasSuperAdminPrivileges(currentUser)) {
      this.logger.error(
        `User ${currentUser.id} is not authorized to create a subsidiary`,
        'SubsidiaryService',
      );
      throw new ForbiddenException(
        'You are not authorized to create a subsidiary',
      );
    }

    // Vérifier si l'email est déjà utilisé
    const existingSubsidiary = await this.prisma.subsidiary.findUnique({
      where: { email: data.email },
    });
    if (existingSubsidiary) {
      this.logger.error(
        `Subsidiary with email ${data.email} already exists`,
        'SubsidiaryService',
      );
      throw new ConflictException('Email already in use');
    }

    // Créer la filiale
    const subsidiary = await this.prisma.subsidiary.create({
      data: {
        id: generateId(ID_PREFIXES.SUBSIDIARY),
        subsidiaryName: data.subsidiaryName,
        logoSvg: data.logoSvg || '',
        address: data.address,
        phone: data.phone,
        email: data.email,
        niu: data.niu,
        rccm: data.rccm,
        ...letterheadData(data),
        taxCenter: data.taxCenter ?? null,
        taxRegime: data.taxRegime || null,
        code: await this.resolveNewCode(data.subsidiaryName, data.code),
        bankName: data.bankName,
        accountNumber: data.accountNumber,
        swiftCode: data.swiftCode,
        shareCapital: Number(data.shareCapital),
        taxRate: data.taxRate !== undefined ? data.taxRate : 0.3,
        isHeadquarter: data.isHeadquarter ?? false,
        expenseBoxUnitLimit: data.expenseBoxUnitLimit ?? null,
        expenseBoxImprestCeiling: data.expenseBoxImprestCeiling ?? null,
        safeMakerCheckerThreshold: data.safeMakerCheckerThreshold ?? null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        geofenceRadius: data.geofenceRadius ?? 100,
        maxGpsAccuracyMeters: data.maxGpsAccuracyMeters ?? 200,
        attendanceRequirePin: data.attendanceRequirePin ?? false,
        attendanceRequireGeofence: data.attendanceRequireGeofence ?? true,
        attendanceStartTime: data.attendanceStartTime ?? '08:30',
        lateToleranceMinutes: data.lateToleranceMinutes ?? 0,
      },
    });

    this.logger.log(
      `Subsidiary ${subsidiary.subsidiaryName} created successfully`,
      'SubsidiaryService',
    );
    return {
      id: subsidiary.id,
      subsidiaryName: subsidiary.subsidiaryName,
      name: subsidiary.subsidiaryName,
      logoSvg: subsidiary.logoSvg,
      email: subsidiary.email,
      address: subsidiary.address,
      phone: subsidiary.phone,
      niu: subsidiary.niu,
      rccm: subsidiary.rccm,
      taxCenter: subsidiary.taxCenter,
      taxRegime: subsidiary.taxRegime,
      code: subsidiary.code,
      bankName: subsidiary.bankName,
      accountNumber: subsidiary.accountNumber,
      swiftCode: subsidiary.swiftCode,
      legalName: subsidiary.legalName,
      brandName: subsidiary.brandName,
      activityLine1: subsidiary.activityLine1,
      activityLine2: subsidiary.activityLine2,
      documentPhone: subsidiary.documentPhone,
      documentEmail: subsidiary.documentEmail,
      shareCapital: Number(subsidiary.shareCapital),
      taxRate: subsidiary.taxRate.toNumber(),
      isHeadquarter: subsidiary.isHeadquarter,
      expenseBoxUnitLimit:
        subsidiary.expenseBoxUnitLimit != null
          ? Number(subsidiary.expenseBoxUnitLimit)
          : null,
      expenseBoxImprestCeiling:
        subsidiary.expenseBoxImprestCeiling != null
          ? Number(subsidiary.expenseBoxImprestCeiling)
          : null,
      safeMakerCheckerThreshold:
        subsidiary.safeMakerCheckerThreshold != null
          ? Number(subsidiary.safeMakerCheckerThreshold)
          : null,
      latitude: subsidiary.latitude,
      longitude: subsidiary.longitude,
      geofenceRadius: subsidiary.geofenceRadius,
      maxGpsAccuracyMeters: subsidiary.maxGpsAccuracyMeters,
      attendanceRequirePin: subsidiary.attendanceRequirePin,
      attendanceRequireGeofence: subsidiary.attendanceRequireGeofence,
      attendanceStartTime: subsidiary.attendanceStartTime,
      lateToleranceMinutes: subsidiary.lateToleranceMinutes,
    };
  }

  async updateSubsidiary(
    id: string,
    data: LetterheadInput & {
      subsidiaryName?: string;
      logoSvg?: string;
      address?: string;
      phone?: string;
      email?: string;
      niu?: string;
      rccm?: string;
      taxCenter?: string;
      taxRegime?: string;
      code?: string;
      bankName?: string;
      accountNumber?: string;
      swiftCode?: string;
      shareCapital?: number;
      taxRate?: number;
      isHeadquarter?: boolean;
      expenseBoxUnitLimit?: number | null;
      expenseBoxImprestCeiling?: number | null;
      safeMakerCheckerThreshold?: number | null;
      latitude?: number | null;
      longitude?: number | null;
      geofenceRadius?: number;
      maxGpsAccuracyMeters?: number;
      attendanceRequirePin?: boolean;
      attendanceRequireGeofence?: boolean;
      attendanceStartTime?: string;
      lateToleranceMinutes?: number;
    },
    currentUser: {
      id: string;
      role?: UserRole;
      roles?: UserRole[];
      subsidiaryId: string;
    },
  ) {
    // Vérifier si la filiale existe
    const subsidiary = await this.prisma.subsidiary.findUnique({
      where: { id },
    });
    if (!subsidiary) {
      this.logger.error(
        `Subsidiary with ID ${id} not found`,
        'SubsidiaryService',
      );
      throw new NotFoundException('Subsidiary not found');
    }

    // Vérifier les autorisations
    if (!this.hasSuperAdminPrivileges(currentUser)) {
      this.logger.error(
        `User ${currentUser.id} is not authorized to update subsidiary ${id}`,
        'SubsidiaryService',
      );
      throw new ForbiddenException(
        'You are not authorized to update this subsidiary',
      );
    }

    // Vérifier si le nouvel email est déjà utilisé (si fourni)
    if (data.email && data.email !== subsidiary.email) {
      const existingSubsidiary = await this.prisma.subsidiary.findUnique({
        where: { email: data.email },
      });
      if (existingSubsidiary) {
        this.logger.error(
          `Email ${data.email} is already in use`,
          'SubsidiaryService',
        );
        throw new ConflictException('Email already in use');
      }
    }

    if (data.code && data.code !== subsidiary.code) {
      await this.assertCodeEditable(id);
      await this.assertCodeAvailable(data.code);
    }

    // Mettre à jour la filiale
    const updatedSubsidiary = await this.prisma.subsidiary.update({
      where: { id },
      data: {
        ...data,
        ...letterheadData(data),
        // Chaîne vide = régime non défini (clé étrangère).
        ...(data.taxRegime !== undefined && {
          taxRegime: data.taxRegime || null,
        }),
        shareCapital:
          data.shareCapital !== undefined
            ? Number(data.shareCapital)
            : undefined,
      },
    });

    this.logger.log(
      `Subsidiary ${id} updated successfully`,
      'SubsidiaryService',
    );
    return {
      id: updatedSubsidiary.id,
      subsidiaryName: updatedSubsidiary.subsidiaryName,
      name: updatedSubsidiary.subsidiaryName,
      logoSvg: updatedSubsidiary.logoSvg,
      email: updatedSubsidiary.email,
      address: updatedSubsidiary.address,
      phone: updatedSubsidiary.phone,
      niu: updatedSubsidiary.niu,
      rccm: updatedSubsidiary.rccm,
      taxCenter: updatedSubsidiary.taxCenter,
      taxRegime: updatedSubsidiary.taxRegime,
      code: updatedSubsidiary.code,
      bankName: updatedSubsidiary.bankName,
      accountNumber: updatedSubsidiary.accountNumber,
      swiftCode: updatedSubsidiary.swiftCode,
      legalName: updatedSubsidiary.legalName,
      brandName: updatedSubsidiary.brandName,
      activityLine1: updatedSubsidiary.activityLine1,
      activityLine2: updatedSubsidiary.activityLine2,
      documentPhone: updatedSubsidiary.documentPhone,
      documentEmail: updatedSubsidiary.documentEmail,
      shareCapital: Number(updatedSubsidiary.shareCapital),
      taxRate: updatedSubsidiary.taxRate.toNumber(),
      isHeadquarter: updatedSubsidiary.isHeadquarter,
      expenseBoxUnitLimit:
        updatedSubsidiary.expenseBoxUnitLimit != null
          ? Number(updatedSubsidiary.expenseBoxUnitLimit)
          : null,
      expenseBoxImprestCeiling:
        updatedSubsidiary.expenseBoxImprestCeiling != null
          ? Number(updatedSubsidiary.expenseBoxImprestCeiling)
          : null,
      safeMakerCheckerThreshold:
        updatedSubsidiary.safeMakerCheckerThreshold != null
          ? Number(updatedSubsidiary.safeMakerCheckerThreshold)
          : null,
      latitude: updatedSubsidiary.latitude,
      longitude: updatedSubsidiary.longitude,
      geofenceRadius: updatedSubsidiary.geofenceRadius,
      maxGpsAccuracyMeters: updatedSubsidiary.maxGpsAccuracyMeters,
      attendanceRequirePin: updatedSubsidiary.attendanceRequirePin,
      attendanceRequireGeofence: updatedSubsidiary.attendanceRequireGeofence,
      attendanceStartTime: updatedSubsidiary.attendanceStartTime,
      lateToleranceMinutes: updatedSubsidiary.lateToleranceMinutes,
    };
  }

  async uploadLogo(
    id: string,
    file: Express.Multer.File,
    currentUser: {
      id: string;
      role?: UserRole;
      roles?: UserRole[];
      subsidiaryId: string;
    },
  ) {
    const subsidiary = await this.prisma.subsidiary.findUnique({
      where: { id },
    });
    if (!subsidiary) {
      throw new NotFoundException('Subsidiary not found');
    }

    if (!this.hasSuperAdminPrivileges(currentUser)) {
      throw new ForbiddenException(
        'You are not authorized to update this subsidiary logo',
      );
    }

    if (!file || !file.buffer) {
      throw new BadRequestException('Aucun fichier fourni pour le logo');
    }

    const { url } = await this.fileUploadService.uploadFile(
      file.buffer,
      file.originalname,
      {
        subfolder: 'subsidiaries',
        maxSizeMb: 5,
        allowedMimes: [
          'image/jpeg',
          'image/png',
          'image/jpg',
          'image/svg+xml',
          'image/webp',
        ],
      },
    );

    const updated = await this.prisma.subsidiary.update({
      where: { id },
      data: { logoSvg: url },
    });

    return {
      id: updated.id,
      subsidiaryName: updated.subsidiaryName,
      name: updated.subsidiaryName,
      logoSvg: updated.logoSvg,
    };
  }

  async deleteSubsidiary(
    id: string,
    currentUser: {
      id: string;
      role?: UserRole;
      roles?: UserRole[];
      subsidiaryId: string;
    },
  ) {
    // Vérifier si la filiale existe
    const subsidiary = await this.prisma.subsidiary.findUnique({
      where: { id },
    });
    if (!subsidiary) {
      this.logger.error(
        `Subsidiary with ID ${id} not found`,
        'SubsidiaryService',
      );
      throw new NotFoundException('Subsidiary not found');
    }

    // Vérifier les autorisations (seul ADMIN ou SUPER_ADMIN peut supprimer)
    if (!this.hasSuperAdminPrivileges(currentUser)) {
      this.logger.error(
        `User ${currentUser.id} is not authorized to delete subsidiary ${id}`,
        'SubsidiaryService',
      );
      throw new ForbiddenException(
        'You are not authorized to delete this subsidiary',
      );
    }

    // Vérifier si des utilisateurs sont rattachés à cette filiale
    const userCount = await this.prisma.user.count({
      where: { subsidiaryId: id },
    });
    if (userCount > 0) {
      throw new BadRequestException(
        `Impossible de supprimer la filiale car ${userCount} utilisateur(s) lui sont actuellement rattaché(s). Veuillez d'abord réassigner ou supprimer ces utilisateurs.`,
      );
    }

    // Supprimer la filiale
    try {
      await this.prisma.subsidiary.delete({ where: { id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException(
          'Impossible de supprimer cette filiale car des données associées (commandes, stocks, etc.) existent encore.',
        );
      }
      throw error;
    }

    this.logger.log(
      `Subsidiary ${id} deleted successfully`,
      'SubsidiaryService',
    );
    return { message: 'Subsidiary deleted successfully' };
  }

  async getAllSubsidiaries(
    currentUser: ScopableUser,
    paginationQuery: PaginationQueryDto = {},
  ) {
    const isFinancialDirector =
      getActiveRole(currentUser) === UserRole.FINANCIAL_DIRECTOR &&
      !isSuperAdmin(currentUser);
    let isGlobalScope = this.hasAdminPrivileges(currentUser);
    if (isFinancialDirector) {
      if (!currentUser.subsidiaryId?.trim()) {
        throw new ForbiddenException(
          'Une filiale est requise pour cette opération.',
        );
      }
      const subsidiary = await this.prisma.subsidiary.findUnique({
        where: { id: currentUser.subsidiaryId },
        select: { isHeadquarter: true },
      });
      isGlobalScope = subsidiary?.isHeadquarter === true;
    }
    const where: Prisma.SubsidiaryWhereInput = isGlobalScope
      ? {}
      : { id: currentUser.subsidiaryId };

    if (paginationQuery.search && paginationQuery.search.trim() !== '') {
      const term = paginationQuery.search.trim();
      where.OR = [
        { subsidiaryName: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { address: { contains: term, mode: 'insensitive' } },
      ];
    }

    const result = await paginate(
      this.prisma.subsidiary,
      { where, orderBy: { subsidiaryName: 'asc' } },
      paginationQuery,
    );

    this.logger.log(
      `Retrieved ${result.data.length} subsidiaries`,
      'SubsidiaryService',
    );
    return {
      ...result,
      data: result.data.map((subsidiary) => {
        const summary = {
          id: subsidiary.id,
          subsidiaryName: subsidiary.subsidiaryName,
          name: subsidiary.subsidiaryName,
          isHeadquarter: subsidiary.isHeadquarter,
        };
        if (isFinancialDirector) return summary;

        return {
          ...summary,
          logoSvg: subsidiary.logoSvg,
          email: subsidiary.email,
          address: subsidiary.address,
          phone: subsidiary.phone,
          niu: subsidiary.niu,
          rccm: subsidiary.rccm,
          taxCenter: subsidiary.taxCenter,
          taxRegime: subsidiary.taxRegime,
          code: subsidiary.code,
          bankName: subsidiary.bankName,
          accountNumber: subsidiary.accountNumber,
          swiftCode: subsidiary.swiftCode,
          legalName: subsidiary.legalName,
          brandName: subsidiary.brandName,
          activityLine1: subsidiary.activityLine1,
          activityLine2: subsidiary.activityLine2,
          documentPhone: subsidiary.documentPhone,
          documentEmail: subsidiary.documentEmail,
          shareCapital: Number(subsidiary.shareCapital),
          taxRate: subsidiary.taxRate.toNumber(),
          expenseBoxUnitLimit:
            subsidiary.expenseBoxUnitLimit != null
              ? Number(subsidiary.expenseBoxUnitLimit)
              : null,
          expenseBoxImprestCeiling:
            subsidiary.expenseBoxImprestCeiling != null
              ? Number(subsidiary.expenseBoxImprestCeiling)
              : null,
          safeMakerCheckerThreshold:
            subsidiary.safeMakerCheckerThreshold != null
              ? Number(subsidiary.safeMakerCheckerThreshold)
              : null,
          latitude: subsidiary.latitude,
          longitude: subsidiary.longitude,
          geofenceRadius: subsidiary.geofenceRadius,
          maxGpsAccuracyMeters: subsidiary.maxGpsAccuracyMeters,
          attendanceRequirePin: subsidiary.attendanceRequirePin,
          attendanceRequireGeofence: subsidiary.attendanceRequireGeofence,
          attendanceStartTime: subsidiary.attendanceStartTime,
          lateToleranceMinutes: subsidiary.lateToleranceMinutes,
        };
      }),
    };
  }

  async searchSubsidiaries(
    query: { subsidiaryName?: string; email?: string } & PaginationQueryDto,
    currentUser: {
      id: string;
      role?: UserRole;
      roles?: UserRole[];
      subsidiaryId: string;
    },
  ) {
    const isGlobalScope = this.hasAdminPrivileges(currentUser);
    const where: any = isGlobalScope ? {} : { id: currentUser.subsidiaryId };
    if (query.subsidiaryName) {
      where.subsidiaryName = {
        contains: query.subsidiaryName,
        mode: 'insensitive',
      };
    }
    if (query.email) {
      where.email = { contains: query.email, mode: 'insensitive' };
    }
    if (query.search && query.search.trim() !== '') {
      const term = query.search.trim();
      where.OR = [
        { subsidiaryName: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
      ];
    }

    const result = await paginate(
      this.prisma.subsidiary,
      { where, orderBy: { subsidiaryName: 'asc' } },
      query,
    );

    this.logger.log(
      `Found ${result.data.length} subsidiaries matching query`,
      'SubsidiaryService',
    );
    return {
      ...result,
      data: result.data.map((subsidiary) => ({
        id: subsidiary.id,
        subsidiaryName: subsidiary.subsidiaryName,
        name: subsidiary.subsidiaryName,
        logoSvg: subsidiary.logoSvg,
        email: subsidiary.email,
        address: subsidiary.address,
        phone: subsidiary.phone,
        niu: subsidiary.niu,
        rccm: subsidiary.rccm,
        taxCenter: subsidiary.taxCenter,
        taxRegime: subsidiary.taxRegime,
        code: subsidiary.code,
        bankName: subsidiary.bankName,
        accountNumber: subsidiary.accountNumber,
        swiftCode: subsidiary.swiftCode,
        legalName: subsidiary.legalName,
        brandName: subsidiary.brandName,
        activityLine1: subsidiary.activityLine1,
        activityLine2: subsidiary.activityLine2,
        documentPhone: subsidiary.documentPhone,
        documentEmail: subsidiary.documentEmail,
        shareCapital: Number(subsidiary.shareCapital),
        taxRate: subsidiary.taxRate.toNumber(),
        isHeadquarter: subsidiary.isHeadquarter,
      })),
    };
  }
}
