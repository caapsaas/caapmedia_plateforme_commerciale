import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  DocumentCategory,
  DocumentConfidentiality,
  DocumentStatus,
  MeetingAttendanceStatus,
  MeetingPvStatus,
  NotificationType,
  Prisma,
  SecretariatTaskStatus,
  UserRole,
} from '@prisma/client';
import { getActiveRole, isSuperAdmin } from '../common/auth/role/role-identity';
import { ID_PREFIXES } from '../../src/common/constants/id-prefixes.const';
import { paginate } from '../common/pagination/pagination';
import { PaginationQueryDto } from '../common/pagination/dto/pagination-query.dto';
import { EmailService } from '../common/utils/email/email.service';
import { generateId } from '../../src/common/utils/generate-id.util';
import { LoggerService } from '../../src/common/utils/logger/logger.service';
import { PrismaService } from '../../src/common/utils/prisma/prisma.service';
import {
  assertSubsidiaryAccess,
  resolveScopeContext,
  SubsidiaryScopeContext,
  withSubsidiaryScope,
} from '../common/utils/subsidiary-scope';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateCompanyDocumentDto } from './dto/create-company-document.dto';
import {
  ConvertDecisionToTaskDto,
  UpdateMeetingAttendanceDto,
} from './dto/meeting.dto';
import {
  CreateSecretariatTaskDto,
  UpdateSecretariatTaskDto,
} from './dto/task.dto';

type StaffActor = {
  id: string;
  role?: UserRole;
  userRole?: UserRole;
  activeRole?: UserRole | null;
  roles?: UserRole[];
  additionalRoles?: UserRole[];
  subsidiaryId: string;
  userName?: string;
};

