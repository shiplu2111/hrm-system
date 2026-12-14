import { BadRequestException, Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';
import type { DecryptedSmtpSettings } from './smtp-settings.utils';

export interface SendMailInput {
  settings: DecryptedSmtpSettings;
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Array<{
    filename: string;
    content: Buffer;
    contentType?: string;
  }>;
}

/** Keeps "Send test email" and queued deliveries from hanging on unreachable hosts. */
const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 20_000;

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

@Injectable()
export class MailService {
  async sendMail(input: SendMailInput): Promise<{ messageId?: string }> {
    const port = Number(input.settings.port || 587);
    const isImplicitTlsPort = port === 465;
    const isStartTlsPort = port === 587 || port === 2587;
    const requireTls = !isImplicitTlsPort && Boolean(input.settings.useTls || isStartTlsPort);

    const transport = nodemailer.createTransport({
      host: input.settings.host.trim(),
      port,
      secure: isImplicitTlsPort,
      requireTLS: requireTls,
      auth:
        input.settings.username || input.settings.password
          ? {
              user: input.settings.username,
              pass: input.settings.password ?? '',
            }
          : undefined,
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });

    try {
      const info = await transport.sendMail({
        from: {
          name: input.settings.fromName,
          address: input.settings.fromAddress,
        },
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
        attachments: input.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType ?? 'application/octet-stream',
        })),
      });
      return { messageId: info?.messageId };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'SMTP delivery failed';
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `Failed to send email: ${message}`,
      });
    } finally {
      transport.close();
    }
  }

  async sendTestEmail(
    settings: DecryptedSmtpSettings,
    toEmail: string,
    companyName: string,
    customSubject?: string,
  ): Promise<{ messageId?: string }> {
    return this.sendMail({
      settings,
      to: toEmail,
      subject: customSubject?.trim() || `${companyName} — SMTP test email`,
      text: [
        'This is a test email from your HRM admin panel SMTP configuration.',
        '',
        `Host: ${settings.host}:${settings.port}`,
        `From: ${settings.fromName} <${settings.fromAddress}>`,
        '',
        'If you received this message, your SMTP settings are working.',
      ].join('\n'),
      html: `<p>This is a test email from your HRM admin panel SMTP configuration.</p>
<p><strong>Host:</strong> ${escapeHtml(settings.host)}:${settings.port}<br/>
<strong>From:</strong> ${escapeHtml(settings.fromName)} &lt;${escapeHtml(settings.fromAddress)}&gt;</p>
<p>If you received this message, your SMTP settings are working.</p>`,
    });
  }
}
