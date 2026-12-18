export type WebsiteAnalyticsRange = '24h' | '7d' | '30d' | '90d';

export interface TrackWebsiteVisitPayload {
  type: 'pageview' | 'duration';
  sessionId: string;
  path: string;
  locale?: string;
  referrer?: string;
  utmSource?: string;
  durationSec?: number;
}

export interface WebsiteAnalyticsSummary {
  uniqueVisitors: number;
  totalSessions: number;
  totalPageViews: number;
  avgDurationSec: number;
  bounceRatePercent: number;
  liveVisitorsLast5m: number;
}

export interface WebsiteAnalyticsTimeseriesPoint {
  date: string;
  uniqueVisitors: number;
  pageViews: number;
  avgDurationSec: number;
}

export interface WebsiteAnalyticsCountryStat {
  countryCode: string;
  uniqueVisitors: number;
  pageViews: number;
  avgDurationSec: number;
  sharePercent: number;
}

export interface WebsiteAnalyticsPageStat {
  path: string;
  uniqueVisitors: number;
  pageViews: number;
  avgDurationSec: number;
}

export interface WebsiteAnalyticsReferrerStat {
  source: string;
  uniqueVisitors: number;
  pageViews: number;
}

export interface WebsiteAnalyticsDeviceStat {
  deviceType: string;
  uniqueVisitors: number;
  sharePercent: number;
}

export interface WebsiteAnalyticsBrowserStat {
  browser: string;
  uniqueVisitors: number;
  sharePercent: number;
}

export interface WebsiteAnalyticsOverviewResponse {
  range: WebsiteAnalyticsRange;
  from: string;
  to: string;
  summary: WebsiteAnalyticsSummary;
  timeseries: WebsiteAnalyticsTimeseriesPoint[];
  countries: WebsiteAnalyticsCountryStat[];
  topPages: WebsiteAnalyticsPageStat[];
  referrers: WebsiteAnalyticsReferrerStat[];
  devices: WebsiteAnalyticsDeviceStat[];
  browsers: WebsiteAnalyticsBrowserStat[];
}
