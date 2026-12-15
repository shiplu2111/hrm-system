export type PlatformAnnouncementSeverity = 'info' | 'warning' | 'critical';

export type PlatformAnnouncementAudienceType =
  | 'all'
  | 'by_plan'
  | 'by_country'
  | 'specific_tenants';

export type PlatformAnnouncementStatus = 'draft' | 'published' | 'archived';

export interface PlatformAnnouncementStats {
  targetTenantCount: number;
  targetUserCount: number;
  readCount: number;
  dismissalCount: number;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: PlatformAnnouncementSeverity;
  audienceType: PlatformAnnouncementAudienceType;
  targetPlans: string[];
  targetCountries: string[];
  targetTenantIds: string[];
  rolesOnly: boolean;
  startTime: string;
  endTime: string | null;
  dismissible: boolean;
  sendEmail: boolean;
  emailSentAt: string | null;
  sendPush?: boolean;
  pushSentAt?: string | null;
  status: PlatformAnnouncementStatus;
  createdBy?: string | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
  active?: boolean;
  stats?: PlatformAnnouncementStats;
}

export interface CreatePlatformAnnouncementInput {
  title: string;
  body: string;
  severity: PlatformAnnouncementSeverity;
  audienceType: PlatformAnnouncementAudienceType;
  targetPlans?: string[];
  targetCountries?: string[];
  targetTenantIds?: string[];
  rolesOnly?: boolean;
  startTime: string;
  endTime?: string | null;
  dismissible?: boolean;
  sendEmail?: boolean;
  sendPush?: boolean;
  status?: PlatformAnnouncementStatus;
}

export interface UpdatePlatformAnnouncementInput {
  title?: string;
  body?: string;
  severity?: PlatformAnnouncementSeverity;
  audienceType?: PlatformAnnouncementAudienceType;
  targetPlans?: string[];
  targetCountries?: string[];
  targetTenantIds?: string[];
  rolesOnly?: boolean;
  startTime?: string;
  endTime?: string | null;
  dismissible?: boolean;
  sendEmail?: boolean;
  sendPush?: boolean;
  status?: PlatformAnnouncementStatus;
}

export interface AudiencePreviewQuery {
  audienceType: PlatformAnnouncementAudienceType;
  targetPlans?: string[];
  targetCountries?: string[];
  targetTenantIds?: string[];
  rolesOnly?: boolean;
}

export interface AudiencePreviewSampleTenant {
  id: string;
  name: string;
  subdomain: string;
  planId: string;
  country?: string | null;
}

export interface AudiencePreviewResult {
  tenantCount: number;
  userCount: number;
  registeredDeviceCount?: number;
  sampleTenants: AudiencePreviewSampleTenant[];
}

export type PlatformPushBroadcastCategory =
  | 'promotional'
  | 'product_update'
  | 'test_ping'
  | 'operational';

export interface SendPlatformPushBroadcastInput {
  title: string;
  body: string;
  category?: PlatformPushBroadcastCategory;
  actionUrl?: string;
  promoCode?: string;
  audienceType: PlatformAnnouncementAudienceType;
  targetPlans?: string[];
  targetCountries?: string[];
  targetTenantIds?: string[];
  rolesOnly?: boolean;
  sendInApp?: boolean;
  sendMobilePush?: boolean;
  alsoPublishBanner?: boolean;
  bannerSeverity?: PlatformAnnouncementSeverity;
}

export interface PlatformPushBroadcastResult {
  targetedTenants: number;
  targetedUsers: number;
  inAppDelivered: number;
  registeredMobileDevices: number;
  mobilePushAttemptedUsers: number;
  mobilePushSuccessTokens: number;
  mobilePushFailedUsers: number;
  pushConfigured: boolean;
  announcementId?: string | null;
  summaryMessage: string;
  timestamp: string;
}

export interface TenantActiveAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: PlatformAnnouncementSeverity;
  startTime: string;
  endTime: string | null;
  dismissible: boolean;
  rolesOnly: boolean;
}

export interface TenantPreviewQuery {
  announcementId?: string;
  tenantId?: string;
  planId?: string;
  country?: string;
  roleName?: string;
  announcementData?: Partial<CreatePlatformAnnouncementInput>;
}

export interface TenantPreviewResult {
  matches: boolean;
  matchReasons: string[];
  banner: TenantActiveAnnouncement | null;
  tenantInfo: {
    id: string;
    name: string;
    subdomain: string;
    planId: string;
    country: string;
    roleName: string;
  };
}
