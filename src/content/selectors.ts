import type { DiagnosticsReport, SelectorCheckResult } from '../shared/types';
import { getViewHash, parseGmailRoute } from './routing';

/**
 * Centralized Gmail DOM selector registry.
 * Every Gmail hook lives here with ARIA/role/gh anchors first and obfuscated fallbacks second.
 * When Google updates Gmail's DOM, updating this single file fixes the entire extension.
 */
export const SELECTORS = {
  // Primary landmarks
  headerBanner: ['header[role="banner"]', '.w-asV.bbg.aiw'],
  headerGmailLogoLink: ['header[role="banner"] a[aria-label="Gmail"]', 'a[aria-label="Gmail"]'],
  headerRightActions: [
    'header[role="banner"] .bGJ',
    'header[role="banner"] .zo',
  ],
  accountButton: ['a[aria-label^="Google Account:"]', 'a[href*="accounts.google.com"][aria-label*="@"]'],

  // Main thread list & rows
  mainRegion: ['div[role="main"]', '.oy8Mbf[role="main"]'],
  threadListPane: ['.oy8Mbf:not([role="navigation"])', 'div[role="main"]'],
  threadRow: ['tr.zA'],
  rowDateSpan: ['.xW.xY span[title]', 'td.xW span[title]'],
  rowCheckbox: ['[role="checkbox"]'],
  rowStarButton: ['.T-KT', '[role="button"][aria-label*="star" i]'],
  rowSnoozedLabel: ['.by1.cL'],
  rowHoverActionsList: ['ul.bqY'],
  rowParticipants: ['.yW span[email]', 'span[email]'],

  // Toolbars
  archiveButtons: ['.G-atb [act="7"]', '[gh="mtb"] [act="7"]'],
  deleteButtons: ['.G-atb [act="10"]', '[gh="mtb"] [act="10"]'],

  // Left navigation sidebar
  sidebarNav: ['div[role="navigation"]', '.aeN[role="navigation"]'],
  sidebarPrimaryList: ['.wT .byl', '.aeN .byl'],
  sidebarSnoozedRow: ['.TN.aHS-bu1'],
  sidebarInboxRow: ['.TN.aHS-bnt'],
  sidebarAllMailRow: ['.TN.aHS-aHO'],
  sidebarLabelLinks: ['.wT a[href*="#label/"]', 'div[role="navigation"] a[href*="#label/"]'],

  // Compose & Side panel
  composeButton: ['[gh="cm"]', '.T-I.T-I-KE.L3', '.Yh.akV'],
  sidePanel: ['div[role="complementary"][aria-label="Side panel"]', 'div.aUx'],
} as const;

export function queryFirst(
  selectors: readonly string[],
  root: ParentNode = document,
): HTMLElement | null {
  for (const sel of selectors) {
    const el = root.querySelector<HTMLElement>(sel);
    if (el) return el;
  }
  return null;
}

export function queryAllFirst(
  selectors: readonly string[],
  root: ParentNode = document,
): HTMLElement[] {
  for (const sel of selectors) {
    const nodes = root.querySelectorAll<HTMLElement>(sel);
    if (nodes.length > 0) return Array.from(nodes);
  }
  return [];
}

export function isVisible(el: Element | null | undefined): boolean {
  if (!el || !el.isConnected) return false;
  // In jsdom getClientRects() may be empty; check computed style fallback
  if (el.getClientRects().length > 0) return true;
  if (el instanceof HTMLElement && el.offsetParent !== null) return true;
  return false;
}

export function firstVisible<T extends Element>(elements: Iterable<T>): T | null {
  for (const el of elements) {
    if (isVisible(el)) return el;
  }
  return null;
}

export function getHeaderLogoLink(): HTMLAnchorElement | null {
  const links = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('header[role="banner"] a[aria-label="Gmail"]'),
  );
  const visible = links.find((l) => getComputedStyle(l).visibility !== 'hidden');
  if (visible) return visible;
  if (links.length > 0) return links[links.length - 1];
  const fallback = document.querySelectorAll<HTMLAnchorElement>('a[aria-label="Gmail"]');
  return fallback[1] ?? fallback[0] ?? null;
}

export function getHeaderActionsContainer(): HTMLElement | null {
  const direct = document.querySelector<HTMLElement>('header[role="banner"] .bGJ');
  if (direct) return direct;
  const zo = document.querySelector<HTMLElement>('header[role="banner"] .zo');
  return zo?.parentElement ?? null;
}

