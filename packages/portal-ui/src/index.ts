export { ThemeProvider, useTheme } from './context/ThemeContext';
export {
  isProductionMode,
  extractTenantSubdomainFromHost,
} from './lib/portal-env';
export { AuthProvider, useAuth } from './context/AuthContext';
export { PortalLoginPage } from './auth/PortalLoginPage';
export {
  ForcedPasswordChangePage,
  evaluatePasswordRules,
  type ForcedPasswordChangeCopy,
  type PasswordRuleKey,
} from './auth/ForcedPasswordChangePage';
export {
  ApiError,
  assertPortalAccess,
  applyPortalAuthBundle,
  clearPortalToken,
  ensurePortalLogin,
  forgotPortalPassword,
  getPortalSession,
  getPortalToken,
  isAdminPortalUser,
  isEmployeePortalUser,
  isSelfServiceOnlyUser,
  listPortalTenants,
  notifySessionExpired,
  portalApiRequest,
  portalChangePassword,
  portalDownload,
  portalLogin,
  resetPortalPassword,
  SESSION_EXPIRED_EVENT,
  setPortalToken,
  switchPortalTenant,
  validatePortalSession,
  type PermissionClaim,
  type PortalKind,
  type PortalSessionUser,
} from './lib/portal-auth';
export {
  hasPermission,
  hasAnyPermission,
  hasAllPermissions,
  canViewModule,
  type PermissionRequirement,
} from './lib/permissions';
export { usePermission, usePermissions } from './hooks/usePermission';
export { PermissionGate, AnyPermissionGate } from './components/rbac/PermissionGate';

export { Button } from './components/ui/Button';
export { Badge } from './components/ui/Badge';
export { StatusPill, type StatusPillTone } from './components/ui/StatusPill';
export { Card, CardHeader, CardTitle, CardBody } from './components/ui/Card';
export { Modal } from './components/ui/Modal';
export { Input, Label, PasswordInput, Select, Textarea } from './components/ui/Form';
export {
  Dropdown,
  DropdownItem,
  DropdownDivider,
  DropdownHeader,
  DropdownSection,
} from './components/ui/Dropdown';
export { Progress, ProgressBar } from './components/ui/Progress';
export { Toggle, Avatar } from './components/ui/Toggle';