@Injectable()
export class SecretariatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: LoggerService,
    private readonly emailService: EmailService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private formatTaskDate(task: any) {
    if (task?.dueDate && task.dueDate instanceof Date) {
      return {
        ...task,
        dueDate: task.dueDate.toISOString().split('T')[0],
      };
    }
    return task;
  }

  private formatTasksInResult(result: any) {
    if (Array.isArray(result.data)) {
      result.data = result.data.map((task) => this.formatTaskDate(task));
    }
    return result;
  }

  private assertSecretariatEditor(currentUser: StaffActor) {
    const allowedRoles: UserRole[] = [UserRole.SECRETARY, UserRole.ADMIN];
    if (
      !isSuperAdmin(currentUser) &&
      !allowedRoles.includes(getActiveRole(currentUser) as UserRole)
    ) {
      throw new ForbiddenException(
        'Action réservée au secrétariat ou à l’administration.',
      );
    }
  }

  private visibleConfidentialities(
    user?: StaffActor,
  ): DocumentConfidentiality[] | undefined {
    if (!user || isSuperAdmin(user)) return undefined;
    const role = getActiveRole(user);
    if (role === UserRole.ADMIN || role === UserRole.SECRETARY) {
      return [
        DocumentConfidentiality.SUBSIDIARY,
        DocumentConfidentiality.DIRECTION,
        DocumentConfidentiality.HR,
      ];
    }
    if (role === UserRole.HR_MANAGER) {
      return [
        DocumentConfidentiality.SUBSIDIARY,
        DocumentConfidentiality.DIRECTION,
        DocumentConfidentiality.HR,
      ];
    }
    if (
      role === UserRole.FINANCIAL_DIRECTOR ||
      role === UserRole.PRODUCTION_DIRECTOR
    ) {
      return [
        DocumentConfidentiality.SUBSIDIARY,
        DocumentConfidentiality.DIRECTION,
      ];
    }
    return [DocumentConfidentiality.SUBSIDIARY];
  }

  // CRUD & Coffre pour CompanyDocument

  async createCompanyDocument(
    dto: CreateCompanyDocumentDto,
    currentUser: StaffActor,
    file: Express.Multer.File,
  ) {
    this.assertSecretariatEditor(currentUser);
    const subsidiaryId = dto.subsidiaryId || currentUser.subsidiaryId;

    if (!dto || !subsidiaryId) {
      throw new BadRequestException(
        'Invalid or missing data (subsidiaryId required)',
      );
    }
    if (!file) {
      throw new BadRequestException(
        'A file is required to create the document',
      );
    }

    const subsidiary = await this.prisma.subsidiary.findUnique({
      where: { id: subsidiaryId },
    });
    if (!subsidiary) {
      throw new NotFoundException('Subsidiary not found');
    }

    assertSubsidiaryAccess(subsidiary.id, resolveScopeContext(currentUser));

    const fileUrl = `/api-caapmedia/private-documents/secretariat/${file.filename}`;

    return this.prisma.$transaction(async (tx) => {
      const document = await tx.companyDocument.create({
        data: {
          id: generateId(ID_PREFIXES.COMPANYDOCUMENT),
          documentName: dto.documentName,
          category: dto.category,
          status: dto.status,
          confidentiality:
            dto.confidentiality ?? DocumentConfidentiality.SUBSIDIARY,
          currentVersion: 1,
          fileUrl,
          subsidiaryId,
          createdBy: currentUser.id,
        },
      });

      await tx.companyDocumentVersion?.create({
        data: {
          documentId: document.id,
          versionNumber: 1,
          fileUrl,
          fileName: file.originalname || dto.documentName,
          fileSize: file.size ?? null,
          changeNote: dto.changeNote || 'Version initiale',
          uploadedBy: currentUser.id,
        },
      });

      if (typeof tx.companyDocument.findUniqueOrThrow === 'function') {
        const full = await tx.companyDocument.findUniqueOrThrow({
          where: { id: document.id },
          include: {
            subsidiary: true,
            creator: { select: { id: true, userName: true } },
            versions: {
              include: { uploader: { select: { id: true, userName: true } } },
              orderBy: { versionNumber: 'desc' },
            },
          },
        });
        if (full) return full;
      }
      return document;
    });
  }

  async addDocumentVersion(
    id: string,
    file: Express.Multer.File,
    changeNote: string | undefined,
    currentUser: StaffActor,
  ) {
    this.assertSecretariatEditor(currentUser);
    if (!file) {
      throw new BadRequestException('Un nouveau fichier est requis.');
    }
    const document = await this.prisma.companyDocument.findUnique({
      where: { id },
    });
    if (!document) {
      throw new NotFoundException('Company document not found');
    }
    assertSubsidiaryAccess(
      document.subsidiaryId,
      resolveScopeContext(currentUser),
    );

    const fileUrl = `/api-caapmedia/private-documents/secretariat/${file.filename}`;
    const nextVersion = (document.currentVersion || 1) + 1;

    return this.prisma.$transaction(async (tx) => {
      await tx.companyDocumentVersion?.create({
        data: {
          documentId: id,
          versionNumber: nextVersion,
          fileUrl,
          fileName: file.originalname || document.documentName,
          fileSize: file.size ?? null,
          changeNote: changeNote || `Mise à jour v${nextVersion}`,
          uploadedBy: currentUser.id,
        },
      });

      return tx.companyDocument.update({
        where: { id },
        data: {
          fileUrl,
          currentVersion: nextVersion,
        },
        include: {
          subsidiary: true,
          creator: { select: { id: true, userName: true } },
          versions: {
            include: { uploader: { select: { id: true, userName: true } } },
            orderBy: { versionNumber: 'desc' },
          },
        },
      });
    });
  }

  async getDocumentVersions(id: string, currentUser: StaffActor) {
    const document = await this.prisma.companyDocument.findUnique({
      where: { id },
      select: { id: true, subsidiaryId: true, confidentiality: true },
    });
    if (!document) {
      throw new NotFoundException('Company document not found');
    }
    assertSubsidiaryAccess(
      document.subsidiaryId,
      resolveScopeContext(currentUser),
    );
    const allowedConf = this.visibleConfidentialities(currentUser);
    if (allowedConf && !allowedConf.includes(document.confidentiality)) {
      throw new ForbiddenException(
        'Votre rôle ne permet pas de consulter ce niveau de confidentialité.',
      );
    }

    return this.prisma.companyDocumentVersion.findMany({
      where: { documentId: id },
      include: { uploader: { select: { id: true, userName: true } } },
      orderBy: { versionNumber: 'desc' },
    });
  }

  async updateCompanyDocument(
    id: string,
    dto: {
      documentName?: string;
      category?: DocumentCategory;
      status?: DocumentStatus;
      confidentiality?: DocumentConfidentiality;
      changeNote?: string;
    },
    currentUser: StaffActor,
    file?: Express.Multer.File,
  ) {
    const document = await this.prisma.companyDocument.findUnique({
      where: { id },
    });
    if (!document) {
      throw new NotFoundException('Company document not found');
    }

    this.assertSecretariatEditor(currentUser);
    assertSubsidiaryAccess(
      document.subsidiaryId,
      resolveScopeContext(currentUser),
    );

    const { changeNote, ...rest } = dto;
    const updateData: Prisma.CompanyDocumentUpdateInput = { ...rest };

    if (file) {
      const nextUrl = `/api-caapmedia/private-documents/secretariat/${file.filename}`;
      const nextVersion = (document.currentVersion || 1) + 1;
      updateData.fileUrl = nextUrl;
      updateData.currentVersion = nextVersion;

      return this.prisma.$transaction(async (tx) => {
        await tx.companyDocumentVersion?.create({
          data: {
            documentId: id,
            versionNumber: nextVersion,
            fileUrl: nextUrl,
            fileName: file.originalname || document.documentName,
            fileSize: file.size ?? null,
            changeNote: changeNote || `Mise à jour v${nextVersion}`,
            uploadedBy: currentUser.id,
          },
        });
        return tx.companyDocument.update({
          where: { id },
          data: updateData,
          include: {
            subsidiary: true,
            creator: { select: { id: true, userName: true } },
            versions: {
              include: { uploader: { select: { id: true, userName: true } } },
              orderBy: { versionNumber: 'desc' },
            },
          },
        });
      });
    }

    if (Object.keys(updateData).length === 0) {
      return document;
    }

    return this.prisma.companyDocument.update({
      where: { id },
      data: updateData,
      include: {
        subsidiary: true,
        creator: { select: { id: true, userName: true } },
        versions: {
          include: { uploader: { select: { id: true, userName: true } } },
          orderBy: { versionNumber: 'desc' },
        },
      },
    });
  }

  async deleteCompanyDocument(id: string, currentUser: StaffActor) {
    return this.archiveCompanyDocument(id, currentUser);
  }

  async getAllCompanyDocuments(
    ctx: SubsidiaryScopeContext,
    paginationQuery: PaginationQueryDto = {},
    currentUser?: StaffActor,
  ) {
    let where: Prisma.CompanyDocumentWhereInput = {};

    if (paginationQuery.search) {
      where.documentName = {
        contains: paginationQuery.search,
        mode: 'insensitive',
      };
    }

    const allowedConf = this.visibleConfidentialities(currentUser);
    if (allowedConf) {
      where.confidentiality = { in: allowedConf };
    }

    where = withSubsidiaryScope(where, ctx);

    return paginate(
      this.prisma.companyDocument,
      {
        where,
        include: {
          subsidiary: true,
          creator: { select: { id: true, userName: true } },
          versions: {
            include: { uploader: { select: { id: true, userName: true } } },
            orderBy: { versionNumber: 'desc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
      paginationQuery,
    );
  }

  async archiveCompanyDocument(id: string, currentUser: StaffActor) {
    const document = await this.prisma.companyDocument.findUnique({
      where: { id },
    });
    if (!document) {
      throw new NotFoundException('Company document not found');
    }

    this.assertSecretariatEditor(currentUser);
    assertSubsidiaryAccess(
      document.subsidiaryId,
      resolveScopeContext(currentUser),
    );

    return this.prisma.companyDocument.update({
      where: { id },
      data: {
        status: DocumentStatus.ARCHIVED,
        isActive: false,
        archivedAt: new Date(),
        archivedBy: currentUser.id,
      },
    });
  }

  async searchCompanyDocuments(
    query: {
      documentName?: string;
      category?: DocumentCategory;
      status?: DocumentStatus;
      confidentiality?: DocumentConfidentiality;
      includeArchived?: boolean;
    } & PaginationQueryDto,
    ctx: SubsidiaryScopeContext,
    currentUser?: StaffActor,
  ) {
    let where: Prisma.CompanyDocumentWhereInput = {};

    if (!query.includeArchived) {
      where.status = { not: DocumentStatus.ARCHIVED };
      where.isActive = true;
    }

    if (query.documentName) {
      where.documentName = {
        contains: query.documentName,
        mode: 'insensitive',
      };
    }
    if (query.category) {
      where.category = query.category;
    }
    if (query.status) {
      where.status = query.status;
    }
    const allowedConf = this.visibleConfidentialities(currentUser);
    if (query.confidentiality) {
      if (allowedConf && !allowedConf.includes(query.confidentiality)) {
        throw new ForbiddenException(
          'Accès non autorisé à ce niveau de confidentialité.',
        );
      }
      where.confidentiality = query.confidentiality;
    } else if (allowedConf) {
      where.confidentiality = { in: allowedConf };
    }

    where = withSubsidiaryScope(where, ctx);

    return paginate(
      this.prisma.companyDocument,
      {
        where,
        include: {
          subsidiary: true,
          creator: { select: { id: true, userName: true } },
          versions: {
            include: { uploader: { select: { id: true, userName: true } } },
            orderBy: { versionNumber: 'desc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
      query,
    );
  }

  // CRUD & workflow complet pour Meeting

  private readonly meetingInclude = {
    subsidiary: true,
    creator: { select: { id: true, userName: true } },
    pvLocker: { select: { id: true, userName: true } },
    participants: {
      include: { employee: true },
    },
    tasks: {
      include: {
        assignedTo: true,
        creator: { select: { id: true, userName: true } },
      },
      orderBy: { createdAt: 'desc' as const },
    },
    raciMatrix: {
      select: { id: true, title: true },
    },
  };

  async createMeeting(
    data: {
      title: string;
      meetingDateTime: Date;
      meetingLocation?: string;
      agenda?: string;
      agendaItems?: unknown[];
      subsidiaryId?: string;
      participantIds?: string[];
    },
    currentUser: StaffActor,
  ) {
    this.assertSecretariatEditor(currentUser);
    const subsidiaryId = data.subsidiaryId || currentUser.subsidiaryId;

    if (!data || !subsidiaryId) {
      throw new BadRequestException(
        'Invalid or missing data (subsidiaryId required)',
      );
    }

    const subsidiary = await this.prisma.subsidiary.findUnique({
      where: { id: subsidiaryId },
    });
    if (!subsidiary) {
      throw new NotFoundException('Subsidiary not found');
    }

    assertSubsidiaryAccess(subsidiary.id, resolveScopeContext(currentUser));

    const { meeting, participants } = await this.prisma.$transaction(
      async (tx) => {
        const createdMeeting = await tx.meeting.create({
          data: {
            id: generateId(ID_PREFIXES.MEETING),
            title: data.title,
            meetingDateTime: data.meetingDateTime,
            meetingLocation: data.meetingLocation,
            agenda: data.agenda,
            agendaItems: (data.agendaItems ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
            subsidiaryId,
            createdBy: currentUser.id,
          },
        });

        let employees: {
          id: string;
          email: string;
          firstName: string;
          lastName: string;
          userId: string | null;
        }[] = [];

        if (data.participantIds && data.participantIds.length > 0) {
          employees = await tx.employee.findMany({
            where: {
              id: { in: data.participantIds },
              subsidiaryId,
            },
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              userId: true,
            },
          });

          if (employees.length !== data.participantIds.length) {
            throw new BadRequestException(
              'Some employees not found or do not belong to the meeting subsidiary',
            );
          }

          await tx.meetingParticipant.createMany({
            data: data.participantIds.map((employeeId) => ({
              meetingId: createdMeeting.id,
              employeeId,
            })),
            skipDuplicates: true,
          });
        }

        return { meeting: createdMeeting, participants: employees };
      },
    );

    await this.sendMeetingInvitations(meeting, participants, currentUser.id);

    if (typeof this.prisma.meeting.findUniqueOrThrow === 'function') {
      return this.prisma.meeting.findUniqueOrThrow({
        where: { id: meeting.id },
        include: this.meetingInclude,
      });
    }
    return meeting;
  }

  private async sendMeetingInvitations(
    meeting: {
      id: string;
      title: string;
      meetingDateTime: Date;
      meetingLocation: string | null;
      agenda: string | null;
      subsidiaryId?: string;
    },
    participants: {
      id?: string;
      email: string;
      firstName: string;
      lastName: string;
      userId?: string | null;
    }[],
    organizerId: string,
  ): Promise<{ sent: number; failed: number }> {
    if (participants.length === 0) return { sent: 0, failed: 0 };

    let sent = 0;
    let failed = 0;
    try {
      const organizer = await this.prisma.user.findUnique({
        where: { id: organizerId },
        select: { userName: true },
      });

      const now = new Date();
      for (const participant of participants) {
        let isSent = true;
        this.emailService.sendMeetingInvitationEmail(
          participant.email,
          `${participant.firstName} ${participant.lastName}`,
          {
            title: meeting.title,
            meetingDateTime: meeting.meetingDateTime,
            meetingLocation: meeting.meetingLocation,
            agenda: meeting.agenda,
            organizerName: organizer?.userName,
          },
        );
        if (isSent) sent += 1;
        else failed += 1;

        if (participant.id && typeof this.prisma.meetingParticipant?.updateMany === 'function') {
          await this.prisma.meetingParticipant.updateMany({
            where: { meetingId: meeting.id, employeeId: participant.id },
            data: {
              invitationStatus: isSent ? 'SENT' : 'FAILED',
              invitedAt: now,
            },
          });
        }

        if (this.notifications) {
          const recipientUserId =
            participant.userId ||
            (
              await this.prisma.user.findFirst({
                where: { email: participant.email },
                select: { id: true },
              })
            )?.id;
          if (recipientUserId) {
            await this.notifications
              .createNotification(recipientUserId, {
                title: `Convocation : ${meeting.title}`,
                message: `Réunion prévue le ${meeting.meetingDateTime.toLocaleString('fr-FR')}${meeting.meetingLocation ? ` à ${meeting.meetingLocation}` : ''}.`,
                type: NotificationType.MEETING_INVITATION,
                data: { meetingId: meeting.id },
              })
              .catch(() => undefined);
          }
        }
      }

      if (typeof this.prisma.meeting?.update === 'function') {
        await this.prisma.meeting.update({
          where: { id: meeting.id },
          data: { lastInvitationSentAt: now },
        });
      }
    } catch (error) {
      this.logger.error(
        `Failed to send meeting invitations for meeting ${meeting.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'SecretariatService',
      );
    }
    return { sent, failed };
  }

  async resendMeetingInvitations(
    meetingId: string,
    currentUser: StaffActor,
    employeeIds?: string[],
  ) {
    this.assertSecretariatEditor(currentUser);
    const meeting = await this.prisma.meeting.findUnique({
      where: { id: meetingId },
      include: { participants: { include: { employee: true } } },
    });
    if (!meeting) throw new NotFoundException('Meeting not found');
    assertSubsidiaryAccess(
      meeting.subsidiaryId,
      resolveScopeContext(currentUser),
    );

    const targets = meeting.participants
      .filter((p) => !employeeIds?.length || employeeIds.includes(p.employeeId))
      .map((p) => ({
        id: p.employee.id,
        email: p.employee.email,
        firstName: p.employee.firstName,
        lastName: p.employee.lastName,
        userId: p.employee.userId,
      }));

    const summary = await this.sendMeetingInvitations(
      meeting,
      targets,
      currentUser.id,
    );
    const refreshed = await this.prisma.meeting.findUniqueOrThrow({
      where: { id: meetingId },
      include: this.meetingInclude,
    });
    return { ...summary, meeting: refreshed };
  }

  async updateMeetingAttendance(
    meetingId: string,
    dto: UpdateMeetingAttendanceDto,
    currentUser: StaffActor,
  ) {
    this.assertSecretariatEditor(currentUser);
    const meeting = await this.prisma.meeting.findUnique({
      where: { id: meetingId },
    });
    if (!meeting) throw new NotFoundException('Meeting not found');
    assertSubsidiaryAccess(
      meeting.subsidiaryId,
      resolveScopeContext(currentUser),
    );
    if (meeting.pvStatus === MeetingPvStatus.LOCKED) {
      throw new ConflictException(
        'Le procès-verbal est clôturé et verrouillé.',
      );
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const entry of dto.entries) {
        await tx.meetingParticipant.updateMany({
          where: { meetingId, employeeId: entry.employeeId },
          data: {
            attendanceStatus: entry.attendanceStatus,
            signedAt:
              entry.attendanceStatus === MeetingAttendanceStatus.PRESENT
                ? now
                : null,
            notes: entry.notes ?? null,
          },
        });
      }
    });

    return this.prisma.meeting.findUniqueOrThrow({
      where: { id: meetingId },
      include: this.meetingInclude,
    });
  }

  async convertDecisionToTask(
    meetingId: string,
    decisionId: string,
    dto: ConvertDecisionToTaskDto,
    currentUser: StaffActor,
  ) {
    this.assertSecretariatEditor(currentUser);
    const meeting = await this.prisma.meeting.findUnique({
      where: { id: meetingId },
    });
    if (!meeting) throw new NotFoundException('Meeting not found');
    assertSubsidiaryAccess(
      meeting.subsidiaryId,
      resolveScopeContext(currentUser),
    );
    if (meeting.pvStatus === MeetingPvStatus.LOCKED) {
      throw new ConflictException(
        'Le PV est clôturé et verrouillé : impossible de convertir une nouvelle décision.',
      );
    }

    const rawDecisions = Array.isArray(meeting.decisionsJson)
      ? ([...(meeting.decisionsJson as Record<string, any>[])] as Record<
          string,
          any
        >[])
      : [];
    const decIndex = rawDecisions.findIndex((d) => d?.id === decisionId);
    const matched = decIndex >= 0 ? rawDecisions[decIndex] : undefined;

    if (matched?.linkedTaskId) {
      throw new ConflictException(
        'Cette décision est déjà convertie en tâche.',
      );
    }

    const title = dto.title || matched?.title;
    if (!title) {
      throw new BadRequestException('Titre de décision/tâche requis.');
    }
    const description =
      dto.description ||
      matched?.description ||
      `Décision issue de la réunion "${meeting.title}"`;
    const assignedToId = dto.assignedToId ?? matched?.assignedToId ?? undefined;
    const dueDateStr =
      dto.dueDate ||
      matched?.dueDate ||
      new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];

    const task = await this.prisma.$transaction(async (tx) => {
      if (assignedToId) {
        const employee = await tx.employee.findUnique({
          where: { id: assignedToId },
          select: { id: true, subsidiaryId: true },
        });
        if (!employee || employee.subsidiaryId !== meeting.subsidiaryId) {
          throw new BadRequestException(
            'Employé assigné introuvable dans cette filiale.',
          );
        }
      }

      const createdTask = await tx.secretariatTask.create({
        data: {
          id: generateId(ID_PREFIXES.SECRETARIATASK),
          title,
          description,
          dueDate: new Date(dueDateStr),
          status: SecretariatTaskStatus.TODO,
          assignedToId: assignedToId ?? null,
          meetingId,
          decisionKey: decisionId,
          subsidiaryId: meeting.subsidiaryId,
          createdBy: currentUser.id,
        },
        include: {
          subsidiary: true,
          assignedTo: true,
          creator: { select: { id: true, userName: true } },
        },
      });

      if (decIndex >= 0) {
        rawDecisions[decIndex] = {
          ...rawDecisions[decIndex],
          linkedTaskId: createdTask.id,
          assignedToId: assignedToId ?? rawDecisions[decIndex].assignedToId,
          dueDate: dueDateStr,
        };
        await tx.meeting.update({
          where: { id: meetingId },
          data: {
            decisionsJson: rawDecisions as unknown as Prisma.InputJsonValue,
          },
        });
      }

      return createdTask;
    });

    await this.notifyTaskAssignee(task);
    return task;
  }

  async updateMeeting(
    id: string,
    data: {
      title?: string;
      meetingDateTime?: Date;
      meetingLocation?: string;
      agenda?: string;
      agendaItems?: unknown[];
      minutes?: string;
      decisionsJson?: unknown[];
      participantIds?: string[];
    },
    currentUser: StaffActor,
  ) {
    const meeting = await this.prisma.meeting.findUnique({
      where: { id },
      include: { subsidiary: true },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }

    this.assertSecretariatEditor(currentUser);
    assertSubsidiaryAccess(
      meeting.subsidiaryId,
      resolveScopeContext(currentUser),
    );
    if (meeting.pvStatus === MeetingPvStatus.LOCKED) {
      throw new ConflictException(
        'Ce procès-verbal est clôturé et verrouillé : modification impossible.',
      );
    }

    if (!data || Object.keys(data).length === 0) {
      return meeting;
    }

    return this.prisma.$transaction(async (tx) => {
      const updateData: Prisma.MeetingUpdateInput = {};
      if (data.title) updateData.title = data.title;
      if (data.meetingDateTime)
        updateData.meetingDateTime = data.meetingDateTime;
      if (data.meetingLocation !== undefined)
        updateData.meetingLocation = data.meetingLocation;
      if (data.agenda !== undefined) updateData.agenda = data.agenda;
      if (data.agendaItems !== undefined) {
        updateData.agendaItems = data.agendaItems as Prisma.InputJsonValue;
      }
      if (data.decisionsJson !== undefined) {
        updateData.decisionsJson = data.decisionsJson as Prisma.InputJsonValue;
      }
      if (data.minutes !== undefined) {
        updateData.minutes = data.minutes;
        updateData.minutesUpdatedBy = currentUser.id;
        updateData.minutesUpdatedAt = new Date();
      }

      await tx.meeting.update({
        where: { id },
        data: updateData,
      });

      if (data.participantIds !== undefined) {
        const existingParticipants = await tx.meetingParticipant.findMany({
          where: { meetingId: id },
        });
        const existingMap = new Map(
          existingParticipants.map((p) => [p.employeeId, p]),
        );

        await tx.meetingParticipant.deleteMany({
          where: {
            meetingId: id,
            employeeId: { notIn: data.participantIds },
          },
        });

        if (data.participantIds.length > 0) {
          const employees = await tx.employee.findMany({
            where: {
              id: { in: data.participantIds },
              subsidiaryId: meeting.subsidiaryId,
            },
          });

          if (employees.length !== data.participantIds.length) {
            throw new BadRequestException(
              'Some employees not found or do not belong to the specified subsidiary',
            );
          }

          const newIds = data.participantIds.filter(
            (empId) => !existingMap.has(empId),
          );
          if (newIds.length > 0) {
            await tx.meetingParticipant.createMany({
              data: newIds.map((employeeId) => ({
                meetingId: id,
                employeeId,
              })),
              skipDuplicates: true,
            });
          }
        }
      }

      return tx.meeting.findUniqueOrThrow({
        where: { id },
        include: this.meetingInclude,
      });
    });
  }

  async deleteMeeting(id: string, currentUser: StaffActor) {
    const meeting = await this.prisma.meeting.findUnique({
      where: { id },
      include: { subsidiary: true },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }

    this.assertSecretariatEditor(currentUser);
    assertSubsidiaryAccess(
      meeting.subsidiaryId,
      resolveScopeContext(currentUser),
    );
    if (meeting.pvStatus === MeetingPvStatus.LOCKED) {
      throw new ConflictException(
        'Impossible de supprimer une réunion dont le PV est verrouillé.',
      );
    }

    await this.prisma.meeting.delete({ where: { id } });
    return { message: 'Meeting deleted successfully' };
  }

  async getAllMeetings(
    ctx: SubsidiaryScopeContext,
    paginationQuery: PaginationQueryDto = {},
  ) {
    let where: Prisma.MeetingWhereInput = {};
    if (paginationQuery.search) {
      where.title = { contains: paginationQuery.search, mode: 'insensitive' };
    }
    where = withSubsidiaryScope(where, ctx);

    return paginate(
      this.prisma.meeting,
      {
        where,
        include: this.meetingInclude,
        orderBy: { meetingDateTime: 'desc' },
      },
      paginationQuery,
    );
  }

  async searchMeetings(
    query: { title?: string; meetingDateTime?: Date } & PaginationQueryDto,
    ctx: SubsidiaryScopeContext,
  ) {
    let where: Prisma.MeetingWhereInput = {};
    if (query.title) {
      where.title = { contains: query.title, mode: 'insensitive' };
    }
    if (query.meetingDateTime) {
      where.meetingDateTime = query.meetingDateTime;
    }
    where = withSubsidiaryScope(where, ctx);

    return paginate(
      this.prisma.meeting,
      {
        where,
        include: this.meetingInclude,
        orderBy: { meetingDateTime: 'desc' },
      },
      query,
    );
  }

  async addParticipantToMeeting(
    meetingId: string,
    employeeId: string,
    currentUser: StaffActor,
  ) {
    const meeting = await this.prisma.meeting.findUnique({
      where: { id: meetingId },
      include: { subsidiary: true },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }

    this.assertSecretariatEditor(currentUser);
    assertSubsidiaryAccess(
      meeting.subsidiaryId,
      resolveScopeContext(currentUser),
    );
    if (meeting.pvStatus === MeetingPvStatus.LOCKED) {
      throw new ConflictException('Le PV de cette réunion est verrouillé.');
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
    });
    if (!employee || employee.subsidiaryId !== meeting.subsidiaryId) {
      throw new BadRequestException(
        "Employee not found or does not belong to the meeting's subsidiary",
      );
    }

    try {
      const participant = await this.prisma.meetingParticipant.create({
        data: { meetingId, employeeId },
        include: { employee: true, meeting: true },
      });
      await this.sendMeetingInvitations(meeting, [employee], currentUser.id);
      return participant;
    } catch (error) {
      if (error.code === 'P2002') {
        throw new BadRequestException(
          'Employee is already a participant in this meeting',
        );
      }
      throw error;
    }
  }

  async removeParticipantFromMeeting(
    meetingId: string,
    employeeId: string,
    currentUser: StaffActor,
  ) {
    const meeting = await this.prisma.meeting.findUnique({
      where: { id: meetingId },
      include: { subsidiary: true },
    });
    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }

    this.assertSecretariatEditor(currentUser);
    assertSubsidiaryAccess(
      meeting.subsidiaryId,
      resolveScopeContext(currentUser),
    );
    if (meeting.pvStatus === MeetingPvStatus.LOCKED) {
      throw new ConflictException('Le PV de cette réunion est verrouillé.');
    }

    await this.prisma.meetingParticipant.delete({
      where: {
        meetingId_employeeId: { meetingId, employeeId },
      },
    });

    return { message: 'Participant removed successfully' };
  }

  // CRUD for SecretariatTask

  async createSecretariatTask(
    dto: CreateSecretariatTaskDto,
    currentUser: StaffActor,
  ) {
    this.assertSecretariatEditor(currentUser);
    const subsidiaryId = dto.subsidiaryId || currentUser.subsidiaryId;

    const subsidiary = await this.prisma.subsidiary.findUnique({
      where: { id: subsidiaryId },
    });
    if (!subsidiary) {
      throw new NotFoundException('Subsidiary not found');
    }
    assertSubsidiaryAccess(subsidiaryId, resolveScopeContext(currentUser));

    if (dto.assignedToId) {
      const employee = await this.prisma.employee.findUnique({
        where: { id: dto.assignedToId },
      });
      if (!employee) {
        throw new NotFoundException('Assigned employee not found');
      }
    }

    const task = await this.prisma.secretariatTask.create({
      data: {
        id: generateId(ID_PREFIXES.SECRETARIATASK),
        ...dto,
        subsidiaryId,
        dueDate: new Date(dto.dueDate),
        createdBy: currentUser.id,
      },
      include: {
        subsidiary: true,
        assignedTo: true,
        creator: { select: { id: true, userName: true } },
        meeting: { select: { id: true, title: true } },
      },
    });

    await this.notifyTaskAssignee(task);
    return task;
  }

  async updateSecretariatTask(
    id: string,
    dto: UpdateSecretariatTaskDto,
    currentUser: StaffActor,
  ) {
    const task = await this.prisma.secretariatTask.findUnique({
      where: { id },
      include: { assignedTo: true },
    });
    if (!task) {
      throw new NotFoundException('Secretariat task not found');
    }

    const activeRole = getActiveRole(currentUser);
    const isEditor =
      isSuperAdmin(currentUser) ||
      activeRole === UserRole.SECRETARY ||
      activeRole === UserRole.ADMIN;
    const isAssigned =
      task.assignedTo?.userId === currentUser.id ||
      (await this.isUserMatchedToEmployee(currentUser.id, task.assignedToId));

    if (!isEditor && !isAssigned) {
      throw new ForbiddenException(
        'Not authorized to update this secretariat task',
      );
    }
    assertSubsidiaryAccess(task.subsidiaryId, resolveScopeContext(currentUser));

    if (!dto || Object.keys(dto).length === 0) {
      return task;
    }

    if (dto.assignedToId) {
      const employee = await this.prisma.employee.findUnique({
        where: { id: dto.assignedToId },
      });
      if (!employee) {
        throw new NotFoundException('Assigned employee not found');
      }
    }

    const updatedTask = await this.prisma.secretariatTask.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.dueDate && { dueDate: new Date(dto.dueDate) }),
      },
      include: {
        subsidiary: true,
        assignedTo: true,
        meeting: { select: { id: true, title: true } },
      },
    });

    if (dto.assignedToId && dto.assignedToId !== task.assignedToId) {
      await this.notifyTaskAssignee(updatedTask);
    }
    return updatedTask;
  }

  async deleteSecretariatTask(id: string, currentUser: StaffActor) {
    const task = await this.prisma.secretariatTask.findUnique({
      where: { id },
    });
    if (!task) {
      throw new NotFoundException('Secretariat task not found');
    }

    this.assertSecretariatEditor(currentUser);
    assertSubsidiaryAccess(task.subsidiaryId, resolveScopeContext(currentUser));

    await this.prisma.secretariatTask.delete({ where: { id } });
    return { message: 'Secretariat task deleted successfully' };
  }

  async getAllSecretariatTasks(
    ctx: SubsidiaryScopeContext,
    paginationQuery: PaginationQueryDto = {},
  ) {
    let where: Prisma.SecretariatTaskWhereInput = {};
    if (paginationQuery.search) {
      where.title = { contains: paginationQuery.search, mode: 'insensitive' };
    }
    where = withSubsidiaryScope(where, ctx);

    const result = await paginate(
      this.prisma.secretariatTask,
      {
        where,
        include: {
          subsidiary: true,
          assignedTo: true,
          creator: { select: { id: true, userName: true } },
          meeting: { select: { id: true, title: true } },
        },
        orderBy: { dueDate: 'asc' },
      },
      paginationQuery,
    );

    return this.formatTasksInResult(result);
  }

  async searchSecretariatTasks(
    query: {
      title?: string;
      status?: SecretariatTaskStatus;
      dueDate?: string;
      meetingId?: string;
    } & PaginationQueryDto,
    ctx: SubsidiaryScopeContext,
  ) {
    let where: Prisma.SecretariatTaskWhereInput = {};
    if (query.title) {
      where.title = { contains: query.title, mode: 'insensitive' };
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.meetingId) {
      where.meetingId = query.meetingId;
    }
    if (query.dueDate) {
      where.dueDate = new Date(query.dueDate);
    }
    where = withSubsidiaryScope(where, ctx);

    const result = await paginate(
      this.prisma.secretariatTask,
      {
        where,
        include: {
          subsidiary: true,
          assignedTo: true,
          creator: { select: { id: true, userName: true } },
          meeting: { select: { id: true, title: true } },
        },
        orderBy: { dueDate: 'asc' },
      },
      query,
    );

    return this.formatTasksInResult(result);
  }

  private async isUserMatchedToEmployee(
    userId: string,
    employeeId?: string | null,
  ): Promise<boolean> {
    if (!employeeId) return false;
    const emp = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { email: true, userId: true },
    });
    if (!emp) return false;
    if (emp.userId === userId) return true;
    const usr = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    return Boolean(usr && usr.email.toLowerCase() === emp.email.toLowerCase());
  }

  private async notifyTaskAssignee(task: {
    id: string;
    title: string;
    dueDate: Date;
    assignedTo?: { email: string; userId?: string | null } | null;
  }) {
    if (!this.notifications || !task.assignedTo) return;
    const recipientUserId =
      task.assignedTo.userId ||
      (
        await this.prisma.user.findFirst({
          where: { email: task.assignedTo.email },
          select: { id: true },
        })
      )?.id;
    if (!recipientUserId) return;

    await this.notifications
      .createNotification(recipientUserId, {
        title: `Nouvelle tâche assignée : ${task.title}`,
        message: `Échéance : ${task.dueDate.toISOString().split('T')[0]}`,
        type: NotificationType.TASK_ASSIGNED,
        data: { taskId: task.id },
      })
      .catch(() => undefined);
  }
}
