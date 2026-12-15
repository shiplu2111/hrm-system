import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin@cmsnbd.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'password', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiPropertyOptional({
    example: 'demo',
    description:
      'Tenant subdomain (AUTH_FLOW.md §5). Omit for platform Super Admin login.',
  })
  @IsOptional()
  @IsString()
  tenantSubdomain?: string;

  @ApiPropertyOptional({
    description:
      'Explicit tenant UUID — only when user belongs to multiple tenants. Omit when using tenantSubdomain.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @ApiPropertyOptional({
    example: 'hr.acmepayroll.com',
    description:
      'Custom domain (AUTH_FLOW.md §5 & MODULES.md §01). Resolves tenant by active custom domain.',
  })
  @IsOptional()
  @IsString()
  customDomain?: string;
}

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description:
      'Refresh token from login response. Optional when sent via httpOnly cookie.',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(8)
  currentPassword!: string;

  @ApiProperty({ description: 'Must meet complexity policy (SECURITY.md §3)' })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class PermissionClaimDto {
  @ApiProperty({ example: 'employee' })
  module!: string;

  @ApiProperty({ example: 'view' })
  action!: string;
}

export class AuthUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'admin@cmsnbd.com' })
  email!: string;

  @ApiProperty({ nullable: true })
  tenantId!: string | null;

  @ApiProperty()
  roleId!: string;

  @ApiProperty({ example: 'Employee' })
  roleName!: string;

  @ApiProperty({ nullable: true })
  employeeId!: string | null;

  @ApiProperty({ type: [PermissionClaimDto] })
  permissions!: PermissionClaimDto[];
}

export class LoginResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty({ example: 900, description: 'Access token lifetime in seconds' })
  expiresIn!: number;

  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;
}

export class RefreshResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty({ example: 900 })
  expiresIn!: number;
}

export class ApiDataLoginResponseDto {
  @ApiProperty({ type: LoginResponseDto })
  data!: LoginResponseDto;
}

export class ApiDataRefreshResponseDto {
  @ApiProperty({ type: RefreshResponseDto })
  data!: RefreshResponseDto;
}

export class SwitchTenantDto {
  @ApiProperty({ format: 'uuid', description: 'Target tenant to scope the new JWT to' })
  @IsUUID()
  tenantId!: string;

  @ApiPropertyOptional({
    description:
      'Current refresh token (required for rotation). Optional when sent via httpOnly cookie.',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class TenantMembershipDto {
  @ApiProperty()
  tenantId!: string;

  @ApiProperty()
  tenantName!: string;

  @ApiProperty()
  subdomain!: string;

  @ApiProperty({ nullable: true })
  logoUrl!: string | null;

  @ApiProperty()
  roleName!: string;

  @ApiProperty()
  isCurrent!: boolean;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'admin@cmsnbd.com' })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ example: 'demo' })
  @IsOptional()
  @IsString()
  tenantSubdomain?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @ApiPropertyOptional({ example: 'hr.acmepayroll.com' })
  @IsOptional()
  @IsString()
  customDomain?: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Must meet complexity policy (SECURITY.md §3)' })
  @IsString()
  @MinLength(8)
  newPassword!: string;

  @ApiPropertyOptional({ description: 'Single-use password reset token from email link' })
  @IsOptional()
  @IsString()
  token?: string;

  @ApiPropertyOptional({ example: 'admin@cmsnbd.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '482910', description: '6-digit verification code from email' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({ example: 'demo' })
  @IsOptional()
  @IsString()
  tenantSubdomain?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @ApiPropertyOptional({ example: 'hr.acmepayroll.com' })
  @IsOptional()
  @IsString()
  customDomain?: string;
}