export function getKnownMenuLabelNames(): Set<string> {
  const names = new Set<string>();
  for (const link of queryAllFirst(SELECTORS.sidebarLabelLinks)) {
    const href = link.getAttribute('href') ?? '';
    const idx = href.indexOf('#label/');
    if (idx === -1) continue;
    try {
      names.add(decodeURIComponent(href.slice(idx + '#label/'.length).replace(/\+/g, ' ')));
    } catch {
      names.add(href.slice(idx + '#label/'.length));
    }
  }
  return names;
}

export function getVisibleThreadListContainers(): HTMLElement[] {
  const main = queryFirst(SELECTORS.mainRegion);
  if (!main) return [];
  const tbodies = Array.from(main.querySelectorAll<HTMLElement>('tbody')).filter((tbody) => {
    const hasRows = tbody.querySelector('tr.zA') !== null;
    if (!hasRows) return false;
    // Skip hidden tab/view panes that Gmail retains in the DOM
    let parent: HTMLElement | null = tbody;
    while (parent && parent !== main) {
      if (parent.style.display === 'none' || parent.hidden) return false;
      parent = parent.parentElement;
    }
    return true;
  });
  return tbodies;
}

interface HealthSpec {
  id: string;
  feature: string;
  selectors: readonly string[];
  onlyIf?: string;
}

const DIAGNOSTIC_SPECS: HealthSpec[] = [
  { id: 'header-banner', feature: 'Top header bar & view coloring', selectors: SELECTORS.headerBanner },
  { id: 'header-logo', feature: 'View title replacement', selectors: SELECTORS.headerGmailLogoLink },
  { id: 'header-actions', feature: 'Pinned toggle placement', selectors: SELECTORS.headerRightActions },
  { id: 'main-region', feature: 'Main email list area', selectors: SELECTORS.mainRegion },
  { id: 'thread-rows', feature: 'Email rows (date groups & hover actions)', selectors: SELECTORS.threadRow, onlyIf: 'div[role="main"] table' },
  { id: 'row-date', feature: 'Email timestamps (date headers)', selectors: SELECTORS.rowDateSpan, onlyIf: 'tr.zA' },
  { id: 'row-checkbox', feature: 'Row selection (Sweep & Trash)', selectors: SELECTORS.rowCheckbox, onlyIf: 'tr.zA' },
  { id: 'row-star', feature: 'Pinned / Starred state detection', selectors: SELECTORS.rowStarButton, onlyIf: 'tr.zA' },
  { id: 'sidebar-nav', feature: 'Left navigation sidebar', selectors: SELECTORS.sidebarNav },
  { id: 'sidebar-list', feature: 'Left menu items (Inbox/Snoozed/Done)', selectors: SELECTORS.sidebarPrimaryList },
  { id: 'sidebar-snoozed', feature: 'Snoozed row (Done/Category template)', selectors: SELECTORS.sidebarSnoozedRow },
  { id: 'compose-btn', feature: 'Compose button hook', selectors: SELECTORS.composeButton },
  { id: 'account-btn', feature: 'User email discovery (Reminders)', selectors: SELECTORS.accountButton },
];

export function runDiagnostics(): DiagnosticsReport {
  const hash = getViewHash();
  const route = parseGmailRoute(hash, getKnownMenuLabelNames());
  const checks: SelectorCheckResult[] = DIAGNOSTIC_SPECS.map((spec) => {
    if (spec.onlyIf && !document.querySelector(spec.onlyIf)) {
      return {
        id: spec.id,
        feature: spec.feature,
        selector: spec.selectors.join(' | '),
        matched: false,
        count: 0,
        skipped: true,
        note: `Skipped (no ${spec.onlyIf} in current view)`,
      };
    }

    let matchedSel = spec.selectors[0];
    let count = 0;
    for (const sel of spec.selectors) {
      const found = document.querySelectorAll(sel).length;
      if (found > 0) {
        matchedSel = sel;
        count = found;
        break;
      }
    }

    return {
      id: spec.id,
      feature: spec.feature,
      selector: matchedSel,
      matched: count > 0,
      count,
      skipped: false,
    };
  });

  const passed = checks.filter((c) => c.matched && !c.skipped).length;
  const failed = checks.filter((c) => !c.matched && !c.skipped).length;
  const skipped = checks.filter((c) => c.skipped).length;

  return {
    url: window.location.href,
    hash,
    viewId: route.viewId,
    viewTitle: route.title,
    timestamp: Date.now(),
    passed,
    failed,
    skipped,
    checks,
  };
}
