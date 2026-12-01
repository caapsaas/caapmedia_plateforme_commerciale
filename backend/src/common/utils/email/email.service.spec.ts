import { ConfigService } from '@nestjs/config';
import { EmailService } from './email.service';
import * as smtpTransport from './smtp-transport';

describe('EmailService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  const config = {
    get: jest.fn((key: string) =>
      key === 'FRONTEND_URL' ? 'https://app.caapmedia.test' : undefined,
    ),
  } as unknown as ConfigService;

  it('skips SMTP cleanly without throwing when credentials are missing', async () => {
    const service = new EmailService(config);
    const res = await service.sendMail({
      to: 'client@example.com',
      subject: 'Test',
      text: 'Bonjour',
    });
    expect(res.skipped).toBe(true);
    expect(res.sent).toBe(false);
    expect(res.success).toBe(false);
  });

  it('sends email via Nodemailer transport when SMTP is configured', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_USER = 'mailer@caapmedia.test';
    process.env.SMTP_PASS = 'secret';

    const sendMail = jest.fn().mockResolvedValue({ messageId: '<msg-1@test>' });
    jest
      .spyOn(smtpTransport, 'createSmtpTransport')
      .mockReturnValue({ sendMail } as never);

    const service = new EmailService(config);
    const res = await service.sendTransactionalEmail({
      to: 'client@example.com',
      recipientName: 'Jean Dupont',
      subject: 'Facture prête',
      body: 'Votre facture est prête.',
      ctaLabel: 'Voir',
      ctaPath: 'https://app.caapmedia.test/account',
    });

    expect(res.success).toBe(true);
    expect(res.sent).toBe(true);
    expect(res.messageId).toBe('<msg-1@test>');
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'mailer@caapmedia.test',
        to: 'client@example.com',
        subject: 'Facture prête',
      }),
    );
  });
});
