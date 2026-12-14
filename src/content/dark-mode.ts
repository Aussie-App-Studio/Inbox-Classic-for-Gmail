import type { ThemeMode } from '../shared/types';

const DARK_CACHE_KEY = 'inboxClassic.darkMode';
const DARK_CLASS = 'ic-dark-mode';
const COPYING_CLASS = 'ic-copying';
const PENDING_ATTR = 'data-ic-dark-pending';

let darkEnabled = false;
let currentThemeMode: ThemeMode = 'light';
let osMediaQuery: MediaQueryList | null = null;
let osMediaBound = false;
const reloadedWidgets = new WeakSet<HTMLIFrameElement>();
let widgetObserver: MutationObserver | null = null;

function isOneGoogleWidget(frame: HTMLIFrameElement): boolean {
  try {
    const url = new URL(frame.src);
    return url.hostname === 'ogs.google.com' && url.pathname.includes('/widget/');
  } catch {
    return false;
  }
}

function syncWidgetFrame(frame: HTMLIFrameElement): void {
  if (!isOneGoogleWidget(frame)) return;
  try {
    const url = new URL(frame.src);
    const hasDark = url.searchParams.get('dm') === '1';
    if (darkEnabled && !reloadedWidgets.has(frame)) {
      reloadedWidgets.add(frame);
      frame.setAttribute(PENDING_ATTR, 'true');
      const fallback = setTimeout(() => frame.removeAttribute(PENDING_ATTR), 4000);
      const reveal = (): void => {
        clearTimeout(fallback);
        frame.removeAttribute(PENDING_ATTR);
      };
      frame.addEventListener(
        'load',
        () => {
          if (!darkEnabled || !frame.isConnected) {
            reveal();
            return;
          }
          frame.addEventListener('load', reveal, { once: true });
          const currentSrc = frame.src;
          frame.src = currentSrc;
        },
        { once: true },
      );
    }

    if (hasDark === darkEnabled) return;
    if (darkEnabled) {
      url.searchParams.set('dm', '1');
    } else {
      url.searchParams.delete('dm');
    }
    frame.src = url.toString();
  } catch {
    // Ignore malformed iframe URLs
  }
}

function syncAllWidgets(): void {
  for (const frame of document.getElementsByTagName('iframe')) {
    syncWidgetFrame(frame);
  }
}

function attachWidgetObserver(): void {
  if (widgetObserver || !document.body) return;
  widgetObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes' && m.target instanceof HTMLIFrameElement) {
        syncWidgetFrame(m.target);
        continue;
      }
      for (const node of m.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node instanceof HTMLIFrameElement) {
          syncWidgetFrame(node);
        } else {
          for (const frame of node.getElementsByTagName('iframe')) {
            syncWidgetFrame(frame);
          }
        }
      }
    }
  });
  widgetObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src'],
  });
}

function handleCopyInLightMode(): void {
  if (!darkEnabled) return;
  const root = document.documentElement;
  if (!root.classList.contains(DARK_CLASS)) return;

  root.classList.add(COPYING_CLASS);
  root.classList.remove(DARK_CLASS);

  let restored = false;
  const restore = (): void => {
    if (restored) return;
    restored = true;
    if (darkEnabled) root.classList.add(DARK_CLASS);
    // Flush styles while transitions are paused so no light flash animates
    void getComputedStyle(root).color;
    root.classList.remove(COPYING_CLASS);
  };

  requestAnimationFrame(restore);
  setTimeout(restore, 100);
}

/**
 * Applies cached dark mode synchronously at document_start to prevent white flash.
 */
export function initDarkModeEarly(): void {
  try {
    const cached = localStorage.getItem(DARK_CACHE_KEY);
    if (cached === '1') {
      darkEnabled = true;
      document.documentElement.classList.add(DARK_CLASS);
    }
  } catch {
    // localStorage unavailable
  }

  document.addEventListener('copy', handleCopyInLightMode, true);
  document.addEventListener('cut', handleCopyInLightMode, true);

  if (document.body) {
    attachWidgetObserver();
  } else {
    document.addEventListener('DOMContentLoaded', attachWidgetObserver, { once: true });
  }
}

export function setDarkMode(enabled: boolean): void {
  darkEnabled = enabled;
  document.documentElement.classList.toggle(DARK_CLASS, enabled);
  try {
    localStorage.setItem(DARK_CACHE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage block
  }
  syncAllWidgets();
}

export function setThemeMode(mode: ThemeMode): void {
  currentThemeMode = mode;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    osMediaQuery = osMediaQuery ?? window.matchMedia('(prefers-color-scheme: dark)');
    if (!osMediaBound) {
      osMediaBound = true;
      osMediaQuery.addEventListener('change', () => {
        if (currentThemeMode === 'auto') {
          setDarkMode(Boolean(osMediaQuery?.matches));
        }
      });
    }
  }
  const shouldBeDark = mode === 'dark' || (mode === 'auto' && Boolean(osMediaQuery?.matches));
  setDarkMode(shouldBeDark);
}
