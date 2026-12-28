import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  EmploymentStatus,
  PlatformSettingCategory,
  Prisma,
  TenantSettingCategory,
} from '@prisma/client';
import { randomInt } from 'crypto';
import type {
  EmployeePortalAccessState,
  EmployeePortalAccessView,
  EmployeePortalCredentialsResult,
  EmployeePortalManageBlockedReason,
  EmployeePortalRoleOption,
} from '@hrm/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser, PermissionClaim } from '../auth/auth.types';
import { hashPassword } from '../auth/password-policy.utils';
import { FieldEncryptionService } from '../crypto/field-encryption.service';
import { PrismaService } from '../database/prisma.service';
import { escapeHtml, MailService } from '../settings/mail.service';
import {
  type DecryptedSmtpSettings,
  resolvePlatformEmailToDecryptedSmtp,
} from '../settings/smtp-settings.utils';
import { getTenantIdFromSession } from '../tenant/tenant.context';
import type {
  CreatePortalAccessDto,
  UpdatePortalAccessDto,
} from './dto/portal-access.dto';

const PLATFORM_ROLE_NAME = 'Super Admin';
const SELF_SERVICE_ROLE_NAME = 'Employee';
const AUDIT_MODULE = 'portal_access';

const TEMP_PASSWORD_SETS = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnpqrstuvwxyz',
  '23456789',
  '!@#$%*?-',
] as const;
const TEMP_PASSWORD_LENGTH = 12;

const userInclude = {
  role: { include: { permissions: true } },
} satisfies Prisma.UserInclude;

type UserWithRole = Prisma.UserGetPayload<{ include: typeof userInclude }>;
type RoleWithPermissions = Prisma.RoleGetPayload<{ include: { permissions: true } }>;

