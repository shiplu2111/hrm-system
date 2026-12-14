'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mail, RefreshCw } from 'lucide-react';
import { ApiClientError, apiClient } from '../../api/client';
import type { PublicCaptchaChallengeResponse } from '../../api/types';
import { useWebsiteI18n } from '../../i18n/client';
import { Button } from '../marketing';

interface ResendVerificationBoxProps {
  initialEmail?: string;
  defaultOpen?: boolean;
  className?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ResendVerificationBox({
  initialEmail = '',
  defaultOpen = false,
  className = '',
}: ResendVerificationBoxProps) {
  const { t } = useWebsiteI18n();
  const [open, setOpen] = useState(defaultOpen);
  const [workEmail, setWorkEmail] = useState(initialEmail);
  const [captcha, setCaptcha] = useState<PublicCaptchaChallengeResponse | null>(null);
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialEmail && !workEmail) {
      setWorkEmail(initialEmail);
    }
  }, [initialEmail, workEmail]);

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    setCaptchaAnswer('');
    try {
      const challenge = await apiClient.signup.getCaptcha();
      setCaptcha(challenge);
    } catch {
      setCaptcha(null);
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && !captcha && !captchaLoading) {
      void loadCaptcha();
    }
  }, [open, captcha, captchaLoading, loadCaptcha]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  if (!open) {
    return (
      <div className={className}>
        <button
          type="button"
          data-testid="resend-verification-toggle"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-primary-600 hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
          {t('signup.resend.triggerLink')}
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSentMessage(null);

    const normalizedEmail = workEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setErrorMessage(t('signup.resend.errorEmailInvalid'));
      return;
    }
    if (!captcha || !captchaAnswer.trim()) {
      setErrorMessage(t('signup.resend.errorCaptchaRequired'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.signup.resendVerification({
        workEmail: normalizedEmail,
        captchaToken: `${captcha.challengeId}:${captchaAnswer.trim()}`,
      });
      setSentMessage(res.message || t('signup.resend.successBody'));
      setCooldown(res.cooldownSeconds || 45);
      void loadCaptcha();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message || t('signup.resend.errorGeneric'));
      } else {
        setErrorMessage(t('signup.resend.errorGeneric'));
      }
      void loadCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="resend-verification-card"
      className={`text-left rounded-xl border border-[rgb(var(--border-base))] bg-[rgb(var(--bg-muted))]/50 p-4 sm:p-5 space-y-3.5 ${className}`}
    >
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-[rgb(var(--text-primary))]">
          {t('signup.resend.title')}
        </h3>
        <p className="text-xs text-[rgb(var(--text-secondary))] leading-relaxed">
          {t('signup.resend.subtitle')}
        </p>
      </div>

      {sentMessage && (
        <div
          role="status"
          data-testid="resend-verification-success"
          className="rounded-lg border border-success-200 bg-success-50 px-3.5 py-2.5 text-xs text-success-800 space-y-1"
        >
          <div className="font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {t('signup.resend.successTitle')}
          </div>
          <p>{sentMessage}</p>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="resend-verification-error"
          className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-xs text-error-800 flex items-start gap-2"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <div className="space-y-1">
          <label
            htmlFor="resend-work-email"
            className="block text-xs font-semibold text-[rgb(var(--text-primary))]"
          >
            {t('signup.resend.emailLabel')}
          </label>
          <input
            id="resend-work-email"
            type="email"
            value={workEmail}
            onChange={(e) => setWorkEmail(e.target.value)}
            placeholder={t('signup.resend.emailPlaceholder')}
            className="w-full rounded-lg border border-[rgb(var(--border-strong))] bg-[rgb(var(--bg-surface))] px-3 py-2 text-sm text-[rgb(var(--text-primary))] placeholder:text-[rgb(var(--text-muted))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[rgb(var(--text-primary))]">
              {t('signup.resend.captchaLabel')}
            </span>
            <button
              type="button"
              onClick={() => void loadCaptcha()}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              {t('signup.form.captchaRefreshText')}
            </button>
          </div>

          {captchaLoading ? (
            <p className="text-xs text-[rgb(var(--text-muted))] inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              {t('signup.form.captchaLoading')}
            </p>
          ) : captcha ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span
                data-testid="resend-captcha-prompt"
                className="text-xs font-mono font-semibold text-[rgb(var(--text-primary))] shrink-0"
              >
                {captcha.prompt}
              </span>
              <input
                id="resend-captcha-answer"
                type="text"
                inputMode="numeric"
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                placeholder={t('signup.form.captchaPlaceholder')}
                className="flex-1 rounded-lg border border-[rgb(var(--border-strong))] bg-[rgb(var(--bg-surface))] px-3 py-1.5 text-sm text-[rgb(var(--text-primary))] placeholder:text-[rgb(var(--text-muted))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              />
            </div>
          ) : (
            <p className="text-xs text-error-700">{t('signup.form.captchaLoadError')}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={submitting || cooldown > 0}
          >
            {submitting ? t('signup.resend.submittingLabel') : t('signup.resend.submitLabel')}
          </Button>
          {cooldown > 0 && (
            <span className="text-xs text-[rgb(var(--text-muted))]">
              {t('signup.resend.cooldownHint', { seconds: cooldown })}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
