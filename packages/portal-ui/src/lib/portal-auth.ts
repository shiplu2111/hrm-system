import type {
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  ResetPasswordRequest,
  ResetPasswordResponse,
  TenantMembershipView,
} from '@hrm/shared-types';

export type PortalKind = 'admin' | 'employee' | 'platform';

const TOKEN_KEYS: Record<PortalKind, string> = {
  admin: 'hrm_admin_access_token',
  employee: 'hrm_employee_access_token',
  platform: 'hrm_platform_access_token',
};

const REFRESH_TOKEN_KEYS: Record<PortalKind, string> = {
  admin: 'hrm_admin_refresh_token',
  employee: 'hrm_employee_refresh_token',
  platform: 'hrm_platform_refresh_token',
};

const SESSION_KEYS: Record<PortalKind, string> = {
  admin: 'hrm_admin_session',
  employee: 'hrm_employee_session',
  platform: 'hrm_platform_session',
};

const API_BASE = import.meta.env?.VITE_API_BASE_URL ?? '/api/v1';

export interface PermissionClaim {
  module: string;
  action: string;
}

export interface PortalSessionUser {
  id: string;
  email: string;
  tenantId: string | null;
  roleId: string;
  roleName: string;
  employeeId: string | null;
  permissions: PermissionClaim[];
  dataScope?: 'all' | 'team' | 'own';
  mustChangePassword?: boolean;
}

interface JwtPayload {
  sub: string;
  tenant_id: string | null;
  role_id: string;
  role_name?: string;
  employee_id: string | null;
  permissions?: PermissionClaim[];
  data_scope?: 'all' | 'team' | 'own';
  must_change_password?: boolean;
  exp?: number;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ApiEnvelope<T> {
  data: T;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

export function getPortalTokenKey(portal: PortalKind): string {
  return TOKEN_KEYS[portal];
}

export function getPortalToken(portal: PortalKind): string | null {
  return localStorage.getItem(TOKEN_KEYS[portal]);
}

export function setPortalToken(portal: PortalKind, token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEYS[portal], token);
  } else {
    localStorage.removeItem(TOKEN_KEYS[portal]);
  }
}

export function getPortalRefreshToken(portal: PortalKind): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEYS[portal]);
}

export function setPortalRefreshToken(
  portal: PortalKind,
  token: string | null,
): void {
  if (token) {
    localStorage.setItem(REFRESH_TOKEN_KEYS[portal], token);
  } else {
    localStorage.removeItem(REFRESH_TOKEN_KEYS[portal]);
  }
}

export function clearPortalToken(portal: PortalKind): void {
  localStorage.removeItem(TOKEN_KEYS[portal]);
  localStorage.removeItem(REFRESH_TOKEN_KEYS[portal]);
  localStorage.removeItem(SESSION_KEYS[portal]);
}

export const SESSION_EXPIRED_EVENT = 'hrm:session-expired';

/** Clears stored credentials and tells the mounted AuthProvider to show the login page. */
export function notifySessionExpired(portal: PortalKind): void {
  clearPortalToken(portal);
  window.dispatchEvent(
    new CustomEvent<{ portal: PortalKind }>(SESSION_EXPIRED_EVENT, {
      detail: { portal },
    }),
  );
}

export function getPortalSession(portal: PortalKind): PortalSessionUser | null {
  const raw = localStorage.getItem(SESSION_KEYS[portal]);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PortalSessionUser;
  } catch {
    return null;
  }
}

function setPortalSession(portal: PortalKind, user: PortalSessionUser | null): void {
  if (user) {
    localStorage.setItem(SESSION_KEYS[portal], JSON.stringify(user));
  } else {
    localStorage.removeItem(SESSION_KEYS[portal]);
  }
}

function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const segment = token.split('.')[1];
    if (!segment) return null;
    const json = atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json) as JwtPayload;
  } catch {
    return null;
  }
}

function isTokenExpired(token: string): boolean {
  const payload = decodeJwtPayload(token);
  if (!payload?.exp) return false;
  return payload.exp * 1000 <= Date.now();
}

/** Validates stored token + session belong to this portal and are not expired. */
export function validatePortalSession(portal: PortalKind): PortalSessionUser | null {
  const token = getPortalToken(portal);
  if (!token || isTokenExpired(token)) {
    clearPortalToken(portal);
    return null;
  }

  const session = getPortalSession(portal);
  if (session) {
    try {
      assertPortalAccess(portal, session);
      return session;
    } catch {
      clearPortalToken(portal);
      return null;
    }
  }

  const payload = decodeJwtPayload(token);
  if (!payload?.sub || !payload.role_id) {
    clearPortalToken(portal);
    return null;
  }

  const user: PortalSessionUser = {
    id: payload.sub,
    email: '',
    tenantId: payload.tenant_id ?? null,
    roleId: payload.role_id,
    roleName: payload.role_name ?? '',
    employeeId: payload.employee_id ?? null,
    permissions: payload.permissions ?? [],
    dataScope: payload.data_scope,
    mustChangePassword: payload.must_change_password === true,
  };

  try {
    assertPortalAccess(portal, user);
    setPortalSession(portal, user);
    return user;
  } catch {
    clearPortalToken(portal);
    return null;
  }
}

