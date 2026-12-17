import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ChevronDown, CircleDot, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePermission } from '@hrm/portal-ui';
import { useAppTranslation } from '@hrm/i18n';
import type { PageKey } from '@/context/NavContext';
import { pathForPage } from '@/config/routes';
import { usePageAccess } from '@/hooks/usePageAccess';
import type { AdminNavItem } from '@/config/shell-navigation';
import { navItemContainsPage } from '@/config/shell-navigation';

interface AdminNavGroupProps {
  item: AdminNavItem;
  current: PageKey;
  collapsed: boolean;
  openMenu?: string | null;
  onToggleMenu?: (menuKey: string) => void;
  onNavigate: (page: PageKey) => void;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function AdminNavGroup({
  item,
  current,
  collapsed,
  openMenu,
  onToggleMenu,
  onNavigate,
}: AdminNavGroupProps) {
  const routerNavigate = useNavigate();
  const { t } = useAppTranslation();
  const label = item.labelKey ? t(item.labelKey, { defaultValue: item.label }) : item.label;
  const hasParentPermission = usePermission(item.permission.module, item.permission.action);
  const { canView } = usePageAccess();
  const parentAllowed = hasParentPermission && canView(item.page);

  const goToPage = (page: PageKey) => {
    routerNavigate(pathForPage(page));
    onNavigate(page);
  };

  const visibleChildren = useMemo(
    () => (item.children ?? []).filter((child) => canView(child.page)),
    [item.children, canView],
  );

  const isActive = navItemContainsPage(item, current);

  const isControlled = onToggleMenu !== undefined;
  const [internalExpanded, setInternalExpanded] = useState(isActive);

  useEffect(() => {
    if (isActive && isControlled && onToggleMenu && openMenu === null) {
      onToggleMenu(item.page);
    } else if (isActive && !isControlled) {
      setInternalExpanded(true);
    }
  }, [isActive]);

  const expanded = isControlled ? openMenu === item.page : internalExpanded;

  const [renderChildren, setRenderChildren] = useState(expanded);
  const submenuWrapRef = useRef<HTMLDivElement | null>(null);
  const railIndicatorRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const prevActivePageRef = useRef<PageKey | null>(null);

  useEffect(() => {
    if (expanded) {
      setRenderChildren(true);
    }
  }, [expanded]);

  // GSAP liquid accordion open/close + staggered water-wave entry
  useLayoutEffect(() => {
    const wrap = submenuWrapRef.current;
    if (!wrap) return;

    if (prefersReducedMotion()) {
      if (!expanded) setRenderChildren(false);
      return;
    }

    gsap.killTweensOf(wrap);
    const items = wrap.querySelectorAll('[data-submenu-item]');
    gsap.killTweensOf(items);

    if (expanded) {
      gsap.set(wrap, { height: 'auto', overflow: 'hidden' });
      const targetHeight = wrap.scrollHeight;
      gsap.fromTo(
        wrap,
        { height: 0, opacity: 0 },
        {
          height: targetHeight,
          opacity: 1,
          duration: 0.36,
          ease: 'power3.out',
          onComplete: () => {
            gsap.set(wrap, { height: 'auto', overflow: 'visible' });
          },
        },
      );
      if (items.length > 0) {
        gsap.fromTo(
          items,
          { y: -8, opacity: 0, scale: 0.97 },
          {
            y: 0,
            opacity: 1,
            scale: 1,
            duration: 0.34,
            stagger: 0.025,
            ease: 'back.out(1.35)',
            clearProps: 'transform',
          },
        );
      }
    } else if (renderChildren) {
      gsap.set(wrap, { overflow: 'hidden' });
      gsap.to(wrap, {
        height: 0,
        opacity: 0,
        duration: 0.24,
        ease: 'power2.inOut',
        onComplete: () => {
          setRenderChildren(false);
        },
      });
    }
  }, [expanded, renderChildren]);

  // GSAP water-motion rail indicator glide + liquid wave when switching submenu items
  useLayoutEffect(() => {
    if (!expanded || !renderChildren) return;
    const indicator = railIndicatorRef.current;
    const activeBtn = itemRefs.current[current];

    if (!indicator) return;

    if (!activeBtn) {
      gsap.set(indicator, { opacity: 0 });
      return;
    }

    const targetY = activeBtn.offsetTop + 6;
    const targetH = Math.max(18, activeBtn.offsetHeight - 12);

    if (prefersReducedMotion()) {
      gsap.set(indicator, { y: targetY, height: targetH, opacity: 1 });
      return;
    }

    const isSwitching = prevActivePageRef.current !== null && prevActivePageRef.current !== current;
    prevActivePageRef.current = current;

    gsap.killTweensOf(indicator);

    if (isSwitching) {
      const tl = gsap.timeline();
      tl.to(indicator, {
        y: targetY,
        height: targetH,
        opacity: 1,
        scaleY: 1.32,
        duration: 0.2,
        ease: 'power2.out',
      }).to(indicator, {
        scaleY: 1,
        duration: 0.38,
        ease: 'elastic.out(1.1, 0.58)',
      });

      // Liquid ripple wave inside newly activated submenu pill
      const ripple = activeBtn.querySelector('[data-water-ripple]');
      if (ripple) {
        gsap.killTweensOf(ripple);
        gsap.fromTo(
          ripple,
          { scaleX: 0.15, scaleY: 0.65, opacity: 0.7 },
          {
            scaleX: 1.04,
            scaleY: 1,
            opacity: 0,
            duration: 0.55,
            ease: 'power2.out',
          },
        );
      }

      gsap.fromTo(
        activeBtn,
        { scale: 0.97 },
        { scale: 1, duration: 0.4, ease: 'elastic.out(1, 0.7)', clearProps: 'transform' },
      );
    } else {
      gsap.set(indicator, { y: targetY, height: targetH, opacity: 1, scaleY: 1 });
    }
  }, [current, expanded, renderChildren, visibleChildren.length]);

  const handleToggle = () => {
    if (isControlled && onToggleMenu) {
      onToggleMenu(item.page);
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };

  if (!parentAllowed && visibleChildren.length === 0) return null;

  const hasChildren = visibleChildren.length > 0;
  const Icon = item.icon;

  if (!hasChildren) {
    return (
      <NavButton
        label={label}
        icon={Icon}
        active={isActive}
        collapsed={collapsed}
        onClick={() => goToPage(item.page)}
      />
    );
  }

  if (collapsed) {
    return (
      <NavButton
        label={label}
        icon={Icon}
        active={isActive}
        collapsed={collapsed}
        onClick={() => {
          handleToggle();
          goToPage(parentAllowed ? item.page : visibleChildren[0]!.page);
        }}
      />
    );
  }

  return (
    <div className="space-y-1">
      <div
        className={`flex items-center rounded-xl transition-colors duration-200 ${
          expanded || isActive
            ? 'bg-slate-200/75 dark:bg-slate-800/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-none'
            : 'hover:bg-[rgb(var(--bg-hover))]'
        }`}
      >
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          className={`flex flex-1 items-center gap-2.5 h-10 px-3 text-sm font-semibold min-w-0 cursor-pointer ${
            expanded || isActive
              ? 'text-slate-900 dark:text-accent-200'
              : 'text-secondary hover:text-primary'
          }`}
        >
          <Icon className="h-[18px] w-[18px] shrink-0" />
          <span className="flex-1 text-left truncate">{label}</span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform duration-300 text-muted ${
              expanded ? 'rotate-180' : ''
            } ${expanded || isActive ? 'text-slate-700 dark:text-accent-300' : ''}`}
          />
        </button>
      </div>

      {renderChildren ? (
        <div
          ref={submenuWrapRef}
          className="relative ml-4 pl-3 border-l border-slate-300/80 dark:border-slate-700/75 space-y-0.5 py-0.5"
        >
          {/* Liquid sliding active indicator on the left rail */}
          <span
            ref={railIndicatorRef}
            aria-hidden
            className="pointer-events-none absolute -left-[2px] top-0 w-[3px] rounded-full bg-slate-900 dark:bg-accent-400 opacity-0 origin-center"
          />

          {visibleChildren.map((child) => {
            const childActive = current === child.page;
            const ChildIcon = child.icon ?? CircleDot;
            return (
              <button
                key={child.page}
                ref={(el) => {
                  itemRefs.current[child.page] = el;
                }}
                data-submenu-item
                type="button"
                onClick={() => goToPage(child.page)}
                className={`relative overflow-hidden w-full flex items-center gap-2.5 text-left h-9 px-2.5 rounded-xl text-[13.5px] transition-colors duration-150 cursor-pointer ${
                  childActive
                    ? 'bg-slate-200/85 text-slate-900 font-semibold dark:bg-accent-950/55 dark:text-accent-200'
                    : 'text-secondary hover:text-primary hover:bg-[rgb(var(--bg-hover))] font-medium'
                }`}
              >
                {/* GSAP water-ripple overlay */}
                <span
                  data-water-ripple
                  aria-hidden
                  className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-r from-accent-400/25 via-sky-300/25 to-accent-500/20 opacity-0 origin-left"
                />
                <ChildIcon
                  className={`relative z-10 h-4 w-4 shrink-0 ${
                    childActive
                      ? 'text-slate-800 dark:text-accent-300'
                      : 'text-muted group-hover:text-primary'
                  }`}
                />
                <span className="relative z-10 truncate">
                  {child.labelKey ? t(child.labelKey, { defaultValue: child.label }) : child.label}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function NavButton({
  label,
  icon: Icon,
  active,
  collapsed,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  active: boolean;
  collapsed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={`w-full flex items-center gap-2.5 h-10 rounded-xl text-sm font-semibold transition-colors ${
        collapsed ? 'justify-center px-0' : 'px-3'
      } ${
        active
          ? 'bg-slate-200/80 text-slate-900 dark:bg-accent-950/45 dark:text-accent-200'
          : 'text-secondary hover:text-primary hover:bg-[rgb(var(--bg-hover))]'
      }`}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      {!collapsed && <span className="flex-1 text-left truncate">{label}</span>}
    </button>
  );
}
