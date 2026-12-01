import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  DocumentConfidentiality,
  DocumentStatus,
  MeetingPvStatus,
  SecretariatTaskStatus,
  UserRole,
} from '@prisma/client';
import { promises as fs } from 'fs';
import { canReadDocument } from '../common/private-documents/document-access';
import { EmailService } from '../common/utils/email/email.service';
import { LoggerService } from '../common/utils/logger/logger.service';
import { PrismaService } from '../common/utils/prisma/prisma.service';
import { hasExpectedContent, withDocumentFile } from './company-document-file';
import { MeetingReportsService } from './meeting-reports.service';
import { SecretariatService } from './secretariat.service';

const secretary = {
  id: 'secretary',
  role: UserRole.SECRETARY,
  subsidiaryId: 'A',
};
const past = new Date('2026-01-01T08:00:00Z');

function setup() {
  const meeting = {
    id: 'M',
    title: 'Réunion',
    subsidiaryId: 'A',
    meetingDateTime: past,
    updatedAt: past,
    pvStatus: MeetingPvStatus.DRAFT,
    minutes: 'Texte' as string | null,
    minutesFileUrl: null,
    completedAt: null,
    decisionsJson: [
      { id: 'D', title: 'Agir', assignedToId: 'E', dueDate: '2026-12-31' },
    ],
  };
  const prisma = {
    meeting: {
      findUnique: jest.fn().mockResolvedValue(meeting),
      findUniqueOrThrow: jest.fn().mockResolvedValue(meeting),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
    },
    employee: {
      findUnique: jest.fn().mockResolvedValue({ id: 'E', subsidiaryId: 'A' }),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    secretariatTask: {
      create: jest.fn().mockResolvedValue({ id: 'T' }),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({
        id: 'T',
        subsidiaryId: 'A',
        assignedToId: 'E',
        assignedTo: { userId: 'sales' },
      }),
      update: jest.fn().mockResolvedValue({ id: 'T' }),
    },
    companyDocument: {
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ currentVersion: 5 }),
    },
    companyDocumentVersion: { create: jest.fn() },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
    run(prisma),
  );
  const db = prisma as unknown as PrismaService;
  return {
    meeting,
    prisma,
    service: new SecretariatService(
      db,
      { error: jest.fn() } as unknown as LoggerService,
      {} as EmailService,
    ),
    reports: new MeetingReportsService(db),
  };
}

