'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useWebsiteI18n } from '../../i18n/client';

const SESSION_KEY = 'monohr_visit_sid';
const ENDPOINT = '/api/analytics/visit';

function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function sendTelemetry(payload: Record<string, unknown>, useBeacon = false): void {
  const body = JSON.stringify(payload);
  try {
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(ENDPOINT, blob)) {
        return;
      }
    }
    void fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      // Ignore network/abort errors
    });
  } catch {
    // Ignore telemetry failures
  }
}

/**
 * Ultra-lightweight, cookieless, non-blocking visitor & duration tracker.
 * Runs on idle after hydration and flushes active foreground duration via sendBeacon.
 */
export function WebsiteTelemetryTracker() {
  const pathname = usePathname() || '/';
  const { locale } = useWebsiteI18n();
  const sessionIdRef = useRef<string>('');
  const activeStartRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const lastSentSecRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!sessionIdRef.current) {
      sessionIdRef.current = getOrCreateSessionId();
    }

    const sessionId = sessionIdRef.current;
    accumulatedMsRef.current = 0;
    lastSentSecRef.current = 0;
    activeStartRef.current = document.visibilityState === 'visible' ? Date.now() : null;

    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source')?.slice(0, 120) || undefined;
    const referrer = document.referrer ? document.referrer.slice(0, 500) : undefined;

    const dispatchPageview = () => {
      sendTelemetry({
        type: 'pageview',
        sessionId,
        path: pathname,
        locale,
        referrer,
        utmSource,
      });
    };

    let idleHandle: number | undefined;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      idleHandle = win.requestIdleCallback(dispatchPageview, { timeout: 1500 });
    } else {
      timeoutHandle = setTimeout(dispatchPageview, 60);
    }

    const flushDuration = (useBeacon: boolean) => {
      if (activeStartRef.current !== null) {
        accumulatedMsRef.current += Date.now() - activeStartRef.current;
        activeStartRef.current = document.visibilityState === 'visible' ? Date.now() : null;
      }
      const totalSec = Math.min(7200, Math.round(accumulatedMsRef.current / 1000));
      if (totalSec > lastSentSecRef.current && totalSec > 0) {
        lastSentSecRef.current = totalSec;
        sendTelemetry(
          {
            type: 'duration',
            sessionId,
            path: pathname,
            locale,
            durationSec: totalSec,
          },
          useBeacon,
        );
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushDuration(true);
        activeStartRef.current = null;
      } else {
        activeStartRef.current = Date.now();
      }
    };

    const handlePageHide = () => {
      flushDuration(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      if (idleHandle !== undefined && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle);
      }
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      flushDuration(true);
    };
  }, [pathname, locale]);

  return null;
}