/** 12 characters drawn from every policy class, without look-alike glyphs (0/O, 1/l/I). */
export function generateTemporaryPassword(): string {
  const all = TEMP_PASSWORD_SETS.join('');
  const chars = TEMP_PASSWORD_SETS.map((set) => set[randomInt(set.length)]);
  while (chars.length < TEMP_PASSWORD_LENGTH) {
    chars.push(all[randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

@Injectable()
export class PortalAccessService {
  private readonly logger = new Logger(PortalAccessService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly fieldEncryption?: FieldEncryptionService,
  ) {}

  async listAssignableRoles(actor: AuthenticatedUser): Promise<EmployeePortalRoleOption[]> {
    const roles = await this.prisma.scoped.role.findMany({
      include: { permissions: true },
      orderBy: { name: 'asc' },
    });
    return roles
      .filter((role) => this.canAssignRole(actor, role))
      .map((role) => ({ id: role.id, name: role.name }));
  }

  async getAccess(
    actor: AuthenticatedUser,
    employeeId: string,
  ): Promise<EmployeePortalAccessState> {
    const employee = await this.findEmployee(employeeId);
    const user = await this.findUser(employeeId);
    return {
      access: user ? this.toView(user) : null,
      suggestedEmail: this.workEmail(employee.personalInfo),
      canGrant: employee.employmentStatus !== EmploymentStatus.terminated,
      manageBlockedReason: this.manageBlockedReason(actor, employeeId, user),
    };
  }

  async createAccess(
    actor: AuthenticatedUser,
    employeeId: string,
    dto: CreatePortalAccessDto,
  ): Promise<EmployeePortalCredentialsResult> {
    const tenantId = this.requireTenantId();
    const employee = await this.findEmployee(employeeId);
    this.assertNotSelf(actor, employeeId);
    this.assertCanGrant(employee.employmentStatus);

    if (await this.findUser(employeeId)) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'This employee already has a login',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const role = await this.findAssignableRole(actor, dto.roleId);
    await this.assertEmailAvailable(tenantId, email);

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);

    const user = await this.prisma.unscoped.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          tenantId,
          employeeId,
          roleId: role.id,
          email,
          passwordHash,
          mustChangePassword: true,
        },
        include: userInclude,
      });
      await this.audit.log(
        {
          tenantId,
          userId: actor.id,
          action: 'create',
          module: AUDIT_MODULE,
          recordId: created.id,
          newValue: { employeeId, email, roleId: role.id, roleName: role.name },
        },
        tx,
      );
      return created;
    });

    const employeeName = `${employee.firstName} ${employee.lastName}`.trim() || 'Team Member';
    void this.sendPortalCredentialsEmail(tenantId, employeeName, user.email, temporaryPassword, 'created');

    return { access: this.toView(user), temporaryPassword };
  }

  async resetPassword(
    actor: AuthenticatedUser,
    employeeId: string,
  ): Promise<EmployeePortalCredentialsResult> {
    const tenantId = this.requireTenantId();
    const employee = await this.findEmployee(employeeId);
    const existing = await this.requireManageableUser(actor, employeeId);
    this.assertCanGrant(employee.employmentStatus);

    if (!existing.isActive) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Enable this login before resetting its password',
      });
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);

    const user = await this.prisma.unscoped.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: existing.id },
        data: {
          passwordHash,
          mustChangePassword: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        include: userInclude,
      });
      await this.revokeSessions(tx, existing.id);
      await this.audit.log(
        {
          tenantId,
          userId: actor.id,
          action: 'update',
          module: AUDIT_MODULE,
          recordId: existing.id,
          newValue: { employeeId, passwordReset: true },
        },
        tx,
      );
      return updated;
    });

    const employeeName = `${employee.firstName} ${employee.lastName}`.trim() || 'Team Member';
    void this.sendPortalCredentialsEmail(tenantId, employeeName, user.email, temporaryPassword, 'reset');

    return { access: this.toView(user), temporaryPassword };
  }

  private async resolveSmtpForTenantOrPlatform(
    tenantId: string,
  ): Promise<DecryptedSmtpSettings | null> {
    if (!this.fieldEncryption) return null;

    const tenantSmtpRows = await this.prisma.unscoped.tenantSetting.findMany({
      where: {
        tenantId,
        category: TenantSettingCategory.smtp,
      },
      orderBy: { updatedAt: 'desc' },
      take: 1,
    });
    const rawTenant = tenantSmtpRows[0]?.value;
    if (rawTenant && typeof rawTenant === 'object') {
      const r = rawTenant as Record<string, unknown>;
      const host = String(r.host ?? '').trim();
      const fromAddress = String(r.fromAddress ?? '').trim();
      const passwordEnc = r.passwordEnc ? String(r.passwordEnc) : null;
      if (host && fromAddress && passwordEnc) {
        return {
          host,
          port: Number(r.port ?? 587) || 587,
          username: String(r.username ?? '').trim(),
          password: this.fieldEncryption.decrypt(passwordEnc),
          fromAddress,
          fromName: String(r.fromName ?? '').trim() || 'MONO-HR',
          useTls: Boolean(r.useTls ?? true),
        };
      }
    }

    const platformRow = await this.prisma.unscoped.platformSetting?.findUnique({
      where: {
        category_key: {
          category: PlatformSettingCategory.email,
          key: 'default',
        },
      },
      select: { value: true },
    });
    if (!platformRow) return null;

    return resolvePlatformEmailToDecryptedSmtp(
      platformRow.value,
      (enc) => this.fieldEncryption!.decrypt(enc),
    );
  }

  private async buildPortalLoginUrl(tenantId: string): Promise<{ tenantName: string; loginUrl: string }> {
    const [tenant, customDomain] = await Promise.all([
      this.prisma.unscoped.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true, subdomain: true },
      }),
      (this.prisma.unscoped as any).tenantCustomDomain?.findFirst({
        where: { tenantId, status: 'active' },
        select: { domain: true },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);
    const tenantName = tenant?.name || 'Company Portal';
    if (customDomain?.domain) {
      return { tenantName, loginUrl: `https://${customDomain.domain}/login` };
    }
    const base = (
      process.env.APP_PORTAL_URL ||
      process.env.NEXT_PUBLIC_PORTAL_URL ||
      'http://localhost:5174'
    ).replace(/\/$/, '');
    const subdomain = tenant?.subdomain?.trim().toLowerCase();
    if (!subdomain) {
      return { tenantName, loginUrl: `${base}/login` };
    }
    try {
      const parsed = new URL(base);
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
        return { tenantName, loginUrl: `${base}/login?tenant=${encodeURIComponent(subdomain)}` };
      }
      const rootHost = host.replace(/^(app|portal)\./, '');
      const portPart = parsed.port ? `:${parsed.port}` : '';
      return { tenantName, loginUrl: `${parsed.protocol}//${subdomain}.${rootHost}${portPart}/login` };
    } catch {
      return { tenantName, loginUrl: `${base}/login?tenant=${encodeURIComponent(subdomain)}` };
    }
  }

  private async sendPortalCredentialsEmail(
    tenantId: string,
    employeeName: string,
    email: string,
    temporaryPassword: string,
    mode: 'created' | 'reset',
  ): Promise<void> {
    if (!this.mailService) return;
    try {
      const [smtp, portalInfo] = await Promise.all([
        this.resolveSmtpForTenantOrPlatform(tenantId),
        this.buildPortalLoginUrl(tenantId),
      ]);
      if (!smtp) {
        this.logger.warn(`Skipping portal credentials email for ${email}: no SMTP configured.`);
        return;
      }
      const safeTenant = portalInfo.tenantName.replace(/[\r\n]/g, ' ').trim();
      const isCreated = mode === 'created';
      const subject = isCreated
        ? `Welcome to ${safeTenant} — Your Portal Sign-In Credentials`
        : `${safeTenant} — Your Portal Password Was Reset`;
      const heading = isCreated
        ? `Welcome to ${escapeHtml(safeTenant)}`
        : `Your ${escapeHtml(safeTenant)} password was reset`;
      const intro = isCreated
        ? `Your administrator has created your portal sign-in account on <strong>${escapeHtml(safeTenant)}</strong>. Use the credentials below to sign in:`
        : `Your portal sign-in password has been reset by your administrator. Use the credentials below to sign in:`;
      const plainIntro = isCreated
        ? `Your administrator has created your ${safeTenant} portal login.`
        : `Your administrator has reset your ${safeTenant} portal password.`;

      await this.mailService.sendMail({
        settings: smtp,
        to: email,
        subject,
        text: [
          `Hello ${employeeName},`,
          ``,
          plainIntro,
          ``,
          `Portal URL: ${portalInfo.loginUrl}`,
          `Login Email: ${email}`,
          `Temporary Password: ${temporaryPassword}`,
          ``,
          `You will be required to change this temporary password the first time you sign in.`,
        ].join('\n'),
        html: [
          `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">`,
          `<h2 style="margin: 0 0 12px; font-size: 20px;">${heading}</h2>`,
          `<p style="color: #475569; line-height: 1.5;">Hello ${escapeHtml(employeeName)},</p>`,
          `<p style="color: #475569; line-height: 1.5;">${intro}</p>`,
          `<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin: 16px 0; font-size: 14px;">`,
          `<div style="margin-bottom: 6px;"><strong>Email:</strong> ${escapeHtml(email)}</div>`,
          `<div><strong>Temporary Password:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-size: 14px;">${escapeHtml(temporaryPassword)}</code></div>`,
          `</div>`,
          `<p style="margin: 20px 0;"><a href="${escapeHtml(portalInfo.loginUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 10px; font-weight: 600;">Sign In to Portal</a></p>`,
          `<p style="color: #64748b; font-size: 12px;">You will be required to set a new password when you sign in.</p>`,
          `</div>`,
        ].join('\n'),
      });
    } catch (err) {
      this.logger.warn(
        `Failed to send portal credentials email (${mode}) to ${email}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async updateAccess(
    actor: AuthenticatedUser,
    employeeId: string,
    dto: UpdatePortalAccessDto,
  ): Promise<EmployeePortalAccessView> {
    const tenantId = this.requireTenantId();
    const employee = await this.findEmployee(employeeId);
    const existing = await this.requireManageableUser(actor, employeeId);

    const data: Prisma.UserUncheckedUpdateInput = {};
    const oldValue: Record<string, unknown> = {};
    const newValue: Record<string, unknown> = {};

    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== existing.email) {
        await this.assertEmailAvailable(tenantId, email, existing.id);
        data.email = email;
        oldValue.email = existing.email;
        newValue.email = email;
      }
    }

    if (dto.roleId !== undefined && dto.roleId !== existing.roleId) {
      const role = await this.findAssignableRole(actor, dto.roleId);
      data.roleId = role.id;
      oldValue.roleName = existing.role.name;
      newValue.roleName = role.name;
    }

    if (dto.isActive !== undefined && dto.isActive !== existing.isActive) {
      if (dto.isActive) {
        this.assertCanGrant(employee.employmentStatus);
        data.failedLoginAttempts = 0;
        data.lockedUntil = null;
      }
      data.isActive = dto.isActive;
      oldValue.isActive = existing.isActive;
      newValue.isActive = dto.isActive;
    }

    if (Object.keys(newValue).length === 0) {
      return this.toView(existing);
    }

    const revoke = data.isActive === false || data.roleId !== undefined;

    const user = await this.prisma.unscoped.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: existing.id },
        data,
        include: userInclude,
      });
      if (revoke) {
        await this.revokeSessions(tx, existing.id);
      }
      await this.audit.log(
        {
          tenantId,
          userId: actor.id,
          action: newValue.isActive === false ? 'suspend' : 'update',
          module: AUDIT_MODULE,
          recordId: existing.id,
          oldValue: { employeeId, ...oldValue },
          newValue: { employeeId, ...newValue },
        },
        tx,
      );
      return updated;
    });

    return this.toView(user);
  }

  private requireTenantId(): string {
    const tenantId = getTenantIdFromSession();
    if (!tenantId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Tenant context is required',
      });
    }
    return tenantId;
  }

  private async findEmployee(employeeId: string) {
    const employee = await this.prisma.scoped.employee.findFirst({
      where: { id: employeeId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, employmentStatus: true, personalInfo: true },
    });
    if (!employee) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Employee not found',
      });
    }
    return employee;
  }

  private async findUser(employeeId: string): Promise<UserWithRole | null> {
    return this.prisma.unscoped.user.findFirst({
      where: { employeeId, tenantId: this.requireTenantId() },
      include: userInclude,
    });
  }

  private async requireManageableUser(
    actor: AuthenticatedUser,
    employeeId: string,
  ): Promise<UserWithRole> {
    const user = await this.findUser(employeeId);
    if (!user) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'This employee does not have a login yet',
      });
    }
    this.assertNotSelf(actor, employeeId);
    if (!this.canAssignRole(actor, user.role)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'This login has permissions beyond your own and can only be managed by a higher role',
      });
    }
    return user;
  }

  private async findAssignableRole(
    actor: AuthenticatedUser,
    roleId: string,
  ): Promise<RoleWithPermissions> {
    const role = await this.prisma.scoped.role.findFirst({
      where: { id: roleId },
      include: { permissions: true },
    });
    if (!role) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Role not found' });
    }
    if (!this.canAssignRole(actor, role)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: `You cannot assign the ${role.name} role because it has permissions you do not have`,
      });
    }
    return role;
  }

  /**
   * Blocks privilege escalation: an admin can only hand out permissions they hold themselves.
   * The Employee role is exempt — its grants (e.g. leave:create) apply to the holder's own records.
   */
  private canAssignRole(
    actor: AuthenticatedUser,
    role: { name: string; permissions: { module: string; action: string }[] },
  ): boolean {
    if (role.name === PLATFORM_ROLE_NAME) return false;
    if (role.name === SELF_SERVICE_ROLE_NAME) return true;
    const held = new Set(actor.permissions.map((p: PermissionClaim) => `${p.module}:${p.action}`));
    return role.permissions.every((p) => held.has(`${p.module}:${p.action}`));
  }

  private manageBlockedReason(
    actor: AuthenticatedUser,
    employeeId: string,
    user: UserWithRole | null,
  ): EmployeePortalManageBlockedReason | null {
    if (actor.employeeId === employeeId) return 'self';
    if (user && !this.canAssignRole(actor, user.role)) return 'role_privilege';
    return null;
  }

  private assertNotSelf(actor: AuthenticatedUser, employeeId: string): void {
    if (actor.employeeId === employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You cannot manage your own login here — use Change password instead',
      });
    }
  }

  private assertCanGrant(status: EmploymentStatus): void {
    if (status === EmploymentStatus.terminated) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Terminated employees cannot be given portal access',
      });
    }
  }

  private async assertEmailAvailable(
    tenantId: string,
    email: string,
    exceptUserId?: string,
  ): Promise<void> {
    const clash = await this.prisma.unscoped.user.findFirst({
      where: {
        tenantId,
        email: { equals: email, mode: 'insensitive' },
        ...(exceptUserId ? { NOT: { id: exceptUserId } } : {}),
      },
      select: { id: true },
    });
    if (clash) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Another login in this organization already uses this email',
      });
    }
  }

  private async revokeSessions(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private workEmail(personalInfo: Prisma.JsonValue): string | null {
    if (!personalInfo || typeof personalInfo !== 'object' || Array.isArray(personalInfo)) {
      return null;
    }
    const contact = (personalInfo as Record<string, unknown>).contact;
    if (!contact || typeof contact !== 'object') return null;
    const email = (contact as Record<string, unknown>).email;
    return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
  }

  private toView(user: UserWithRole): EmployeePortalAccessView {
    return {
      employeeId: user.employeeId!,
      userId: user.id,
      email: user.email,
      roleId: user.roleId,
      roleName: user.role.name,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      isLocked: !!user.lockedUntil && user.lockedUntil > new Date(),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
