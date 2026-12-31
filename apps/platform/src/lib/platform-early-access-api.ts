import type {
  ApproveEarlyAccessInput,
  ApproveEarlyAccessResult,
  PlatformEarlyAccessListResponse,
  PlatformEarlyAccessRequestView,
  RejectEarlyAccessInput,
} from '@hrm/shared-types';
import { apiRequest } from './api-client';

export interface EarlyAccessListQuery {
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export function listEarlyAccessRequests(
  query: EarlyAccessListQuery = {},
): Promise<PlatformEarlyAccessListResponse> {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  const qs = params.toString();
  return apiRequest<PlatformEarlyAccessListResponse>(
    `/platform/early-access${qs ? `?${qs}` : ''}`,
  );
}

export function approveEarlyAccessRequest(
  id: string,
  input: ApproveEarlyAccessInput = {},
): Promise<ApproveEarlyAccessResult> {
  return apiRequest<ApproveEarlyAccessResult>(
    `/platform/early-access/${encodeURIComponent(id)}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function rejectEarlyAccessRequest(
  id: string,
  input: RejectEarlyAccessInput,
): Promise<PlatformEarlyAccessRequestView> {
  return apiRequest<PlatformEarlyAccessRequestView>(
    `/platform/early-access/${encodeURIComponent(id)}/reject`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}
