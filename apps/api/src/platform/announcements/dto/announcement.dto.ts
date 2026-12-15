import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  PlatformAnnouncementAudienceType,
  PlatformAnnouncementSeverity,
  PlatformAnnouncementStatus,
} from '@prisma/client';
import type {
  CreatePlatformAnnouncementInput,
  AudiencePreviewQuery,
  PlatformPushBroadcastCategory,
  SendPlatformPushBroadcastInput,
  TenantPreviewQuery,
  UpdatePlatformAnnouncementInput,
} from '@hrm/shared-types';

export class CreatePlatformAnnouncementDto implements CreatePlatformAnnouncementInput {
  @IsString()
  @IsNotEmpty({ message: 'Title is required' })
  @MinLength(3, { message: 'Title must be at least 3 characters' })
  title!: string;

  @IsString()
  @IsNotEmpty({ message: 'Body is required' })
  @MinLength(5, { message: 'Body must be at least 5 characters' })
  body!: string;

  @IsEnum(PlatformAnnouncementSeverity, {
    message: 'Severity must be one of: info, warning, critical',
  })
  severity!: PlatformAnnouncementSeverity;

  @IsEnum(PlatformAnnouncementAudienceType, {
    message: 'Audience type must be one of: all, by_plan, by_country, specific_tenants',
  })
  audienceType!: PlatformAnnouncementAudienceType;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetPlans?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetCountries?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetTenantIds?: string[];

  @IsBoolean()
  @IsOptional()
  rolesOnly?: boolean;

  @IsISO8601({}, { message: 'Start time must be a valid ISO 8601 date string' })
  startTime!: string;

  @ValidateIf((o) => !!o.endTime)
  @IsISO8601({}, { message: 'End time must be a valid ISO 8601 date string' })
  @IsOptional()
  endTime?: string | null;

  @IsBoolean()
  @IsOptional()
  dismissible?: boolean;

  @IsBoolean()
  @IsOptional()
  sendEmail?: boolean;

  @IsBoolean()
  @IsOptional()
  sendPush?: boolean;

  @IsEnum(PlatformAnnouncementStatus)
  @IsOptional()
  status?: PlatformAnnouncementStatus;
}

export class UpdatePlatformAnnouncementDto implements UpdatePlatformAnnouncementInput {
  @IsString()
  @IsOptional()
  @MinLength(3, { message: 'Title must be at least 3 characters' })
  title?: string;

  @IsString()
  @IsOptional()
  @MinLength(5, { message: 'Body must be at least 5 characters' })
  body?: string;

  @IsEnum(PlatformAnnouncementSeverity, {
    message: 'Severity must be one of: info, warning, critical',
  })
  @IsOptional()
  severity?: PlatformAnnouncementSeverity;

  @IsEnum(PlatformAnnouncementAudienceType, {
    message: 'Audience type must be one of: all, by_plan, by_country, specific_tenants',
  })
  @IsOptional()
  audienceType?: PlatformAnnouncementAudienceType;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetPlans?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetCountries?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetTenantIds?: string[];

  @IsBoolean()
  @IsOptional()
  rolesOnly?: boolean;

  @IsISO8601({}, { message: 'Start time must be a valid ISO 8601 date string' })
  @IsOptional()
  startTime?: string;

  @ValidateIf((o) => !!o.endTime)
  @IsISO8601({}, { message: 'End time must be a valid ISO 8601 date string' })
  @IsOptional()
  endTime?: string | null;

  @IsBoolean()
  @IsOptional()
  dismissible?: boolean;

  @IsBoolean()
  @IsOptional()
  sendEmail?: boolean;

  @IsBoolean()
  @IsOptional()
  sendPush?: boolean;

  @IsEnum(PlatformAnnouncementStatus)
  @IsOptional()
  status?: PlatformAnnouncementStatus;
}

export class AudiencePreviewDto implements AudiencePreviewQuery {
  @IsEnum(PlatformAnnouncementAudienceType, {
    message: 'Audience type must be one of: all, by_plan, by_country, specific_tenants',
  })
  audienceType!: PlatformAnnouncementAudienceType;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetPlans?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetCountries?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetTenantIds?: string[];

  @IsBoolean()
  @IsOptional()
  rolesOnly?: boolean;
}

export class TenantPreviewDto implements TenantPreviewQuery {
  @IsString()
  @IsOptional()
  announcementId?: string;

  @IsString()
  @IsOptional()
  tenantId?: string;

  @IsString()
  @IsOptional()
  planId?: string;

  @IsString()
  @IsOptional()
  country?: string;

  @IsString()
  @IsOptional()
  roleName?: string;

  @IsOptional()
  announcementData?: Partial<CreatePlatformAnnouncementInput>;
}

export class SendPlatformPushBroadcastDto implements SendPlatformPushBroadcastInput {
  @IsString()
  @IsNotEmpty({ message: 'Notification title is required' })
  @MinLength(3, { message: 'Title must be at least 3 characters' })
  @MaxLength(120, { message: 'Title must be at most 120 characters' })
  title!: string;

  @IsString()
  @IsNotEmpty({ message: 'Notification message body is required' })
  @MinLength(5, { message: 'Message body must be at least 5 characters' })
  @MaxLength(500, { message: 'Message body must be at most 500 characters' })
  body!: string;

  @IsOptional()
  @IsIn(['promotional', 'product_update', 'test_ping', 'operational'])
  category?: PlatformPushBroadcastCategory;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  actionUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  promoCode?: string;

  @IsEnum(PlatformAnnouncementAudienceType, {
    message: 'Audience type must be one of: all, by_plan, by_country, specific_tenants',
  })
  audienceType!: PlatformAnnouncementAudienceType;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetPlans?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetCountries?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  targetTenantIds?: string[];

  @IsBoolean()
  @IsOptional()
  rolesOnly?: boolean;

  @IsBoolean()
  @IsOptional()
  sendInApp?: boolean;

  @IsBoolean()
  @IsOptional()
  sendMobilePush?: boolean;

  @IsBoolean()
  @IsOptional()
  alsoPublishBanner?: boolean;

  @IsEnum(PlatformAnnouncementSeverity)
  @IsOptional()
  bannerSeverity?: PlatformAnnouncementSeverity;
}
