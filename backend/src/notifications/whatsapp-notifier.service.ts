import { Injectable, Logger } from '@nestjs/common';

export interface WhatsappSendResult {
  sent: boolean;
  skipped?: boolean;
  error?: string;
}

@Injectable()
export class WhatsappNotifierService {
  private readonly logger = new Logger(WhatsappNotifierService.name);

  isConfigured(): boolean {
    return Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
    );
  }

  private normalizePhone(phone?: string | null): string | null {
    const digits = (phone ?? '').replace(/[^0-9]/g, '');
    return digits.length >= 8 ? digits : null;
  }

  async sendMilestoneMessage(
    phone: string | null | undefined,
    body: string,
  ): Promise<WhatsappSendResult> {
    if (!this.isConfigured()) {
      return { sent: false, skipped: true };
    }
    const cleanPhone = this.normalizePhone(phone);
    if (!cleanPhone) {
      return { sent: false, skipped: true, error: 'INVALID_PHONE' };
    }

    const token = process.env.WHATSAPP_ACCESS_TOKEN.trim();
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID.trim();
    const version = (process.env.WHATSAPP_GRAPH_API_VERSION || 'v21.0').trim();

    try {
      const response = await fetch(
        `https://graph.facebook.com/${version}/${phoneId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: cleanPhone,
            type: 'text',
            text: { preview_url: false, body },
          }),
        },
      );
      if (!response.ok) {
        const raw = await response.text().catch(() => '');
        this.logger.warn(
          `Échec WhatsApp API (${response.status}) vers ${cleanPhone}: ${raw}`,
        );
        return {
          sent: false,
          error: `HTTP ${response.status}: ${raw.slice(0, 200)}`,
        };
      }
      return { sent: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Erreur WhatsApp vers ${cleanPhone}: ${error}`);
      return { sent: false, error };
    }
  }
}