describe('Secretariat security', () => {
  it('applies confidentiality and hides archives from readers', () => {
    const reader = (role: UserRole) => ({ role, subsidiaryId: 'A' });
    const direction = {
      confidentiality: DocumentConfidentiality.DIRECTION,
      status: DocumentStatus.FINAL,
      isActive: true,
    };
    const hr = { ...direction, confidentiality: DocumentConfidentiality.HR };
    expect(canReadDocument(reader(UserRole.COMMERCIAL), direction)).toBe(false);
    expect(
      canReadDocument(reader(UserRole.FINANCIAL_DIRECTOR), direction),
    ).toBe(true);
    expect(canReadDocument(reader(UserRole.FINANCIAL_DIRECTOR), hr)).toBe(
      false,
    );
    const archived = { ...hr, status: DocumentStatus.ARCHIVED };
    expect(canReadDocument(reader(UserRole.HR_MANAGER), archived)).toBe(false);
    expect(canReadDocument(secretary, archived)).toBe(true);
  });

  it('never loads full employee records with tasks', async () => {
    const { prisma, service } = setup();
    await service.updateSecretariatTask(
      'T',
      { status: SecretariatTaskStatus.DONE },
      { id: 'sales', role: UserRole.COMMERCIAL, subsidiaryId: 'A' },
    );
    const summary = {
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        userId: true,
      },
    };
    for (const call of [
      prisma.secretariatTask.findUnique,
      prisma.secretariatTask.update,
    ]) {
      expect(call).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({ assignedTo: summary }) as unknown,
        }),
      );
    }
  });

  it('lets the assignee change only the status', async () => {
    const { prisma, service } = setup();
    await expect(
      service.updateSecretariatTask(
        'T',
        { dueDate: '2027-01-01' },
        { id: 'sales', role: UserRole.COMMERCIAL, subsidiaryId: 'A' },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.secretariatTask.update).not.toHaveBeenCalled();
  });

  it('refuses an assignee from another subsidiary', async () => {
    const { service } = setup();
    await expect(
      service.updateSecretariatTask('T', { assignedToId: 'X' }, secretary),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses edits when the minutes get locked meanwhile', async () => {
    const { prisma, service } = setup();
    prisma.meeting.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.updateMeeting('M', { minutes: 'Modifié' }, secretary),
    ).rejects.toThrow(ConflictException);
    expect(prisma.meeting.update).not.toHaveBeenCalled();
  });

  it('locks only the checked version of started, written minutes', async () => {
    const { meeting, prisma, reports } = setup();
    await reports.lockPv('M', secretary);
    expect(prisma.meeting.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'M', pvStatus: 'DRAFT', updatedAt: past },
      }),
    );
    meeting.minutes = ' ';
    await expect(reports.lockPv('M', secretary)).rejects.toThrow(
      BadRequestException,
    );
    meeting.minutes = 'Texte';
    meeting.meetingDateTime = new Date(Date.now() + 3600000);
    await expect(reports.lockPv('M', secretary)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('converts a decision once and protects its link', async () => {
    const { prisma, service } = setup();
    await service.convertDecisionToTask('M', 'D', {}, secretary);
    expect(prisma.secretariatTask.create).toHaveBeenCalledTimes(1);

    prisma.secretariatTask.findFirst.mockResolvedValue({ id: 'T' });
    await expect(
      service.convertDecisionToTask('M', 'D', {}, secretary),
    ).rejects.toThrow(ConflictException);

    prisma.secretariatTask.findMany.mockResolvedValue([
      { id: 'T', decisionKey: 'D' },
    ]);
    await expect(
      service.updateMeeting('M', { decisionsJson: [] }, secretary),
    ).rejects.toThrow(ConflictException);
  });

  it('numbers versions from the locked row and refuses archived documents', async () => {
    const { prisma, service } = setup();
    const file = { filename: 'f.pdf', originalname: 'f.pdf' };
    const document = { id: 'DOC', subsidiaryId: 'A', isActive: true };
    const upload = () =>
      service.addDocumentVersion(
        'DOC',
        file as Express.Multer.File,
        undefined,
        secretary,
      );
    prisma.companyDocument.findUnique.mockResolvedValue(document);
    await upload();
    expect(prisma.companyDocumentVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ versionNumber: 5 }) as unknown,
    });

    prisma.companyDocument.findUnique.mockResolvedValue({
      ...document,
      isActive: false,
    });
    await expect(upload()).rejects.toThrow(ConflictException);
  });

  it('reports an invitation as failed when SMTP does not send it', async () => {
    const email = new EmailService({
      get: jest.fn(),
    } as unknown as ConfigService);
    jest
      .spyOn(email, 'sendMail')
      .mockResolvedValue({ success: false, sent: false, message: 'SMTP' });
    await expect(
      email.deliverMeetingInvitationEmail('a@test.local', 'A', {
        title: 'R',
        meetingDateTime: past,
      }),
    ).resolves.toEqual({ sent: false, error: 'SMTP' });
  });

  it('rejects and removes a disguised file', async () => {
    expect(hasExpectedContent('a.pdf', Buffer.from('%PDF-1.7'))).toBe(true);
    expect(hasExpectedContent('a.exe', Buffer.from('MZ'))).toBe(false);
    jest.spyOn(fs, 'readFile').mockResolvedValue(Buffer.from('<html>'));
    const remove = jest.spyOn(fs, 'rm').mockResolvedValue(undefined);
    const action = jest.fn();
    await expect(
      withDocumentFile(
        { originalname: 'a.pdf', path: 'stored.pdf' } as Express.Multer.File,
        action,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(action).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith('stored.pdf', { force: true });
    jest.restoreAllMocks();
  });
});
