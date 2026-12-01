import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import { resolve, relative, isAbsolute, join } from 'path';
import { PrismaService } from '../utils/prisma/prisma.service';
import {
  PRIVATE_DOCUMENT_PREFIX,
  PRIVATE_DOCUMENT_ROOT,
} from '../utils/document-storage';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
  ScopableUser,
} from '../utils/subsidiary-scope';
import { getActiveRole, isSuperAdmin } from '../auth/role/role-identity';
import { DocumentConfidentiality, UserRole } from '@prisma/client';

@Injectable()
export class PrivateDocumentsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    for (const [oldFolder, category] of [
      ['employee-documents', 'employee-documents'],
      ['uploads/secretariat', 'secretariat'],
    ]) {
      const source = resolve(process.cwd(), 'public', oldFolder);
      const target = resolve(PRIVATE_DOCUMENT_ROOT, category);
      await fs.mkdir(target, { recursive: true, mode: 0o700 });
      let entries: string[];
      try {
        entries = await fs.readdir(source);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      for (const entry of entries) {
        const destination = join(target, entry);
        try {
          await fs.lstat(destination);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          await fs.rename(join(source, entry), destination);
          continue;
        }
        throw new Error(
          `Private document migration collision: ${category}/${entry}`,
        );
      }
    }
  }

  private getAllowedRolesForConfidentiality(
    confidentiality?: DocumentConfidentiality,
  ): UserRole[] {
    if (!confidentiality) {
      return [UserRole.ADMIN, UserRole.SECRETARY];
    }
    if (confidentiality === DocumentConfidentiality.SUBSIDIARY) {
      return [
        UserRole.ADMIN,
        UserRole.SECRETARY,
        UserRole.FINANCIAL_DIRECTOR,
        UserRole.PURCHASING_MANAGER,
        UserRole.PRODUCTION_DIRECTOR,
        UserRole.HR_MANAGER,
        UserRole.COMMERCIAL,
        UserRole.CAISSIER,
      ];
    }
    if (confidentiality === DocumentConfidentiality.DIRECTION) {
      return [
        UserRole.ADMIN,
        UserRole.SECRETARY,
        UserRole.FINANCIAL_DIRECTOR,
        UserRole.PURCHASING_MANAGER,
        UserRole.PRODUCTION_DIRECTOR,
        UserRole.HR_MANAGER,
      ];
    }
    return [UserRole.ADMIN, UserRole.SECRETARY, UserRole.HR_MANAGER];
  }

  async resolveFile(
    category: string,
    filename: string,
    subsidiaryId: string | undefined,
    user: ScopableUser,
  ) {
    const segments = [
      category,
      ...(subsidiaryId ? [subsidiaryId] : []),
      filename,
    ];
    if (
      !['employee-documents', 'secretariat', 'meeting-reports'].includes(
        category,
      ) ||
      segments.some(
        (segment) => !/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(segment),
      )
    ) {
      throw new NotFoundException();
    }

    const suffix = segments.join('/');
    const currentUrl = `${PRIVATE_DOCUMENT_PREFIX}${suffix}`;
    const legacyUrl =
      category === 'secretariat'
        ? `/public/uploads/secretariat/${filename}`
        : `/public/${suffix}`;
    const ctx = resolveScopeContext(user);

    if (category === 'secretariat') {
      if (subsidiaryId) throw new NotFoundException();
      let document = await this.prisma.companyDocument.findFirst({
        where: { fileUrl: { in: [currentUrl, legacyUrl] } },
        select: { subsidiaryId: true, confidentiality: true },
      });
      if (!document) {
        const version = await (
          this.prisma as unknown as {
            companyDocumentVersion?: {
              findFirst: (args: unknown) => Promise<{
                document: {
                  subsidiaryId: string;
                  confidentiality: DocumentConfidentiality;
                };
              } | null>;
            };
          }
        ).companyDocumentVersion?.findFirst({
          where: { fileUrl: { in: [currentUrl, legacyUrl] } },
          select: {
            document: { select: { subsidiaryId: true, confidentiality: true } },
          },
        });
        if (version?.document) {
          document = version.document;
        }
      }
      if (!document) {
        if (
          !isSuperAdmin(user) &&
          !([UserRole.ADMIN, UserRole.SECRETARY] as UserRole[]).includes(
            getActiveRole(user),
          )
        ) {
          throw new ForbiddenException();
        }
        throw new NotFoundException();
      }
      const permitted = this.getAllowedRolesForConfidentiality(
        document.confidentiality,
      );
      if (!isSuperAdmin(user) && !permitted.includes(getActiveRole(user))) {
        throw new ForbiddenException();
      }
      assertSubsidiaryAccess(document.subsidiaryId, ctx);
    } else {
      const permitted: UserRole[] =
        category === 'employee-documents'
          ? [UserRole.ADMIN, UserRole.HR_MANAGER]
          : [UserRole.ADMIN, UserRole.SECRETARY];
      if (!isSuperAdmin(user) && !permitted.includes(getActiveRole(user))) {
        throw new ForbiddenException();
      }

      if (category === 'meeting-reports') {
        if (subsidiaryId) throw new NotFoundException();
        const meeting = await this.prisma.meeting.findFirst({
          where: { minutesFileUrl: currentUrl },
          select: { subsidiaryId: true },
        });
        if (!meeting) throw new NotFoundException();
        assertSubsidiaryAccess(meeting.subsidiaryId, ctx);
      } else {
        const documents = await this.prisma.employeeDocument.findMany({
          where: { url: { in: [currentUrl, legacyUrl] } },
          select: { employee: { select: { subsidiaryId: true } } },
        });
        if (documents.length) {
          for (const document of documents)
            assertSubsidiaryAccess(document.employee.subsidiaryId, ctx);
        } else {
          if (!subsidiaryId) throw new NotFoundException();
          assertSubsidiaryAccess(subsidiaryId, ctx);
        }
      }
    }

    const root = resolve(PRIVATE_DOCUMENT_ROOT);
    const filePath = resolve(root, ...segments);
    const rel = relative(root, filePath);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
      throw new NotFoundException();
    }
    const realRoot = await fs.realpath(root).catch(() => root);
    const realFile = await fs.realpath(filePath).catch(() => null);
    if (realFile) {
      const realRel = relative(realRoot, realFile);
      if (!realRel || realRel.startsWith('..') || isAbsolute(realRel)) {
        throw new NotFoundException();
      }
    }
    return filePath;
  }
}
