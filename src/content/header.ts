import type { ExtensionOptions } from '../shared/types';
import { createEl, simulateClick } from './dom';
import { createPinIcon } from './icons';
import { getPinnedHash, getViewHash, parseGmailRoute } from './routing';
import {
  getHeaderActionsContainer,
  getHeaderLogoLink,
  getKnownMenuLabelNames,
} from './selectors';
import { showToast } from './toast';

const PINNED_TOGGLE_CLASS = 'ic-pinned-toggle';
const INBOX_FAVICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cpath d='M8 22L32 8l24 14v30a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V22z' fill='%231a73e8'/%3E%3Cpath d='M8 22l24 15 24-15v30a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V22z' fill='%234285f4'/%3E%3Cpath d='M25 36.5l-6-6-3.5 3.5L25 43.5 47.5 21 44 17.5z' fill='%23ffffff'/%3E%3C/svg%3E";
let shortcutsBound = false;
let latestOptions: ExtensionOptions | null = null;

function syncFaviconAndTitle(routeTitle: string): void {
  if (typeof document === 'undefined') return;

  const subject = document.querySelector<HTMLElement>('div[role="main"] .hP')?.textContent?.trim();
  const nextTitle = subject ? `${subject} — Inbox` : routeTitle;
  if (document.title !== nextTitle) {
    document.title = nextTitle;
  }

  const head = document.head;
  if (!head) return;
  let link = head.querySelector<HTMLLinkElement>('link[data-ic-favicon="true"]');
  if (!link) {
    for (const stale of head.querySelectorAll('link[rel*="icon"]:not([data-ic-favicon="true"])')) {
      stale.remove();
    }
    link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    link.setAttribute('data-ic-favicon', 'true');
    link.href = INBOX_FAVICON_URL;
    head.appendChild(link);
  } else if (link.href !== INBOX_FAVICON_URL) {
    link.href = INBOX_FAVICON_URL;
  }
}

export function toggleZenMode(): boolean {
  const active = document.documentElement.classList.toggle('ic-zen-mode');
  showToast(active ? 'Focus Mode on — press Z to exit' : 'Focus Mode off');
  return active;
}

export function syncHeader(options: ExtensionOptions): void {
  latestOptions = options;
  const hash = getViewHash();
  const route = parseGmailRoute(hash, getKnownMenuLabelNames());
  const root = document.documentElement;

  if (root.dataset.icView !== route.viewId) {
    root.dataset.icView = route.viewId;
  }
  root.classList.toggle('ic-pinned-view', route.isPinned);
  root.classList.toggle('ic-sweepable-view', route.isSweepable);

  // Update logo link title
  const logoLink = getHeaderLogoLink();
  if (logoLink) {
    if (logoLink.dataset.icTitle !== route.title) {
      logoLink.dataset.icTitle = route.title;
    }
    if (route.labelName) {
      logoLink.title = route.labelName;
    } else if (logoLink.hasAttribute('title')) {
      logoLink.removeAttribute('title');
    }
    if (logoLink.getAttribute('href') !== route.headerHref) {
      logoLink.setAttribute('href', route.headerHref);
    }
    if (logoLink.dataset.icScrollTopBound !== 'true') {
      logoLink.dataset.icScrollTopBound = 'true';
      logoLink.addEventListener('click', (e) => {
        const href = logoLink.getAttribute('href') ?? '';
        if (href && getViewHash() === href) {
          e.preventDefault();
          const scroller =
            document.querySelector<HTMLElement>('.Tm.aeJ') ??
            document.querySelector<HTMLElement>('.AO');
          if (scroller && scroller.scrollTop > 0) {
            scroller.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }
      });
    }
  }

  // Sync Pinned toggle switch in header
  syncPinnedToggle(options, route.isPinned);

  // Calm browser tab title & classic Inbox blue favicon
  syncFaviconAndTitle(route.title);

  // Classic "Search" placeholder when Hide AI is enabled
  if (options.hideAiInbox) {
    const searchInput = document.querySelector<HTMLInputElement>(
      'header[role="banner"] form[role="search"] input[name="q"], header[role="banner"] form[role="search"] input[type="text"]',
    );
    if (searchInput && /ask gmail|search mail/i.test(searchInput.placeholder)) {
      searchInput.placeholder = 'Search';
    }
  }
}

function togglePinnedView(options: ExtensionOptions): void {
  const route = parseGmailRoute(getViewHash());
  window.location.hash = route.isPinned ? '#inbox' : getPinnedHash(options.reminderTreatment);
}

function syncPinnedToggle(options: ExtensionOptions, isPinned: boolean): void {
  const existing = document.querySelector<HTMLElement>(`.${PINNED_TOGGLE_CLASS}`);
  if (!options.pinnedToggle) {
    existing?.remove();
    return;
  }

  if (existing) {
    const checked = String(isPinned);
    if (existing.getAttribute('aria-checked') !== checked) {
      existing.setAttribute('aria-checked', checked);
    }
    return;
  }

  const actions = getHeaderActionsContainer();
  if (!actions) return;

  const thumb = createEl('span', 'ic-pinned-toggle-thumb', {}, [createPinIcon(14)]);
  const toggle = createEl(
    'button',
    PINNED_TOGGLE_CLASS,
    {
      type: 'button',
      role: 'switch',
      'aria-checked': String(isPinned),
      'aria-label': 'Show pinned emails only',
      title: 'Show pinned emails only (Shortcut: I)',
      'data-ic-owned': 'true',
    },
    [thumb],
  );

  toggle.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    togglePinnedView(latestOptions ?? options);
  });

  actions.prepend(toggle);
}

