import { useEffect, useMemo, useState, type ComponentType } from 'react';
import {
  Building2,
  ChevronDown,
  CreditCard,
  FileText,
  Globe2,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Settings,
  ShieldAlert,
  Target,
  X,
} from 'lucide-react';
import type { PlatformUserView } from '@hrm/shared-types';
import {
  PLATFORM_NAV_GROUPS,
  type PlatformViewKey,
} from '@/config/navigation';
import { usePermissions } from '@/hooks/usePermission';
import { filterPlatformNavGroups } from '@/lib/nav-permissions';
import {
  getPlatformViewPath,
  handlePlatformLinkClick,
} from '@/lib/platform-navigation';
import { Avatar } from '@/components/ui/Toggle';

const GROUP_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  tenants: Building2,
  sales: Target,
  cms: FileText,
  billing: CreditCard,
  compliance: Globe2,
  operations: ShieldAlert,
  settings: Settings,
};

interface PlatformSidebarProps {
  currentView: PlatformViewKey;
  onSelectView: (view: PlatformViewKey) => void;
  isOpen: boolean;
  onClose: () => void;
  currentUser: PlatformUserView | null;
  onLogout: () => void;
}

export function PlatformSidebar({
  currentView,
  onSelectView,
  isOpen,
  onClose,
  currentUser,
  onLogout,
}: PlatformSidebarProps) {
  const { can } = usePermissions();

  const filteredNavGroups = useMemo(
    () => filterPlatformNavGroups(PLATFORM_NAV_GROUPS, can),
    [can],
  );

  const activeGroupId = useMemo(
    () =>
      filteredNavGroups.find((g) => g.items.some((item) => item.key === currentView))
        ?.id ??
      filteredNavGroups[0]?.id ??
      null,
    [filteredNavGroups, currentView],
  );

  const [openGroupId, setOpenGroupId] = useState<string | null>(activeGroupId);

  useEffect(() => {
    if (activeGroupId) {
      setOpenGroupId(activeGroupId);
    }
  }, [activeGroupId]);

  const displayName = currentUser
    ? `${currentUser.firstName} ${currentUser.lastName}`.trim() || currentUser.email
    : 'Platform Staff';
  const roleName = currentUser?.roleName || 'Platform Operator';

  const badgeClasses = (tone?: string) => {
    switch (tone) {
      case 'emerald':
        return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30';
      case 'amber':
        return 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
      case 'blue':
        return 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30';
      case 'indigo':
        return 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30';
      case 'slate':
      default:
        return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700';
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800/80 flex flex-col transition-transform duration-200 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Mobile Header in drawer */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800/80 lg:hidden">
          <div className="flex items-center gap-2">
            <div className="bg-slate-50 dark:bg-white/95 rounded-lg px-2 py-1 flex items-center border border-slate-200 dark:border-transparent">
              <img
                src="/brand-logo.png"
                alt="Mono HRM"
                className="h-6 w-auto object-contain"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Platform Status Ribbon */}
        <div className="px-4 pt-4 pb-2">
          <div className="p-2.5 rounded-xl bg-gradient-to-r from-amber-50 via-orange-50/70 to-slate-50 dark:from-amber-950/40 dark:via-orange-950/30 dark:to-slate-900 border border-amber-200 dark:border-amber-500/25 flex items-center gap-2.5">
            <LockKeyhole className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300 tracking-wider uppercase">
                Root Scope
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                Cross-tenant authority
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Groups List (Accordion Main Menu + Submenu) */}
        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 scrollbar-thin">
          {filteredNavGroups.map((group) => {
            const GroupIcon = GROUP_ICONS[group.id] ?? LayoutDashboard;
            const hasActiveChild = group.items.some((item) => item.key === currentView);
            const isExpanded = openGroupId === group.id;

            return (
              <div key={group.id} className="space-y-1">
                {/* Main Menu Header Button */}
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setOpenGroupId((prev) => (prev === group.id ? null : group.id))
                  }
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-bold tracking-wide transition-all cursor-pointer ${
                    hasActiveChild
                      ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-500/25'
                      : isExpanded
                        ? 'bg-slate-100 dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GroupIcon
                      className={`h-4 w-4 shrink-0 ${
                        hasActiveChild ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <span className="truncate">{group.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hasActiveChild && !isExpanded && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-amber-500 dark:bg-amber-400"
                        aria-hidden
                      />
                    )}
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
                        isExpanded ? 'rotate-180 text-amber-600 dark:text-amber-300' : ''
                      }`}
                    />
                  </div>
                </button>

                {/* Submenu Items */}
                {isExpanded && (
                  <div className="ml-3 pl-2.5 border-l border-slate-200 dark:border-slate-800/90 space-y-0.5 py-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = currentView === item.key;

                      return (
                        <a
                          key={item.key}
                          href={getPlatformViewPath(item.key)}
                          onClick={(e) => {
                            handlePlatformLinkClick(e, item.key, () => {
                              onSelectView(item.key);
                              onClose();
                            });
                          }}
                          className={`w-full group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            isActive
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon
                              className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                                isActive
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200'
                              }`}
                            />
                            <span className="truncate">{item.label}</span>
                          </div>

                          {item.badge && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border tracking-tight shrink-0 ${badgeClasses(
                                item.badgeTone,
                              )}`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Sidebar Footer: Authenticated User & Quick Logout */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={displayName} size="sm" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[110px]">
                  {displayName}
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-400 font-mono truncate max-w-[110px]">
                  {roleName}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              title="Sign out of Platform"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
