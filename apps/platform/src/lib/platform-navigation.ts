import type { MouseEvent } from 'react';
import { PLATFORM_NAV_GROUPS, type PlatformViewKey } from '@/config/navigation';

const KNOWN_VIEW_KEYS = new Set<PlatformViewKey>(
  PLATFORM_NAV_GROUPS.flatMap((g) => g.items.map((item) => item.key)),
);

export const PLATFORM_NAVIGATE_EVENT = 'hrm:platform-navigate';

export function getPlatformViewPath(
  view: PlatformViewKey,
  query?: Record<string, string | undefined>,
): string {
  const basePath = view === 'dashboard' ? '/' : `/${view}`;
  if (!query) return basePath;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function resolvePlatformViewFromLocation(): PlatformViewKey {
  if (typeof window === 'undefined') return 'dashboard';

  // Migrate legacy `/#/view?query` bookmarks cleanly to `/view?query` without hash
  if (window.location.hash.startsWith('#/')) {
    const rawHash = window.location.hash.slice(2);
    const [hashPath, hashQuery] = rawHash.split('?');
    const normalized = hashPath.replace(/^\/+|\/+$/g, '') as PlatformViewKey;
    const targetView =
      normalized && KNOWN_VIEW_KEYS.has(normalized) ? normalized : 'dashboard';
    const nextUrl =
      (targetView === 'dashboard' ? '/' : `/${targetView}`) +
      (hashQuery ? `?${hashQuery}` : window.location.search);
    window.history.replaceState(null, '', nextUrl);
    return targetView;
  }

  const slug = window.location.pathname.replace(/^\/+|\/+$/g, '') as PlatformViewKey;
  if (!slug || slug === 'dashboard') return 'dashboard';
  if (KNOWN_VIEW_KEYS.has(slug)) return slug;
  return 'dashboard';
}

export function getPlatformQueryParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function navigatePlatformView(
  view: PlatformViewKey,
  query?: Record<string, string | undefined>,
): void {
  if (typeof window === 'undefined') return;
  const targetUrl = getPlatformViewPath(view, query);
  const currentUrl = `${window.location.pathname}${window.location.search}`;
  if (currentUrl !== targetUrl || window.location.hash) {
    window.history.pushState({ view }, '', targetUrl);
  }
  window.dispatchEvent(
    new CustomEvent<PlatformViewKey>(PLATFORM_NAVIGATE_EVENT, { detail: view }),
  );
}

/** Handles SPA anchor navigation while allowing middle-click or modifier+click to open a new tab. */
export function handlePlatformLinkClick(
  event: MouseEvent<HTMLAnchorElement>,
  view: PlatformViewKey,
  onNavigate?: () => void,
): void {
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  ) {
    return;
  }
  event.preventDefault();
  navigatePlatformView(view);
  onNavigate?.();
}
