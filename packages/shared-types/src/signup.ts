import type { PublicPlanFeatureView, PublicPlanLimitView } from './billing';

/** Public Self-Service Signup & Provisioning Contracts (Stage E.0 / E.1 / E.2) */

export type PublicSignupAuthMethod = 'password' | 'magic_link';

export interface PublicSignupPayload {
  companyName: string;
  country: string;
  employeeCountBand?: string;
  workEmail: string;
  ownerName: string;
  authMethod?: PublicSignupAuthMethod;
  password?: string;
  desiredSubdomain: string;
  acceptedTerms: boolean;
  termsVersion: string;
  captchaToken: string;
  marketingConsent?: boolean;
  attributionConsent?: boolean;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  referrer?: string;
}

export interface PublicSignupAcceptedResponse {
  accepted: true;
  status: 'verification_sent';
  expiresInHours: number;
  requireApproval?: boolean;
  message: string;
}

export interface PublicSubdomainAvailabilityResponse {
  subdomain: string;
  available: boolean;
  reason: 'reserved' | 'taken' | 'invalid_format' | null;
  message: string;
}

export interface PublicCaptchaChallengeResponse {
  challengeId: string;
  prompt: string;
  expiresAt: string;
  provider?: 'turnstile' | 'local_fallback';
  fallbackActive?: boolean;
  siteKey?: string;
}

export interface PublicSignupVerificationResponse {
  status: 'provisioned' | 'provisioning' | 'pending_approval' | 'rejected' | 'failed';
  tenantId?: string;
  subdomain?: string;
  companyName?: string;
  workEmail?: string;
  loginUrl?: string;
  trialDays?: number;
  trialEndsAt?: string | null;
  rejectionReason?: string | null;
  authMethod?: PublicSignupAuthMethod;
  message: string;
}

export interface PublicTrialConfigResponse {
  trialDays: number;
  requirePaymentCard: boolean;
  requireApproval?: boolean;
  earlyAccessPilotDays?: number;
  termsVersion: string;
  planCode: string;
  planName: string;
  planDescription: string;
  features: PublicPlanFeatureView[];
  limits: PublicPlanLimitView[];
}

export interface ResendSignupVerificationPayload {
  workEmail: string;
  captchaToken: string;
}

export interface ResendSignupVerificationResponse {
  accepted: true;
  status: 'verification_resent';
  expiresInHours: number;
  cooldownSeconds: number;
  message: string;
}

export type EarlyAccessStatus =
  | 'pending_approval'
  | 'provisioned'
  | 'rejected'
  | 'pending'
  | 'verified'
  | 'provisioning'
  | 'failed'
  | 'expired';

export interface PlatformEarlyAccessRequestView {
  id: string;
  companyName: string;
  countryCode: string;
  employeeCountBand: string | null;
  workEmail: string;
  ownerName: string;
  desiredSubdomain: string;
  status: EarlyAccessStatus;
  marketingConsent: boolean;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  verifiedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  adminNotes: string | null;
  provisionedTenantId: string | null;
  loginUrl: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformEarlyAccessCounts {
  pendingApproval: number;
  provisioned: number;
  rejected: number;
  unverified: number;
  failed: number;
}

export interface PlatformEarlyAccessListResponse {
  items: PlatformEarlyAccessRequestView[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  counts: PlatformEarlyAccessCounts;
}

export interface ApproveEarlyAccessInput {
  trialDays?: number;
  adminNotes?: string;
}

export interface ApproveEarlyAccessResult {
  request: PlatformEarlyAccessRequestView;
  tenantId: string;
  subdomain: string;
  loginUrl: string;
  trialDays: number;
  welcomeEmailSent: boolean;
}

export interface RejectEarlyAccessInput {
  reason: string;
  adminNotes?: string;
}
