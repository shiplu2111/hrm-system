import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  WebsiteAnalyticsBrowserStat,
  WebsiteAnalyticsCountryStat,
  WebsiteAnalyticsDeviceStat,
  WebsiteAnalyticsOverviewResponse,
  WebsiteAnalyticsPageStat,
  WebsiteAnalyticsRange,
  WebsiteAnalyticsReferrerStat,
  WebsiteAnalyticsTimeseriesPoint,
} from '@hrm/shared-types';
import { PrismaService } from '../../database/prisma.service';
import type { TrackWebsiteVisitDto } from './dto/website-analytics.dto';

export interface VisitRequestMeta {
  ip?: string;
  userAgent?: string;
  countryCode?: string;
  city?: string;
}

const BOT_UA_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|headless|lighthouse|pingdom|uptimerobot|curl|wget|python-requests|go-http-client|axios|node-fetch|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|twitterbot|linkedinbot/i;

const OWN_DOMAINS = new Set(['monohr.io', 'www.monohr.io', 'localhost', '127.0.0.1']);

@Injectable()
export class WebsiteAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private isBotUserAgent(ua?: string): boolean {
    if (!ua || ua.trim().length < 6) return true;
    return BOT_UA_PATTERN.test(ua);
  }

  private normalizePath(rawPath: string): string {
    const trimmed = (rawPath || '/').trim().split('?')[0].split('#')[0] || '/';
    const cleaned = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return cleaned.slice(0, 500);
  }

  private normalizeCountryCode(rawCountry?: string): string {
    const code = (rawCountry || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1') {
      return code;
    }
    return 'XX';
  }

  private normalizeReferrer(rawReferrer?: string): string {
    if (!rawReferrer) return 'Direct';
    const trimmed = rawReferrer.trim();
    if (!trimmed) return 'Direct';
    try {
      const url = new URL(trimmed);
      const host = url.hostname.toLowerCase().replace(/^www\./, '');
      if (!host || OWN_DOMAINS.has(host) || OWN_DOMAINS.has(`www.${host}`)) {
        return 'Direct';
      }
      return host.slice(0, 200);
    } catch {
      return 'Direct';
    }
  }

  private parseUserAgent(ua?: string): {
    deviceType: string;
    browser: string;
    os: string;
  } {
    const s = ua || '';
    let deviceType = 'desktop';
    if (/ipad|tablet|playbook|silk/i.test(s)) {
      deviceType = 'tablet';
    } else if (/mobile|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(s)) {
      deviceType = 'mobile';
    }

    let browser = 'Other';
    if (/edg\//i.test(s)) browser = 'Edge';
    else if (/opr\/|opera/i.test(s)) browser = 'Opera';
    else if (/chrome|crios/i.test(s) && !/edg/i.test(s)) browser = 'Chrome';
    else if (/firefox|fxios/i.test(s)) browser = 'Firefox';
    else if (/safari/i.test(s) && !/chrome|crios/i.test(s)) browser = 'Safari';

    let os = 'Other';
    if (/windows/i.test(s)) os = 'Windows';
    else if (/iphone|ipad|ipod/i.test(s)) os = 'iOS';
    else if (/mac os x|macintosh/i.test(s)) os = 'macOS';
    else if (/android/i.test(s)) os = 'Android';
    else if (/linux/i.test(s)) os = 'Linux';

    return { deviceType, browser, os };
  }

  private computeVisitorHash(dateKey: string, ip: string, ua: string): string {
    const secret =
      process.env.FIELD_ENCRYPTION_KEY ||
      process.env.JWT_SECRET ||
      'monohr-analytics-ephemeral-salt';
    return createHash('sha256')
      .update(`${dateKey}:${ip}:${ua}:${secret}`)
      .digest('hex');
  }

  async trackEvent(dto: TrackWebsiteVisitDto, meta: VisitRequestMeta): Promise<{ tracked: boolean }> {
    const userAgent = meta.userAgent || '';
    if (this.isBotUserAgent(userAgent)) {
      return { tracked: false };
    }

    const now = new Date();
    const dateKey = now.toISOString().slice(0, 10);
    const visitDate = new Date(`${dateKey}T00:00:00.000Z`);
    const path = this.normalizePath(dto.path);
    const sessionId = dto.sessionId.trim().slice(0, 64);

    if (dto.type === 'duration') {
      const durationSec = Math.min(7200, Math.max(0, Math.round(dto.durationSec ?? 0)));
      if (durationSec <= 0) {
        return { tracked: false };
      }

      const existing = await (this.prisma.unscoped as any).websiteVisit.findFirst({
        where: { sessionId, path },
        orderBy: { createdAt: 'desc' },
        select: { id: true, durationSec: true },
      });

      if (existing) {
        if (durationSec > existing.durationSec) {
          await (this.prisma.unscoped as any).websiteVisit.update({
            where: { id: existing.id },
            data: { durationSec },
          });
        }
        return { tracked: true };
      }
      // If duration arrived before pageview or after pageview was missed, fall through and create
    }

    const ip = (meta.ip || '0.0.0.0').split(',')[0].trim();
    const visitorHash = this.computeVisitorHash(dateKey, ip, userAgent);
    const countryCode = this.normalizeCountryCode(meta.countryCode);
    const city = meta.city?.trim().slice(0, 120) || null;
    const referrer = this.normalizeReferrer(dto.referrer);
    const utmSource = dto.utmSource?.trim().slice(0, 120) || null;
    const locale = dto.locale?.trim().slice(0, 16) || null;
    const { deviceType, browser, os } = this.parseUserAgent(userAgent);

    // Prevent accidental double-fire within 3 seconds for same session + path
    const recentDup = await (this.prisma.unscoped as any).websiteVisit.findFirst({
      where: {
        sessionId,
        path,
        createdAt: { gte: new Date(now.getTime() - 3000) },
      },
      select: { id: true },
    });

    if (recentDup) {
      return { tracked: false };
    }

    await (this.prisma.unscoped as any).websiteVisit.create({
      data: {
        visitorHash,
        sessionId,
        path,
        locale,
        countryCode,
        city,
        referrer,
        utmSource,
        deviceType,
        browser,
        os,
        durationSec: dto.type === 'duration' ? Math.min(7200, Math.max(0, Math.round(dto.durationSec ?? 0))) : 0,
        isBot: false,
        visitDate,
      },
    });

    return { tracked: true };
  }

  private resolveDateRange(range: WebsiteAnalyticsRange): { from: Date; to: Date; days: number } {
    const to = new Date();
    const daysMap: Record<WebsiteAnalyticsRange, number> = {
      '24h': 1,
      '7d': 7,
      '30d': 30,
      '90d': 90,
    };
    const days = daysMap[range] ?? 7;
    const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
    return { from, to, days };
  }

  async getOverview(rawRange?: string): Promise<WebsiteAnalyticsOverviewResponse> {
    const range: WebsiteAnalyticsRange =
      rawRange === '24h' || rawRange === '7d' || rawRange === '30d' || rawRange === '90d'
        ? rawRange
        : '7d';

    const { from, to } = this.resolveDateRange(range);
    const fiveMinAgo = new Date(to.getTime() - 5 * 60 * 1000);

    const visits: Array<{
      visitorHash: string;
      sessionId: string;
      path: string;
      countryCode: string;
      referrer: string | null;
      utmSource: string | null;
      deviceType: string;
      browser: string | null;
      durationSec: number;
      visitDate: Date;
      updatedAt: Date;
    }> = await (this.prisma.unscoped as any).websiteVisit.findMany({
      where: {
        isBot: false,
        createdAt: { gte: from, lte: to },
      },
      select: {
        visitorHash: true,
        sessionId: true,
        path: true,
        countryCode: true,
        referrer: true,
        utmSource: true,
        deviceType: true,
        browser: true,
        durationSec: true,
        visitDate: true,
        updatedAt: true,
      },
    });

    const uniqueVisitorSet = new Set<string>();
    const sessionPageCounts = new Map<string, { views: number; totalDuration: number }>();
    const liveVisitorSet = new Set<string>();

    const dateBuckets = new Map<
      string,
      { visitors: Set<string>; views: number; durationSum: number; durationCount: number }
    >();
    const countryBuckets = new Map<
      string,
      { visitors: Set<string>; views: number; durationSum: number; durationCount: number }
    >();
    const pageBuckets = new Map<
      string,
      { visitors: Set<string>; views: number; durationSum: number; durationCount: number }
    >();
    const referrerBuckets = new Map<string, { visitors: Set<string>; views: number }>();
    const deviceBuckets = new Map<string, Set<string>>();
    const browserBuckets = new Map<string, Set<string>>();

    let totalDurationSum = 0;
    let totalDurationCount = 0;

    for (const v of visits) {
      uniqueVisitorSet.add(v.visitorHash);
      if (v.updatedAt >= fiveMinAgo) {
        liveVisitorSet.add(v.visitorHash);
      }

      const sess = sessionPageCounts.get(v.sessionId) ?? { views: 0, totalDuration: 0 };
      sess.views += 1;
      sess.totalDuration += v.durationSec;
      sessionPageCounts.set(v.sessionId, sess);

      if (v.durationSec > 0) {
        totalDurationSum += v.durationSec;
        totalDurationCount += 1;
      }

      const dateStr = v.visitDate.toISOString().slice(0, 10);
      const db = dateBuckets.get(dateStr) ?? {
        visitors: new Set<string>(),
        views: 0,
        durationSum: 0,
        durationCount: 0,
      };
      db.visitors.add(v.visitorHash);
      db.views += 1;
      if (v.durationSec > 0) {
        db.durationSum += v.durationSec;
        db.durationCount += 1;
      }
      dateBuckets.set(dateStr, db);

      const cc = v.countryCode || 'XX';
      const cb = countryBuckets.get(cc) ?? {
        visitors: new Set<string>(),
        views: 0,
        durationSum: 0,
        durationCount: 0,
      };
      cb.visitors.add(v.visitorHash);
      cb.views += 1;
      if (v.durationSec > 0) {
        cb.durationSum += v.durationSec;
        cb.durationCount += 1;
      }
      countryBuckets.set(cc, cb);

      const pb = pageBuckets.get(v.path) ?? {
        visitors: new Set<string>(),
        views: 0,
        durationSum: 0,
        durationCount: 0,
      };
      pb.visitors.add(v.visitorHash);
      pb.views += 1;
      if (v.durationSec > 0) {
        pb.durationSum += v.durationSec;
        pb.durationCount += 1;
      }
      pageBuckets.set(v.path, pb);

      const refSource = v.utmSource || v.referrer || 'Direct';
      const rb = referrerBuckets.get(refSource) ?? { visitors: new Set<string>(), views: 0 };
      rb.visitors.add(v.visitorHash);
      rb.views += 1;
      referrerBuckets.set(refSource, rb);

      const devSet = deviceBuckets.get(v.deviceType || 'desktop') ?? new Set<string>();
      devSet.add(v.visitorHash);
      deviceBuckets.set(v.deviceType || 'desktop', devSet);

      const brSet = browserBuckets.get(v.browser || 'Other') ?? new Set<string>();
      brSet.add(v.visitorHash);
      browserBuckets.set(v.browser || 'Other', brSet);
    }

    const totalSessions = sessionPageCounts.size;
    let bouncedSessions = 0;
    for (const s of sessionPageCounts.values()) {
      if (s.views === 1 && s.totalDuration < 10) {
        bouncedSessions += 1;
      }
    }

    const uniqueVisitors = uniqueVisitorSet.size;
    const totalPageViews = visits.length;
    const avgDurationSec =
      totalDurationCount > 0 ? Math.round(totalDurationSum / totalDurationCount) : 0;
    const bounceRatePercent =
      totalSessions > 0 ? Math.round((bouncedSessions / totalSessions) * 100) : 0;

    const timeseries: WebsiteAnalyticsTimeseriesPoint[] = Array.from(dateBuckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, b]) => ({
        date,
        uniqueVisitors: b.visitors.size,
        pageViews: b.views,
        avgDurationSec: b.durationCount > 0 ? Math.round(b.durationSum / b.durationCount) : 0,
      }));

    const countries: WebsiteAnalyticsCountryStat[] = Array.from(countryBuckets.entries())
      .map(([countryCode, b]) => ({
        countryCode,
        uniqueVisitors: b.visitors.size,
        pageViews: b.views,
        avgDurationSec: b.durationCount > 0 ? Math.round(b.durationSum / b.durationCount) : 0,
        sharePercent: uniqueVisitors > 0 ? Math.round((b.visitors.size / uniqueVisitors) * 100) : 0,
      }))
      .sort((a, b) => b.uniqueVisitors - a.uniqueVisitors)
      .slice(0, 30);

    const topPages: WebsiteAnalyticsPageStat[] = Array.from(pageBuckets.entries())
      .map(([path, b]) => ({
        path,
        uniqueVisitors: b.visitors.size,
        pageViews: b.views,
        avgDurationSec: b.durationCount > 0 ? Math.round(b.durationSum / b.durationCount) : 0,
      }))
      .sort((a, b) => b.pageViews - a.pageViews)
      .slice(0, 25);

    const referrers: WebsiteAnalyticsReferrerStat[] = Array.from(referrerBuckets.entries())
      .map(([source, b]) => ({
        source,
        uniqueVisitors: b.visitors.size,
        pageViews: b.views,
      }))
      .sort((a, b) => b.uniqueVisitors - a.uniqueVisitors)
      .slice(0, 15);

    const devices: WebsiteAnalyticsDeviceStat[] = Array.from(deviceBuckets.entries())
      .map(([deviceType, set]) => ({
        deviceType,
        uniqueVisitors: set.size,
        sharePercent: uniqueVisitors > 0 ? Math.round((set.size / uniqueVisitors) * 100) : 0,
      }))
      .sort((a, b) => b.uniqueVisitors - a.uniqueVisitors);

    const browsers: WebsiteAnalyticsBrowserStat[] = Array.from(browserBuckets.entries())
      .map(([browser, set]) => ({
        browser,
        uniqueVisitors: set.size,
        sharePercent: uniqueVisitors > 0 ? Math.round((set.size / uniqueVisitors) * 100) : 0,
      }))
      .sort((a, b) => b.uniqueVisitors - a.uniqueVisitors)
      .slice(0, 8);

    return {
      range,
      from: from.toISOString(),
      to: to.toISOString(),
      summary: {
        uniqueVisitors,
        totalSessions,
        totalPageViews,
        avgDurationSec,
        bounceRatePercent,
        liveVisitorsLast5m: liveVisitorSet.size,
      },
      timeseries,
      countries,
      topPages,
      referrers,
      devices,
      browsers,
    };
  }
}
