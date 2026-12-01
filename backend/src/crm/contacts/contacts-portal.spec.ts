import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ContactStatus,
  CreditNoteStatus,
  ProformaStatus,
  TransactionType,
} from '@prisma/client';
import { RegisterContactDto } from './dto/register-contact.dto';
import * as bcrypt from 'bcrypt';
import { EmailService } from '../../common/utils/email/email.service';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { ContactsService } from './contacts.service';

describe('ContactsService Customer Portal', () => {
  const emailService = {
    sendWelcomeEmail: jest.fn(),
    sendPasswordResetEmail: jest.fn(),
    sendPasswordResetOtpEmail: jest.fn(),
  } as unknown as EmailService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('updates own profile fields safely and blocks duplicate emails', async () => {
    const prisma = {
      contact: {
        findFirst: jest.fn().mockResolvedValueOnce({ id: 'other' }),
        update: jest.fn(),
      },
    };
    const service = new ContactsService(
      prisma as unknown as PrismaService,
      {} as JwtService,
      emailService,
    );

    await expect(
      service.updateOwnProfile('cnt-1', { email: 'taken@test.com' }),
    ).rejects.toThrow(ConflictException);

    prisma.contact.findFirst.mockResolvedValueOnce(null);
    prisma.contact.update.mockResolvedValue({
      id: 'cnt-1',
      contactName: 'Marie Updated',
      company: 'Acme',
      email: 'marie@test.com',
      phone: '699112233',
      address: 'Akwa',
      niu: 'M123',
      rccm: 'RC-456',
      passwordHash: 'secret',
      passwordResetToken: 'tok',
      passwordResetExpires: new Date(),
    });

    const updated = await service.updateOwnProfile('cnt-1', {
      contactName: 'Marie Updated',
      niu: 'M123',
      rccm: 'RC-456',
    });

    expect(updated).toMatchObject({
      contactName: 'Marie Updated',
      niu: 'M123',
    });
    expect(updated).not.toHaveProperty('passwordHash');
    expect(updated).not.toHaveProperty('passwordResetToken');
  });

  it('verifies current password before changing password', async () => {
    const oldHash = bcrypt.hashSync('OldPassword1!', 4);
    const prisma = {
      contact: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cnt-1',
          passwordHash: oldHash,
          status: ContactStatus.ACTIVE,
        }),
        update: jest.fn().mockResolvedValue({ id: 'cnt-1' }),
      },
    };
    const service = new ContactsService(
      prisma as unknown as PrismaService,
      {} as JwtService,
      emailService,
    );

    await expect(
      service.changeOwnPassword('cnt-1', {
        currentPassword: 'WrongPassword',
        newPassword: 'NewPassword1!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    const res = await service.changeOwnPassword('cnt-1', {
      currentPassword: 'OldPassword1!',
      newPassword: 'NewPassword1!',
    });
    expect(res.message).toContain('succès');
    expect(prisma.contact.update).toHaveBeenCalledTimes(1);
  });

  it('runs forgot-password and 6-digit email OTP reset cleanly', async () => {
    const prisma = {
      contact: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'cnt-1',
            email: 'client@test.com',
            contactName: 'Jean',
          })
          .mockResolvedValueOnce(null),
        update: jest.fn().mockResolvedValue({ id: 'cnt-1' }),
      },
    };
    const service = new ContactsService(
      prisma as unknown as PrismaService,
      {} as JwtService,
      emailService,
    );

    await service.forgotPassword({ email: 'client@test.com' });
    expect(prisma.contact.update).toHaveBeenCalledWith({
      where: { id: 'cnt-1' },
      data: expect.objectContaining({
        passwordResetToken: expect.any(String),
        passwordResetExpires: expect.any(Date),
      }),
    });
    expect(emailService.sendPasswordResetOtpEmail).toHaveBeenCalledTimes(1);

    const otpCode = (emailService.sendPasswordResetOtpEmail as jest.Mock).mock
      .calls[0][1] as string;
    expect(otpCode).toMatch(/^\d{6}$/);

    await expect(
      service.verifyPasswordResetOtp({
        email: 'client@test.com',
        code: '000000',
      }),
    ).rejects.toThrow(BadRequestException);

    prisma.contact.findFirst.mockResolvedValueOnce({ id: 'cnt-1' });
    await expect(
      service.verifyPasswordResetOtp({
        email: 'client@test.com',
        code: otpCode,
      }),
    ).resolves.toEqual({ valid: true, message: 'Code OTP vérifié.' });

    await expect(
      service.resetPasswordWithToken({
        code: otpCode,
        newPassword: 'Password123!',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.resetPasswordWithToken({
        email: 'client@test.com',
        code: '000000',
        newPassword: 'Password123!',
      }),
    ).rejects.toThrow(BadRequestException);

    prisma.contact.findFirst.mockResolvedValueOnce({ id: 'cnt-1' });
    const resetRes = await service.resetPasswordWithToken({
      email: 'client@test.com',
      code: otpCode,
      newPassword: 'Password123!',
    });
    expect(resetRes.message).toContain('réinitialisé');
    expect(prisma.contact.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          email: { equals: 'client@test.com', mode: 'insensitive' },
          status: ContactStatus.ACTIVE,
        }),
      }),
    );
    expect(prisma.contact.update).toHaveBeenLastCalledWith({
      where: { id: 'cnt-1' },
      data: expect.objectContaining({
        passwordResetToken: null,
        passwordResetExpires: null,
        isVerified: true,
      }),
    });
  });

  it('returns access_token and redacted contact on register for immediate portal redirect', async () => {
    const prisma = {
      contact: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'CNT-NEW',
          contactName: 'Alice Client',
          email: 'alice@test.cm',
          passwordHash: 'secret-hash',
          passwordResetToken: null,
        }),
      },
    };
    const jwtService = { sign: jest.fn().mockReturnValue('jwt-token-123') };
    const service = new ContactsService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
      emailService,
    );

    const result = await service.register({
      contactName: 'Alice Client',
      company: 'Studio Alice',
      email: 'alice@test.cm',
      phone: '+237690001122',
      address: 'Douala',
      password: 'Password123!',
    });

    expect(jwtService.sign).toHaveBeenCalledWith({
      sub: 'CNT-NEW',
      email: 'alice@test.cm',
      type: 'contact',
    });
    expect(result).toEqual({
      access_token: 'jwt-token-123',
      contact: expect.objectContaining({
        id: 'CNT-NEW',
        email: 'alice@test.cm',
      }),
    });
    expect(result.contact).not.toHaveProperty('passwordHash');
  });

  it('attaches payments and ISSUED credit notes to customer orders, and handles proforma accept/reject', async () => {
    const notifyUsersByRole = jest.fn().mockResolvedValue([]);
    const prisma = {
      order: {
        findMany: jest.fn().mockResolvedValue([{ id: 'ORD-1' }]),
        count: jest.fn().mockResolvedValue(1),
      },
      financialTransaction: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'TRX-1',
            relatedDocumentId: 'ORD-1',
            amount: 15000,
            transactionDate: new Date(),
            description: 'Acompte',
            status: 'VALIDE',
          },
        ]),
      },
      proforma: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'PRO-1',
          proformaNumber: 'PRO-DLA-001',
          clientName: 'Jean',
          contactId: 'cnt-1',
          subsidiaryId: 'sub-1',
          createdBy: 'usr-1',
          status: ProformaStatus.SENT,
          validityDate: new Date(Date.now() + 86400_000),
        }),
        update: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'PRO-1',
          ...data,
        })),
      },
    };

    const service = new ContactsService(
      prisma as unknown as PrismaService,
      {} as JwtService,
      emailService,
      { notifyUsersByRole } as never,
    );

    const orders = await service.getContactOrders('cnt-1', {});
    expect(prisma.financialTransaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          relatedDocumentId: { in: ['ORD-1'] },
          financialTransactionType: TransactionType.RECETTE,
        },
      }),
    );
    expect(orders.data[0].payments).toHaveLength(1);
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          customerCreditNotes: expect.objectContaining({
            where: { status: CreditNoteStatus.ISSUED },
          }),
        }),
      }),
    );

    const accepted = await service.acceptContactProforma('PRO-1', 'cnt-1');
    expect(accepted.status).toBe(ProformaStatus.ACCEPTED);
    expect(notifyUsersByRole).toHaveBeenCalledTimes(1);

    const rejected = await service.rejectContactProforma(
      'PRO-1',
      'cnt-1',
      'Prix trop élevé',
    );
    expect(rejected.status).toBe(ProformaStatus.REJECTED);
    expect(rejected.rejectionReason).toBe('Prix trop élevé');
  });

  it('validates RegisterContactDto with ISO since date string under implicit conversion', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });

    const transformed = (await pipe.transform(
      {
        contactName: 'Paul Client',
        company: 'Studio Paul',
        email: 'paul@studio.cm',
        phone: '+237699001122',
        address: 'Douala',
        password: 'Password123!',
        subsidiaryId: 'sub-1',
        since: '2026-12-01T10:00:00.000Z',
        isVerified: true,
      },
      { type: 'body', metatype: RegisterContactDto },
    )) as RegisterContactDto;

    expect(transformed.since).toBe('2026-12-01T10:00:00.000Z');
  });

  it('computes proforma item totals without selecting nonexistent schema columns', async () => {
    const prisma = {
      proforma: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'PRO-2',
            items: [
              {
                id: 'PI-1',
                quantity: 2,
                unitPrice: 1000,
                discount: 10,
                discountType: 'PERCENT',
                assemblyPrice: 200,
              },
            ],
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const service = new ContactsService(
      prisma as unknown as PrismaService,
      {} as JwtService,
      emailService,
    );

    const res = await service.getContactProformas('cnt-1', {});
    expect(prisma.proforma.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          items: {
            select: expect.not.objectContaining({ total: true }),
          },
        }),
      }),
    );
    expect(res.data[0].items[0].total).toBe(2000);
  });
});