export function bindHeaderShortcuts(getOptions: () => ExtensionOptions): void {
  if (shortcutsBound) return;
  shortcutsBound = true;

  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    const key = e.key.toLowerCase();
    const opts = getOptions();

    // Esc inside an opened Gmail conversation returns cleanly to the list (like classic Google Inbox)
    if (e.key === 'Escape') {
      const hasBlockingOverlay = Boolean(
        document.querySelector(
          '.ic-palette-backdrop, .ic-drawer-backdrop, .ic-lightbox-backdrop, .ic-inline-card-row, .ic-side-pane, [role="dialog"], [role="menu"]',
        ),
      );
      if (hasBlockingOverlay) return;

      const convHeader = document.querySelector<HTMLElement>('div[role="main"] .hP');
      if (convHeader && convHeader.getClientRects().length > 0) {
        e.preventDefault();
        e.stopPropagation();
        const backBtn = Array.from(
          document.querySelectorAll<HTMLElement>(
            'div[role="main"] .aeH .lS, .G-atb [act="19"], .G-atb [aria-label^="Back to" i]',
          ),
        ).find((el) => el.getClientRects().length > 0);
        if (backBtn) {
          simulateClick(backBtn);
        } else {
          const clean = getViewHash().replace(/\/[^/]+$/, '');
          window.location.hash = clean && clean !== '#' ? clean : '#inbox';
        }
        return;
      }
    }

    if (key === 'i') {
      if (!opts.pinnedToggle) return;
      e.preventDefault();
      e.stopPropagation();
      togglePinnedView(opts);
      return;
    }

    if (key === 't') {
      const remBtn = document.querySelector<HTMLButtonElement>('.ic-fab-reminder');
      if (!remBtn) return;
      e.preventDefault();
      e.stopPropagation();
      remBtn.click();
      return;
    }

    if (key === 'z') {
      e.preventDefault();
      e.stopPropagation();
      toggleZenMode();
      return;
    }

    if (key === 'p') {
      const activeRow =
        document.querySelector<HTMLElement>('div[role="main"] tr.zA:hover') ??
        document.querySelector<HTMLElement>('div[role="main"] tr.zA.btb') ??
        document.querySelector<HTMLElement>('div[role="main"] tr.zA.x7');
      const pinBtn = activeRow?.querySelector<HTMLElement>('.T-KT');
      if (pinBtn) {
        e.preventDefault();
        e.stopPropagation();
        const wasPinned = !pinBtn.classList.contains('aXw');
        pinBtn.click();
        showToast(wasPinned ? 'Unpinned' : 'Pinned');
      }
    }
  });
}