function hasPermission(
  user: Pick<PortalSessionUser, 'permissions'>,
  module: string,
  action: string,
): boolean {
  return (user.permissions ?? []).some(
    (p) => p.module === module && p.action === action,
  );
}

/**
 * Every tenant user signs in to the company panel; what they see there follows their role's
 * permissions and data scope (ROLES_PERMISSIONS.md §5).
 */
export function isAdminPortalUser(
  user: Pick<PortalSessionUser, 'tenantId'>,
): boolean {
  return !!user.tenantId;
}

/**
 * Roles limited to their own record (`own` scope) only get the self-service pages. Tokens issued
 * before the scope existed fall back to the self-service role name.
 */
export function isSelfServiceOnlyUser(
  user: Pick<PortalSessionUser, 'dataScope' | 'roleName'>,
): boolean {
  if (user.dataScope) return user.dataScope === 'own';
  return user.roleName === 'Employee';
}

/** Self-service employee (ESS) login */
export function isEmployeePortalUser(
  user: Pick<PortalSessionUser, 'roleName' | 'permissions' | 'employeeId'>,
): boolean {
  if (user.roleName === 'Employee') return true;
  if (user.roleName) return false;
  return (
    !!user.employeeId &&
    !hasPermission(user, 'settings', 'view') &&
    !hasPermission(user, 'employee', 'create') &&
    !hasPermission(user, 'leave', 'approve')
  );
}

export function assertPortalAccess(
  portal: PortalKind,
  user: Pick<PortalSessionUser, 'tenantId' | 'roleName' | 'permissions' | 'employeeId'>,
): void {
  if (portal === 'platform') {
    if (user.tenantId) {
      throw new ApiError(
        'This account belongs to a company tenant. Use the company portal.',
        403,
        'WRONG_PORTAL',
      );
    }
    return;
  }

  if (!user.tenantId) {
    throw new ApiError(
      'Platform operator accounts cannot sign in here. Use the Super Admin portal.',
      403,
      'WRONG_PORTAL',
    );
  }

  if (portal === 'employee' && !isEmployeePortalUser(user)) {
    throw new ApiError(
      'This account is not an employee self-service login. Use the company portal.',
      403,
      'WRONG_PORTAL',
    );
  }
}

let loginInFlight: Promise<{ token: string; user: PortalSessionUser }> | null = null;

export async function portalLogin(
  portal: PortalKind,
  email: string,
  password: string,
  tenantSubdomain?: string,
): Promise<string> {
  const body: Record<string, string> = { email, password };
  if (tenantSubdomain) {
    body.tenantSubdomain = tenantSubdomain;
  }

  const response = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as
    | ApiEnvelope<{
        accessToken: string;
        refreshToken: string;
        user: PortalSessionUser;
      }>
    | ApiErrorBody;

  if (!response.ok) {
    const errorBody = payload as ApiErrorBody;
    throw new ApiError(
      errorBody.error?.message ?? 'Login failed',
      response.status,
      errorBody.error?.code,
    );
  }

  const data = (
    payload as ApiEnvelope<{
      accessToken: string;
      refreshToken: string;
      user: PortalSessionUser;
    }>
  ).data;

  assertPortalAccess(portal, data.user);

  applyPortalAuthBundle(portal, data);
  return data.accessToken;
}

export function applyPortalAuthBundle(
  portal: PortalKind,
  data: {
    accessToken: string;
    refreshToken: string;
    user: PortalSessionUser;
  },
): void {
  setPortalToken(portal, data.accessToken);
  setPortalRefreshToken(portal, data.refreshToken);
  setPortalSession(portal, data.user);
}

export async function portalApiRequest<T>(
  portal: PortalKind,
  path: string,
  options: RequestInit = {},
  retried = false,
): Promise<T> {
  const token = getPortalToken(portal);
  const headers = new Headers(options.headers);

  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: options.credentials ?? 'include',
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json().catch(() => ({}))) as
    | ApiEnvelope<T>
    | ApiErrorBody;

  if (!response.ok) {
    const errorBody = payload as ApiErrorBody;

    if (response.status === 401 && !retried && !path.startsWith('/auth/')) {
      notifySessionExpired(portal);
      throw new ApiError(
        errorBody.error?.message ?? 'Session expired',
        401,
        errorBody.error?.code ?? 'SESSION_EXPIRED',
      );
    }

    throw new ApiError(
      errorBody.error?.message ?? `Request failed (${response.status})`,
      response.status,
      errorBody.error?.code,
    );
  }

  return (payload as ApiEnvelope<T>).data;
}

