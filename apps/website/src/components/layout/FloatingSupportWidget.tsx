'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';

export interface FloatingSupportLabels {
  buttonLabel: string;
  heading: string;
  subheading: string;
  whatsappLabel: string;
  whatsappHint: string;
  demoLabel: string;
  demoHint: string;
  earlyAccessLabel: string;
  contactLabel: string;
  closeLabel: string;
}

interface FloatingSupportWidgetProps {
  whatsappHref: string | null;
  demoHref: string;
  signupHref: string;
  labels: FloatingSupportLabels;
}

function ChatBubbleIcon() {
  return (
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

export function FloatingSupportWidget({
  whatsappHref,
  demoHref,
  signupHref,
  labels,
}: FloatingSupportWidgetProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end gap-3">
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={labels.heading}
          className="w-[310px] sm:w-[340px] rounded-2xl border border-[rgb(var(--border-strong))] bg-[rgb(var(--bg-surface))] shadow-xl p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[rgb(var(--text-primary))]">{labels.heading}</p>
              <p className="text-xs text-[rgb(var(--text-muted))] mt-0.5 leading-relaxed">
                {labels.subheading}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              aria-label={labels.closeLabel}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[rgb(var(--text-muted))] hover:bg-[rgb(var(--bg-subtle))] hover:text-[rgb(var(--text-primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2">
            {whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-xl border border-success-200 bg-success-50 hover:bg-success-100 px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className="w-9 h-9 rounded-lg bg-success-600 text-white flex items-center justify-center shrink-0">
                  <ChatBubbleIcon />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[rgb(var(--text-primary))]">
                    {labels.whatsappLabel}
                  </span>
                  <span className="block text-xs text-[rgb(var(--text-secondary))]">
                    {labels.whatsappHint}
                  </span>
                </span>
              </a>
            ) : null}

            <Link
              href={demoHref}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between gap-3 rounded-xl border border-[rgb(var(--border-base))] bg-[rgb(var(--bg-base))]/60 hover:bg-[rgb(var(--bg-subtle))] px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[rgb(var(--text-primary))]">
                  {labels.demoLabel}
                </span>
                <span className="block text-xs text-[rgb(var(--text-muted))]">{labels.demoHint}</span>
              </span>
              <span className="text-xs font-semibold text-primary-600 shrink-0" aria-hidden="true">
                →
              </span>
            </Link>

            <Link
              href={signupHref}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between gap-3 rounded-xl border border-primary-200 bg-primary-50/70 hover:bg-primary-100/70 px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[rgb(var(--text-primary))]">
                  {labels.earlyAccessLabel}
                </span>
                <span className="block text-xs text-[rgb(var(--text-secondary))]">
                  {labels.contactLabel}
                </span>
              </span>
              <span className="text-xs font-semibold text-primary-700 shrink-0" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </div>
      ) : null}

      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="min-h-[48px] inline-flex items-center gap-2 rounded-full bg-primary-600 hover:bg-primary-700 text-white px-4 py-2.5 text-sm font-semibold shadow-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        <ChatBubbleIcon />
        <span>{labels.buttonLabel}</span>
      </button>
    </div>
  );
}
