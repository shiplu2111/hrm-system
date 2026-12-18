import { NextResponse } from 'next/server';
import { z } from 'zod';
import { env } from '../../../../env';

const visitSchema = z.object({
  type: z.enum(['pageview', 'duration']),
  sessionId: z.string().min(4).max(64),
  path: z.string().min(1).max(500),
  locale: z.string().max(16).optional(),
  referrer: z.string().max(500).optional(),
  utmSource: z.string().max(120).optional(),
  durationSec: z.number().int().min(0).max(7200).optional(),
});

/**
 * Same-origin cookieless visitor & duration collector.
 * Preserves Cloudflare Geo headers (cf-ipcountry, cf-ipcity) and forwards to @hrm/api
 * without blocking page rendering or requiring third-party scripts.
 */
export async function POST(request: Request) {
  try {
    const rawText = await request.text();
    if (!rawText || rawText.length > 4096) {
      return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }

    let json: unknown = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }

    const parsed = visitSchema.safeParse(json);
    if (!parsed.success) {
      return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }

    const headers = request.headers;
    const ip =
      headers.get('cf-connecting-ip') ||
      headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      headers.get('x-real-ip') ||
      '';
    const countryCode =
      headers.get('cf-ipcountry') ||
      headers.get('x-vercel-ip-country') ||
      headers.get('x-geo-country') ||
      '';
    const city = headers.get('cf-ipcity') || headers.get('x-geo-city') || '';
    const userAgent = headers.get('user-agent') || '';

    const apiBase = env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);

    try {
      await fetch(`${apiBase}/api/v1/public/analytics/track`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(ip ? { 'x-forwarded-for': ip, 'x-real-ip': ip } : {}),
          ...(countryCode ? { 'x-geo-country': countryCode } : {}),
          ...(city ? { 'x-geo-city': city } : {}),
          ...(userAgent ? { 'user-agent': userAgent } : {}),
        },
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Non-blocking telemetry: always fail silently
  }

  return new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
}
