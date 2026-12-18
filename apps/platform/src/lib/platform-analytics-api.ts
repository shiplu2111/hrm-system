import type {
  WebsiteAnalyticsOverviewResponse,
  WebsiteAnalyticsRange,
} from '@hrm/shared-types';
import { apiRequest } from './api-client';

export function getWebsiteAnalyticsOverview(
  range: WebsiteAnalyticsRange = '7d',
): Promise<WebsiteAnalyticsOverviewResponse> {
  return apiRequest<WebsiteAnalyticsOverviewResponse>(
    `/platform/analytics/overview?range=${encodeURIComponent(range)}`,
  );
}
