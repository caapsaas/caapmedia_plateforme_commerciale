import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createSmtpTransport, smtpTransportOptions } from './smtp-transport';

export interface EmailSendResult {
  success: boolean;
  sent?: boolean;
  skipped?: boolean;
  messageId?: string;
  message: string;
  error?: string;
}

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly configService: ConfigService) {}

  private getFrontendUrl(): string {
    return (
      this.configService.get<string>('FRONTEND_URL') || 'http://localhost:5173'
    );
  }

  private getFromAddress(): string {
    return (
      this.configService.get<string>('SMTP_FROM') ||
      this.configService.get<string>('SMTP_USER') ||
      process.env.SMTP_USER ||
      'no-reply@caapmedia.com'
    );
  }

  /**
   * Envoie un e-mail réel via Nodemailer quand SMTP est configuré ; sinon
   * journalise un avertissement sans bloquer l'opération métier.
   */
  async sendMail(options: SendMailOptions): Promise<EmailSendResult> {
    if (!options.to?.trim()) {
      return {
        success: false,
        skipped: true,
        sent: false,
        message: 'Destinataire e-mail absent.',
      };
    }

    let transport: ReturnType<typeof createSmtpTransport>;
    try {
      const smtpOptions = smtpTransportOptions(process.env);
      transport = createSmtpTransport(smtpOptions);
    } catch (err) {
      const reason =
        err instanceof ServiceUnavailableException
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Configuration SMTP indisponible';
      this.logger.warn(
        `SMTP non configuré — envoi ignoré pour ${options.to} (${options.subject}): ${reason}`,
      );
      return {
        success: false,
        skipped: true,
        sent: false,
        message: reason,
      };
    }

    try {
      const info = await transport.sendMail({
        from: this.getFromAddress(),
        to: options.to,
        subject: options.subject,
        text: options.text,
        ...(options.html ? { html: options.html } : {}),
      });
      return {
        success: true,
        sent: true,
        messageId: info.messageId,
        message: 'Email envoyé avec succès',
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Échec d’envoi SMTP vers ${options.to} (${options.subject}): ${message}`,
      );
      return {
        success: false,
        sent: false,
        message: "Échec d'envoi de l'e-mail",
        error: message,
      };
    }
  }

  sendTransactionalEmail(options: {
    to: string;
    recipientName?: string;
    subject: string;
    body: string;
    ctaLabel?: string;
    ctaUrl?: string;
  }): Promise<EmailSendResult> {
    const greeting = options.recipientName
      ? `Bonjour ${options.recipientName},`
      : 'Bonjour,';
    const ctaLine = options.ctaUrl
      ? `\n\n${options.ctaLabel || 'Accéder à la plateforme'} : ${options.ctaUrl}`
      : '';
    const text = `${greeting}\n\n${options.body}${ctaLine}\n\nCordialement,\nL'équipe CAAP Media`;
    const html = `
      <div style="font-family:Segoe UI,Arial,sans-serif;line-height:1.5;color:#0f172a;max-width:600px;margin:0 auto;">
        <p>${greeting}</p>
        <p style="white-space:pre-line;">${options.body}</p>
        ${
          options.ctaUrl
            ? `<p style="margin:20px 0;"><a href="${options.ctaUrl}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">${options.ctaLabel || 'Consulter'}</a></p>`
            : ''
        }
        <p style="color:#475569;font-size:13px;">Cordialement,<br/>L'équipe CAAP Media</p>
      </div>
    `;
    return this.sendMail({
      to: options.to,
      subject: options.subject,
      text,
      html,
    });
  }

  sendWelcomeEmail(email: string, tempPassword: string, contactName: string) {
    const loginUrl = `${this.getFrontendUrl()}/account`;
    const subject = 'Bienvenue sur CAAP Media - Vos identifiants de connexion';
    const text = [
      `Cher/Chère ${contactName},`,
      '',
      'Votre compte client a été créé avec succès sur notre plateforme.',
      '',
      'Identifiants de connexion :',
      `- Email : ${email}`,
      `- Mot de passe temporaire : ${tempPassword}`,
      '',
      'Veuillez vous connecter et changer votre mot de passe lors de votre première connexion.',
      `Lien de connexion : ${loginUrl}`,
      '',
      'Cordialement,',
      "L'équipe CAAP Media",
    ].join('\n');

    void this.sendMail({ to: email, subject, text });
    return { success: true, message: 'Email envoyé avec succès' };
  }

  sendPasswordResetEmail(
    email: string,
    tempPasswordOrToken: string,
    contactName: string,
    options?: { resetUrl?: string },
  ) {
    const targetUrl =
      options?.resetUrl ||
      `${this.getFrontendUrl()}/account?resetToken=${encodeURIComponent(tempPasswordOrToken)}`;
    const subject = 'CAAP Media - Réinitialisation de votre mot de passe';
    const isLinkFlow = Boolean(options?.resetUrl);
    const text = isLinkFlow
      ? [
          `Cher/Chère ${contactName},`,
          '',
          'Vous avez demandé la réinitialisation de votre mot de passe client.',
          `Utilisez ce lien sécurisé (valable 1 heure) : ${targetUrl}`,
          `Code de réinitialisation : ${tempPasswordOrToken}`,
          '',
          "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
          '',
          'Cordialement,',
          "L'équipe CAAP Media",
        ].join('\n')
      : [
          `Cher/Chère ${contactName},`,
          '',
          'Votre mot de passe a été réinitialisé.',
          `Nouveau mot de passe temporaire : ${tempPasswordOrToken}`,
          '',
          'Veuillez vous connecter et changer votre mot de passe dès que possible.',
          `Lien de connexion : ${this.getFrontendUrl()}/account`,
          '',
          'Cordialement,',
          "L'équipe CAAP Media",
        ].join('\n');

    void this.sendMail({ to: email, subject, text });
    return {
      success: true,
      message: 'Email de réinitialisation envoyé avec succès',
    };
  }

  sendPasswordResetOtpEmail(
    email: string,
    otpCode: string,
    contactName: string,
    ttlMinutes = 15,
  ) {
    const subject = `CAAP Media - Votre code de vérification : ${otpCode}`;
    const text = [
      `Bonjour ${contactName},`,
      '',
      'Vous avez demandé la réinitialisation de votre mot de passe client CAAP Media.',
      `Votre code OTP à usage unique (valable ${ttlMinutes} minutes) : ${otpCode}`,
      '',
      "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
      '',
      'Cordialement,',
      "L'équipe CAAP Media",
    ].join('\n');

    const html = [
      `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;border:1px solid #e2e8f0;border-radius:12px;">`,
      `<p style="margin:0 0 12px;">Bonjour <strong>${contactName}</strong>,</p>`,
      `<p style="margin:0 0 16px;">Utilisez ce code de vérification à 6 chiffres pour réinitialiser votre mot de passe client (valable <strong>${ttlMinutes} minutes</strong>) :</p>`,
      `<div style="margin:20px 0;padding:16px;text-align:center;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;font-size:28px;font-weight:700;letter-spacing:8px;color:#0f172a;">${otpCode}</div>`,
      `<p style="margin:0 0 12px;font-size:13px;color:#475569;">Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.</p>`,
      `<p style="margin:16px 0 0;font-size:13px;color:#64748b;">Cordialement,<br/>L'équipe CAAP Media</p>`,
      `</div>`,
    ].join('');

    void this.sendMail({ to: email, subject, text, html });
    return {
      success: true,
      message: 'Code OTP envoyé avec succès',
    };
  }

  /**
   * Convocation envoyée automatiquement à chaque participant d'une réunion
   * créée par le secrétariat (voir SecretariatService.createMeeting).
   */
  sendMeetingInvitationEmail(
    email: string,
    participantName: string,
    meeting: {
      title: string;
      meetingDateTime: Date;
      meetingLocation?: string | null;
      agenda?: string | null;
      organizerName?: string | null;
    },
  ) {
    const formattedDate = meeting.meetingDateTime.toLocaleString('fr-FR', {
      dateStyle: 'full',
      timeStyle: 'short',
    });

    const subject = `Convocation - ${meeting.title}`;
    const text = [
      `Cher/Chère ${participantName},`,
      '',
      'Vous êtes convié(e) à la réunion suivante :',
      `- Objet : ${meeting.title}`,
      `- Date et heure : ${formattedDate}`,
      `- Lieu : ${meeting.meetingLocation || 'À préciser'}`,
      `- Organisée par : ${meeting.organizerName || 'Le secrétariat'}`,
      '',
      'Ordre du jour :',
      meeting.agenda || 'Communiqué ultérieurement.',
      '',
      `Lien de connexion : ${this.getFrontendUrl()}/dashboard`,
      '',
      'Cordialement,',
      "L'équipe CAAP Media",
    ].join('\n');

    void this.sendMail({ to: email, subject, text });
    return { success: true, message: 'Convocation envoyée avec succès' };
  }

  async deliverMeetingInvitationEmail(
    email: string,
    participantName: string,
    meeting: {
      title: string;
      meetingDateTime: Date;
      meetingLocation?: string | null;
      agenda?: string | null;
      organizerName?: string | null;
    },
  ): Promise<{ sent: boolean; error?: string }> {
    const formattedDate = meeting.meetingDateTime.toLocaleString('fr-FR', {
      dateStyle: 'full',
      timeStyle: 'short',
    });

    const subject = `Convocation - ${meeting.title}`;
    const text = [
      `Cher/Chère ${participantName},`,
      '',
      'Vous êtes convié(e) à la réunion suivante :',
      `- Objet : ${meeting.title}`,
      `- Date et heure : ${formattedDate}`,
      `- Lieu : ${meeting.meetingLocation || 'À préciser'}`,
      `- Organisée par : ${meeting.organizerName || 'Le secrétariat'}`,
      '',
      'Ordre du jour :',
      meeting.agenda || 'Communiqué ultérieurement.',
      '',
      `Lien de connexion : ${this.getFrontendUrl()}/dashboard/secretariat`,
      '',
      'Cordialement,',
      "L'équipe CAAP Media",
    ].join('\n');

    try {
      const result = await this.sendMail({ to: email, subject, text });
      return result.sent
        ? { sent: true }
        : { sent: false, error: result.message };
    } catch (error) {
      return {
        sent: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  sendAccountingAccessNotificationEmail(
    email: string,
    recipientName: string,
    subject: string,
    body: string,
  ) {
    const text = [
      `Cher/Chère ${recipientName},`,
      '',
      body,
      '',
      `Lien de connexion : ${this.getFrontendUrl()}/dashboard`,
      '',
      'Cordialement,',
      "L'équipe CAAP Media",
    ].join('\n');

    void this.sendMail({ to: email, subject, text });
    return { success: true, message: 'Email envoyé avec succès' };
  }
}