/** Replaces the password and swaps in the fresh token bundle the API issues (all other sessions are revoked). */
export async function portalChangePassword(
  portal: PortalKind,
  currentPassword: string,
  newPassword: string,
): Promise<PortalSessionUser> {
  const data = await portalApiRequest<{
    accessToken: string;
    refreshToken: string;
    user: PortalSessionUser;
  }>(portal, '/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  applyPortalAuthBundle(portal, data);
  return data.user;
}

export async function getPortalSsoStatus(
  tenantSubdomain?: string,
): Promise<{ enabled: boolean; protocol?: 'oidc' | 'saml'; providerName?: string }> {
  const qs = tenantSubdomain
    ? `?tenantSubdomain=${encodeURIComponent(tenantSubdomain)}`
    : '';
  const response = await fetch(`${API_BASE}/auth/sso/status${qs}`, {
    credentials: 'include',
  });
  if (!response.ok) return { enabled: false };
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<{
    enabled: boolean;
    protocol?: 'oidc' | 'saml';
    providerName?: string;
  }>;
  return payload.data ?? { enabled: false };
}

export async function beginPortalSso(input: {
  tenantSubdomain?: string;
  redirectUri?: string;
}): Promise<{ authorizeUrl: string; protocol: 'oidc' | 'saml' }> {
  const params = new URLSearchParams();
  if (input.tenantSubdomain) params.set('tenantSubdomain', input.tenantSubdomain);
  if (input.redirectUri) params.set('redirectUri', input.redirectUri);
  const response = await fetch(`${API_BASE}/auth/sso/authorize?${params.toString()}`, {
    credentials: 'include',
  });
  const payload = (await response.json().catch(() => ({}))) as
    | ApiEnvelope<{ authorizeUrl: string; protocol: 'oidc' | 'saml' }>
    | ApiErrorBody;
  if (!response.ok) {
    const errBody = payload as ApiErrorBody;
    throw new ApiError(
      errBody.error?.message ?? 'Failed to start SSO sign-in',
      response.status,
      errBody.error?.code,
    );
  }
  return (payload as ApiEnvelope<{ authorizeUrl: string; protocol: 'oidc' | 'saml' }>).data;
}

export async function forgotPortalPassword(
  input: ForgotPasswordRequest,
): Promise<ForgotPasswordResponse> {
  const response = await fetch(`${API_BASE}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });

  const payload = (await response.json().catch(() => ({}))) as
    | ApiEnvelope<ForgotPasswordResponse>
    | ApiErrorBody;

  if (!response.ok) {
    const errorBody = payload as ApiErrorBody;
    throw new ApiError(
      errorBody.error?.message ?? 'Failed to request password reset',
      response.status,
      errorBody.error?.code,
    );
  }

  return (payload as ApiEnvelope<ForgotPasswordResponse>).data;
}

export async function resetPortalPassword(
  input: ResetPasswordRequest,
): Promise<ResetPasswordResponse> {
  const response = await fetch(`${API_BASE}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });

  const payload = (await response.json().catch(() => ({}))) as
    | ApiEnvelope<ResetPasswordResponse>
    | ApiErrorBody;

  if (!response.ok) {
    const errorBody = payload as ApiErrorBody;
    throw new ApiError(
      errorBody.error?.message ?? 'Failed to reset password',
      response.status,
      errorBody.error?.code,
    );
  }

  return (payload as ApiEnvelope<ResetPasswordResponse>).data;
}

export async function listPortalTenants(
  portal: PortalKind,
): Promise<TenantMembershipView[]> {
  return portalApiRequest(portal, '/auth/tenants');
}

export async function switchPortalTenant(
  portal: PortalKind,
  tenantId: string,
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: PortalSessionUser;
}> {
  const refreshToken = getPortalRefreshToken(portal);
  return portalApiRequest(portal, '/auth/switch-tenant', {
    method: 'POST',
    body: JSON.stringify({
      tenantId,
      ...(refreshToken ? { refreshToken } : {}),
    }),
  });
}

function filenameFromContentDisposition(header: string | null): string | undefined {
  if (!header) return undefined;
  const match = header.match(/filename="([^"]+)"/);
  return match?.[1];
}

/** Download a binary API response with the portal JWT (local storage URLs are not browser-safe). */
export async function portalDownload(
  portal: PortalKind,
  path: string,
  fallbackFilename = 'download',
): Promise<void> {
  const token = getPortalToken(portal);
  const response = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as ApiErrorBody;
    throw new ApiError(
      payload.error?.message ?? `Download failed (${response.status})`,
      response.status,
      payload.error?.code,
    );
  }

  const blob = await response.blob();
  const filename =
    filenameFromContentDisposition(response.headers.get('Content-Disposition')) ??
    fallbackFilename;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function ensurePortalLogin(
  portal: PortalKind,
  email: string,
  password: string,
  tenantSubdomain?: string,
): Promise<void> {
  if (loginInFlight) {
    await loginInFlight;
    return;
  }

  loginInFlight = portalLogin(portal, email, password, tenantSubdomain).then(
    (token) => ({
      token,
      user: getPortalSession(portal)!,
    }),
  );

  try {
    await loginInFlight;
  } finally {
    loginInFlight = null;
  }
}
