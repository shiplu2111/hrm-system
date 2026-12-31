import type {
  PlatformPlanDetailView,
  PlatformPlanFeatureView,
  PlatformPlanPriceView,
} from '@hrm/shared-types';
import { apiRequest } from './api-client';

export interface CreatePlatformPlanInput {
  code: string;
  name: string;
  description?: string;
  rank?: number;
  isActive?: boolean;
  isCustom?: boolean;
}

export interface UpdatePlatformPlanInput {
  name?: string;
  code?: string;
  description?: string | null;
  rank?: number;
  isActive?: boolean;
  isCustom?: boolean;
}

export interface UpdatePlanLimitItem {
  limitKey: string;
  value: number | null;
}

export interface UpdatePlanFeatureItem {
  featureKey: string;
  enabled: boolean;
}

export interface CreatePlanPriceInput {
  currency: string;
  billingCycle: 'monthly' | 'annual';
  amount: number;
  perSeatAmount?: number | null;
  effectiveFrom: string;
}

export interface UpdatePlanPriceInput {
  currency?: string;
  billingCycle?: 'monthly' | 'annual';
  amount?: number;
  perSeatAmount?: number | null;
  effectiveFrom?: string;
  effectiveTo?: string | null;
}

export async function listPlatformPlans(): Promise<PlatformPlanDetailView[]> {
  return apiRequest<PlatformPlanDetailView[]>('/platform/plans');
}

export async function getPlatformPlan(id: string): Promise<PlatformPlanDetailView> {
  return apiRequest<PlatformPlanDetailView>(`/platform/plans/${id}`);
}

export async function createPlatformPlan(
  data: CreatePlatformPlanInput,
): Promise<PlatformPlanDetailView> {
  return apiRequest<PlatformPlanDetailView>('/platform/plans', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePlatformPlan(
  id: string,
  data: UpdatePlatformPlanInput,
): Promise<PlatformPlanDetailView> {
  return apiRequest<PlatformPlanDetailView>(`/platform/plans/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function updatePlanLimits(
  id: string,
  limits: UpdatePlanLimitItem[],
): Promise<PlatformPlanDetailView> {
  return apiRequest<PlatformPlanDetailView>(`/platform/plans/${id}/limits`, {
    method: 'PUT',
    body: JSON.stringify({ limits }),
  });
}

export async function updatePlanFeatures(
  id: string,
  features: UpdatePlanFeatureItem[],
): Promise<PlatformPlanDetailView> {
  return apiRequest<PlatformPlanDetailView>(`/platform/plans/${id}/features`, {
    method: 'PUT',
    body: JSON.stringify({ features }),
  });
}

export async function togglePlanFeature(
  planId: string,
  featureKey: string,
  enabled: boolean,
): Promise<PlatformPlanFeatureView> {
  return apiRequest<PlatformPlanFeatureView>('/platform/plans/features/toggle', {
    method: 'PATCH',
    body: JSON.stringify({ planId, featureKey, enabled }),
  });
}

export async function createPlanPrice(
  planId: string,
  data: CreatePlanPriceInput,
): Promise<PlatformPlanPriceView> {
  return apiRequest<PlatformPlanPriceView>(`/platform/plans/${planId}/prices`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePlanPrice(
  planId: string,
  priceId: string,
  data: UpdatePlanPriceInput,
): Promise<PlatformPlanPriceView> {
  return apiRequest<PlatformPlanPriceView>(`/platform/plans/${planId}/prices/${priceId}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deletePlanPrice(
  planId: string,
  priceId: string,
): Promise<{ deleted: true; id: string }> {
  return apiRequest<{ deleted: true; id: string }>(`/platform/plans/${planId}/prices/${priceId}`, {
    method: 'DELETE',
  });
}

export async function deletePlatformPlan(
  planId: string,
): Promise<{ deleted: true; id: string }> {
  return apiRequest<{ deleted: true; id: string }>(`/platform/plans/${planId}`, {
    method: 'DELETE',
  });
}
