import type { ExtensionOptions } from '../shared/types';
import { isRowStarred } from './dates';
import { createEl, pickPrimaryParticipant, simulateClick } from './dom';
import { extractHighlights } from './highlights';
import {
  createFinanceIcon,
  createMoreVertIcon,
  createSweepIcon,
  createTrashIcon,
  createTravelIcon,
} from './icons';
import {
  CATEGORY_ORDER,
  hasUnbundledParent,
  isCategoryName,
  isLabelBundled,
} from './label-sections';
import { getViewHash, isInboxListHash, toSearchHash } from './routing';
import { firstVisible, getVisibleThreadListContainers, isVisible, queryAllFirst, queryFirst, SELECTORS } from './selectors';
import { isVipSender } from './sender-card';

const BRIDGE_SOURCE = 'inbox-classic-bridge';
const BUNDLE_ROW_CLASS = 'ic-bundle-row';
const BUNDLE_MENU_CLASS = 'ic-bundle-menu';
const BUNDLE_MENU_OPEN_CLASS = 'ic-bundle-menu-open';
const BUNDLED_ATTR = 'data-ic-bundled';
const BUNDLE_OPEN_MEMBER_ATTR = 'data-ic-bundle-member-open';
const BUNDLE_LABEL_ATTR = 'data-ic-bundle-label';

const BUNDLE_TOOLBAR_ACTION_SELECTOR = [7, 9, 10, 1, 2, 290, 95]
  .map((act) => `.G-atb .T-I[act="${act}"]`)
  .concat('.G-atb .T-I.ns', '.G-atb .T-I.mw')
  .join(', ');

let bundleMenuWatchBound = false;

const SMART_CATEGORIES: Record<'Travel' | 'Purchases' | 'Finance', string> = {
  Travel: 'travel',
  Purchases: 'purchases',
  Finance: 'finance',
};

const TAB_CHIPS = new Set(['Social', 'Updates', 'Forums', 'Promotions']);
const TRAVEL_WORD_RE = /\b(trips?|travel|cruises?|flights?|vacations?|hotels?)\b/i;

const CATEGORY_COLORS: Record<string, string> = {
  Travel: '#9c27b0',
  Purchases: '#795548',
  Finance: '#689f38',
  Social: '#db4437',
  Updates: '#ff6839',
  Forums: '#3f51b5',
  Promotions: '#00bcd4',
};

const expandedBundles = new Set<string>();
let categoryThreadMap = new Map<string, 'Travel' | 'Purchases' | 'Finance'>();
let lastWantedKey: string | null = null;
let bridgeListenerBound = false;
let categoryDropBound = false;

const QUIET_CATEGORIES = new Set(['Promotions', 'Updates', 'Social', 'Forums', 'Newsletters']);
let quietHoursBypassed = false;

export function rowBreaksThroughDeliveryWindow(row: Element): boolean {
  if (isRowStarred(row)) return true;
  const primary = pickPrimaryParticipant(row);
  if (primary.email && isVipSender(primary.email)) return true;
  const text = `${row.querySelector('.y6')?.textContent ?? ''} ${row.querySelector('.y2')?.textContent ?? ''}`;
  return extractHighlights(text).some((h) => h.kind === 'code');
}

export function isInQuietHours(now = new Date()): boolean {
  const hr = now.getHours();
  return hr >= 9 && hr < 17;
}

export function getExpandedBundles(): ReadonlySet<string> {
  return expandedBundles;
}

export function clearExpandedBundles(): void {
  expandedBundles.clear();
}

export function getThreadId(row: Element): string {
  return (
    row.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ??
    row.getAttribute('data-legacy-thread-id') ??
    ''
  );
}

export function getRowLabels(row: Element): string[] {
  const chips = Array.from(row.querySelectorAll<HTMLElement>('.ar .at'))
    .map((el) => el.getAttribute('title') || el.textContent?.trim() || '')
    .filter(Boolean);

  const tid = getThreadId(row);
  const smartCat = tid ? categoryThreadMap.get(tid) : undefined;
  if (!smartCat) return chips;

  return [
    ...chips.filter((l) => l !== smartCat && !TAB_CHIPS.has(l)),
    smartCat,
  ];
}

export function pickBundleLabel(labels: string[], options: ExtensionOptions): string | null {
  if (labels.some(hasUnbundledParent)) return null;
  const eligible = labels.filter((l) => isLabelBundled(l, options));
  if (eligible.length === 0) return null;
  if (eligible.length === 1) return eligible[0];

  // User's own bundled label always beats categories
  const custom = eligible.find((l) => !isCategoryName(l));
  if (custom) return custom;

  // Otherwise Inbox's classic category priority order decides
  return CATEGORY_ORDER.find((cat) => eligible.includes(cat)) ?? eligible[0];
}

function getLabelColorFromRow(row: Element, label: string): string | null {
  for (const el of row.querySelectorAll<HTMLElement>('.at')) {
    if ((el.getAttribute('title') || el.textContent?.trim()) !== label) continue;
    const bg = el.style.backgroundColor;
    if (bg && bg !== 'rgb(221, 221, 221)' && bg !== 'rgb(225, 227, 225)') {
      return bg;
    }
  }
  return null;
}

function getBundleColor(label: string, sampleRow: Element): string {
  if (CATEGORY_COLORS[label]) return CATEGORY_COLORS[label];
  return getLabelColorFromRow(sampleRow, label) ?? '#607d8b';
}

function createBundleIcon(label: string): SVGSVGElement {
  if (label === 'Travel') return createTravelIcon(18);
  if (label === 'Finance') return createFinanceIcon(18);

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');

  const pathByCategory: Record<string, string> = {
    Purchases:
      'M18 6h-2c0-2.21-1.79-4-4-4S8 3.79 8 6H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2z',
    Social:
      'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
    Updates:
      'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
    Forums:
      'M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z',
    Promotions:
      'M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z',
    Custom:
      'M20 6h-8l-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-2 10H6v-2h12v2zm0-4H6v-2h12v2z',
  };

  const p = document.createElementNS(svgNs, 'path');
  p.setAttribute('d', pathByCategory[label] ?? pathByCategory.Custom);
  svg.appendChild(p);
  return svg;
}

function getBundleFullHash(label: string): string {
  const searchLabel = label.replace(/[/\\& ]/g, '-');
  if (!isCategoryName(label)) return toSearchHash(`in:inbox label:${searchLabel}`);
  if (label === 'Travel') {
    const travelLabels = getTravelLabelNames();
    if (travelLabels.length > 0) {
      const terms = travelLabels.map((l) => `label:${l.replace(/[/\\& ]/g, '-')}`);
      return toSearchHash(`in:inbox {category:travel ${terms.join(' ')}}`);
    }
    return toSearchHash('in:inbox category:travel');
  }
  return toSearchHash(`in:inbox category:${label.toLowerCase()}`);
}

function selectExactBundleRows(container: Element, rows: HTMLElement[]): void {
  const wanted = new Set(rows);
  for (const selected of container.querySelectorAll<HTMLElement>('tr.zA.x7')) {
    if (!wanted.has(selected)) {
      const box = queryFirst(SELECTORS.rowCheckbox, selected);
      if (box) simulateClick(box);
    }
  }
  for (const row of rows) {
    if (!row.classList.contains('x7')) {
      const box = queryFirst(SELECTORS.rowCheckbox, row);
      if (box) simulateClick(box);
    }
  }
}

function actOnBundleRows(
  container: Element,
  rows: HTMLElement[],
  toolbarSelectors: readonly string[],
): void {
  const unpinned = rows.filter((r) => !isRowStarred(r) && queryFirst(SELECTORS.rowCheckbox, r));
  if (unpinned.length === 0) return;

  selectExactBundleRows(container, unpinned);
  const btn = firstVisible(queryAllFirst(toolbarSelectors));
  if (btn) {
    simulateClick(btn);
  } else {
    selectExactBundleRows(container, []);
  }
}

interface BundleGroup {
  label: string;
  rows: HTMLElement[];
  unreadCount: number;
  senders: Array<{ name: string; unread: boolean }>;
  color: string;
  anchorRow: HTMLElement;
}

function buildSenderNodes(senders: Array<{ name: string; unread: boolean }>): Array<Node | string> {
  // Deduplicate keeping unread priority
  const seen = new Map<string, boolean>();
  for (const s of senders) {
    if (!s.name) continue;
    seen.set(s.name, Boolean(seen.get(s.name) || s.unread));
  }
  const entries = Array.from(seen.entries()).slice(0, 5);
  return entries.flatMap(([name, unread], idx) => [
    ...(idx > 0 ? [', '] : []),
    createEl('span', unread ? 'ic-bundle-sender-unread' : 'ic-bundle-sender', {}, [name]),
  ]);
}

export function closeBundleMenu(clearSelection = true): void {
  const menu = document.querySelector(`.${BUNDLE_MENU_CLASS}`);
  const openRow = document.querySelector<HTMLElement>(`.${BUNDLE_MENU_OPEN_CLASS}`);
  openRow?.classList.remove(BUNDLE_MENU_OPEN_CLASS);
  if (clearSelection && openRow?.parentElement) {
    selectExactBundleRows(openRow.parentElement, []);
  }
  menu?.remove();
}

function ensureBundleMenuWatchers(): void {
  if (bundleMenuWatchBound) return;
  bundleMenuWatchBound = true;
  document.addEventListener(
    'mousedown',
    (e) => {
      const target = e.target as Element | null;
      if (!target?.closest(`.${BUNDLE_MENU_CLASS}, .ic-bundle-open-full`)) {
        closeBundleMenu(true);
      }
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeBundleMenu(true);
  });
  window.addEventListener('hashchange', () => closeBundleMenu(false));
}

async function openBundleMenu(
  bundleRow: HTMLElement,
  anchor: HTMLElement,
  container: HTMLElement,
  group: BundleGroup,
): Promise<void> {
  try {
    ensureBundleMenuWatchers();
    if (bundleRow.classList.contains(BUNDLE_MENU_OPEN_CLASS)) {
      closeBundleMenu(true);
      return;
    }
    closeBundleMenu(true);

    const selectable = group.rows.filter((r) => Boolean(queryFirst(SELECTORS.rowCheckbox, r)));
    if (selectable.length > 0) {
      selectExactBundleRows(container, selectable);
    }

    const getVisibleButtons = (): HTMLElement[] =>
      Array.from(document.querySelectorAll<HTMLElement>(BUNDLE_TOOLBAR_ACTION_SELECTOR)).filter(
        isVisible,
      );

    // Wait briefly for Gmail's bulk toolbar to appear
    let actions = getVisibleButtons();
    for (let i = 0; i < 6 && actions.length === 0 && selectable.length > 0; i++) {
      await new Promise((r) => setTimeout(r, 80));
      actions = getVisibleButtons();
    }

    const menu = createEl('div', BUNDLE_MENU_CLASS, {
      role: 'menu',
      'data-ic-owned': 'true',
    });

    const fullViewItem = createEl(
      'button',
      'ic-bundle-menu-item',
      { type: 'button', role: 'menuitem' },
      ['Open full view'],
    );
    fullViewItem.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeBundleMenu(true);
      window.location.hash = getBundleFullHash(group.label);
    });
    menu.appendChild(fullViewItem);

    if (actions.length > 0) {
      menu.appendChild(createEl('div', 'ic-bundle-menu-divider', { role: 'separator' }));
      for (const btn of actions) {
        const text =
          btn.getAttribute('data-tooltip') ||
          btn.getAttribute('aria-label') ||
          btn.textContent?.trim() ||
          '';
        if (!text) continue;
        const item = createEl('button', 'ic-bundle-menu-item', { type: 'button', role: 'menuitem' }, [
          text,
        ]);
        item.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          closeBundleMenu(false);
          simulateClick(btn);
        });
        menu.appendChild(item);
      }
    }

    bundleRow.classList.add(BUNDLE_MENU_OPEN_CLASS);
    document.body.appendChild(menu);

    const rect = anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = menu;
    const below = rect.bottom + 4;
    menu.style.left = `${Math.max(8, rect.right - width)}px`;
    menu.style.top = `${
      below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 4) : below
    }px`;
  } catch (err) {
    console.error('[Inbox Classic] openBundleMenu failed:', err);
    throw err;
  }
}

function createBundleRow(
  group: BundleGroup,
  container: HTMLElement,
  onToggleExpand: () => void,
): HTMLTableRowElement {
  const expanded = expandedBundles.has(group.label);

  const iconWrap = createEl(
    'div',
    'ic-bundle-icon',
    { style: `background-color: ${group.color};` },
    [createBundleIcon(group.label)],
  );

  const titleEl = createEl(
    'span',
    group.unreadCount > 0 ? 'ic-bundle-title is-unread' : 'ic-bundle-title',
    { style: `color: ${group.color};` },
    [group.label],
  );

  const countEl = createEl('span', 'ic-bundle-count', {}, [`(${group.rows.length})`]);
  const titleWrap = createEl('div', 'ic-bundle-title-wrap', {}, [titleEl, countEl]);
  const sendersWrap = createEl('div', 'ic-bundle-senders', {}, buildSenderNodes(group.senders));

  const sweepBtn = createEl(
    'button',
    'ic-bundle-action-btn ic-bundle-sweep',
    {
      type: 'button',
      title: 'Mark bundle as done / Archive (pinned emails stay)',
      'aria-label': `Sweep ${group.label} bundle`,
    },
    [createSweepIcon(18)],
  );
  sweepBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    actOnBundleRows(container, group.rows, SELECTORS.archiveButtons);
  });

  const trashBtn = createEl(
    'button',
    'ic-bundle-action-btn ic-bundle-trash',
    {
      type: 'button',
      title: 'Move bundle to Trash (pinned emails stay)',
      'aria-label': `Delete ${group.label} bundle`,
    },
    [createTrashIcon(17)],
  );
  trashBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    actOnBundleRows(container, group.rows, SELECTORS.deleteButtons);
  });

  const openFullBtn = createEl(
    'button',
    'ic-bundle-action-btn ic-bundle-open-full',
    {
      type: 'button',
      title: `More actions for ${group.label}`,
      'aria-label': `More actions for ${group.label}`,
    },
    [createMoreVertIcon(17)],
  );
  openFullBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    void openBundleMenu(tr, openFullBtn, container, group);
  });

  const actions = createEl('div', 'ic-bundle-actions', {}, [trashBtn, sweepBtn, openFullBtn]);
  const inner = createEl('div', 'ic-bundle-inner', {}, [
    iconWrap,
    titleWrap,
    sendersWrap,
    actions,
  ]);

  const td = createEl('td', '', { colspan: '99' }, [inner]);
  const tr = createEl(
    'tr',
    `${BUNDLE_ROW_CLASS}${expanded ? ' is-expanded' : ''}`,
    {
      tabindex: '0',
      role: 'button',
      'aria-expanded': String(expanded),
      'data-ic-owned': 'true',
      [BUNDLE_LABEL_ATTR]: group.label,
      'data-ic-bundle-expanded': String(expanded),
    },
    [td],
  );

  for (const type of ['mousedown', 'mouseup'] as const) {
    tr.addEventListener(type, (e) => e.stopPropagation());
  }

  const toggle = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    if (expandedBundles.has(group.label)) expandedBundles.delete(group.label);
    else expandedBundles.add(group.label);
    onToggleExpand();
  };

  tr.addEventListener('click', toggle);
  tr.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      toggle(e);
    } else if (e.key === 'Escape' && expandedBundles.has(group.label)) {
      e.preventDefault();
      e.stopPropagation();
      expandedBundles.delete(group.label);
      onToggleExpand();
    }
  });

  return tr;
}

export function clearBundles(): void {
  for (const el of document.querySelectorAll(`tr.${BUNDLE_ROW_CLASS}`)) {
    el.remove();
  }
  for (const row of document.querySelectorAll(`tr.zA[${BUNDLED_ATTR}], tr.zA[${BUNDLE_OPEN_MEMBER_ATTR}]`)) {
    row.removeAttribute(BUNDLED_ATTR);
    row.removeAttribute(BUNDLE_OPEN_MEMBER_ATTR);
    row.removeAttribute(BUNDLE_LABEL_ATTR);
  }
}

export function syncBundles(options: ExtensionOptions, onRerun: () => void): void {
  // Always strip previous bundle header rows before re-evaluating cleanly
  for (const el of document.querySelectorAll(`tr.${BUNDLE_ROW_CLASS}`)) {
    el.remove();
  }

  const hash = getViewHash();
  if (!options.emailBundling || !isInboxListHash(hash)) {
    clearBundles();
    return;
  }

  const containers = getVisibleThreadListContainers();
  for (const tbody of containers) {
    const rows = Array.from(tbody.querySelectorAll<HTMLElement>(':scope > tr.zA'));
    if (rows.length === 0) continue;

    // Reset bundling attributes on this tbody's rows first
    for (const row of rows) {
      row.removeAttribute(BUNDLED_ATTR);
      row.removeAttribute(BUNDLE_OPEN_MEMBER_ATTR);
      row.removeAttribute(BUNDLE_LABEL_ATTR);
    }

    // Pass 1: count eligible (non-starred, non-Unbundled) rows per winning bundle label
    const rowBundleAssignment = new Map<HTMLElement, string>();
    const counts = new Map<string, number>();

    for (const row of rows) {
      if (isRowStarred(row)) continue;
      // When opt-in Delivery Windows (bundleQuietHours) is enabled, VIPs & 2FA codes break through immediately
      if (options.bundleQuietHours && !quietHoursBypassed && isInQuietHours() && rowBreaksThroughDeliveryWindow(row)) {
        continue;
      }
      const labels = getRowLabels(row);
      const chosen = pickBundleLabel(labels, options);
      if (!chosen) continue;

      rowBundleAssignment.set(row, chosen);
      counts.set(chosen, (counts.get(chosen) ?? 0) + 1);
    }

    // Pass 2: group rows whose count meets threshold (1 if bundleSingleEmails, else >= 2)
    const groups = new Map<string, BundleGroup>();
    const minCount = options.bundleSingleEmails ? 1 : 2;

    for (const row of rows) {
      const label = rowBundleAssignment.get(row);
      if (!label || (counts.get(label) ?? 0) < minCount) continue;

      const isUnread = row.classList.contains('zE');
      const senderEl = row.querySelector<HTMLElement>('.yW span[email], span[email]');
      const senderName = (senderEl?.getAttribute('name') || senderEl?.textContent || '').trim();

      let group = groups.get(label);
      if (!group) {
        group = {
          label,
          rows: [],
          unreadCount: 0,
          senders: [],
          color: getBundleColor(label, row),
          anchorRow: row,
        };
        groups.set(label, group);
      }

      group.rows.push(row);
      if (isUnread) group.unreadCount++;
      if (senderName) group.senders.push({ name: senderName, unread: isUnread });
    }

    // Pass 3: insert bundle header rows & mark member rows hidden or inline-expanded
    for (const group of groups.values()) {
      const isExpanded = expandedBundles.has(group.label);
      const bundleRow = createBundleRow(group, tbody, onRerun);

      if (options.bundleInToday) {
        const first = tbody.firstElementChild;
        const startsWithToday =
          first !== null &&
          first.classList.contains('ic-date-header') &&
          first.getAttribute('data-ic-date-label') === 'Today';
        tbody.insertBefore(bundleRow, startsWithToday && first ? first.nextElementSibling : tbody.firstChild);
      } else {
        tbody.insertBefore(bundleRow, group.anchorRow);
      }

      const quietHeld =
        options.bundleQuietHours &&
        !quietHoursBypassed &&
        isInQuietHours() &&
        !isExpanded &&
        QUIET_CATEGORIES.has(group.label);
      if (quietHeld) {
        bundleRow.setAttribute('data-ic-quiet-hidden', 'true');
      }

      let insertAfter: Element = bundleRow;
      for (const member of group.rows) {
        member.setAttribute(BUNDLE_LABEL_ATTR, group.label);
        if (isExpanded) {
          member.setAttribute(BUNDLE_OPEN_MEMBER_ATTR, 'true');
          // Preserve any inline-expanded email card directly beneath its parent row
          if (insertAfter.nextElementSibling?.classList.contains('ic-inline-card-row')) {
            insertAfter = insertAfter.nextElementSibling;
          }
          // Keep expanded members grouped cleanly right beneath the bundle header
          if (insertAfter.nextElementSibling !== member) {
            tbody.insertBefore(member, insertAfter.nextElementSibling);
          }
          insertAfter = member;
        } else {
          member.setAttribute(BUNDLED_ATTR, 'true');
        }
      }
    }

    tbody.querySelectorAll('.ic-quiet-hours-row').forEach((el) => el.remove());
    const quietCount = tbody.querySelectorAll('tr.ic-bundle-row[data-ic-quiet-hidden="true"]').length;
    if (quietCount > 0) {
      const showBtn = createEl('button', 'ic-quiet-show-btn', { type: 'button' }, ['Peek now']);
      showBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        quietHoursBypassed = true;
        onRerun();
      });
      const pill = createEl('div', 'ic-quiet-hours-pill', {}, [
        `Delivery Window: ${quietCount} ${quietCount === 1 ? 'bundle' : 'bundles'} arriving at 5:00 PM (VIPs & 2FA bypass) · `,
        showBtn,
      ]);
      const quietRow = createEl('tr', 'ic-quiet-hours-row', { 'data-ic-owned': 'true' }, [
        createEl('td', '', { colspan: '99' }, [pill]),
      ]);
      tbody.appendChild(quietRow);
    }
  }
}

export function getTravelLabelNames(): string[] {
  const names: string[] = [];
  for (const link of queryAllFirst(SELECTORS.sidebarLabelLinks)) {
    const href = link.getAttribute('href') ?? '';
    const idx = href.indexOf('#label/');
    if (idx === -1) continue;
    try {
      const decoded = decodeURIComponent(href.slice(idx + '#label/'.length).replace(/\+/g, ' '));
      if (decoded && TRAVEL_WORD_RE.test(decoded)) names.push(decoded);
    } catch {
      // Ignore malformed label URI
    }
  }
  return names;
}

export function requestSmartCategories(options: ExtensionOptions): void {
  const categories: string[] = [];
  if (options.emailBundling) {
    for (const [name, key] of Object.entries(SMART_CATEGORIES)) {
      if (isLabelBundled(name, options)) categories.push(key);
    }
  }

  const queries: Record<string, string> = {};
  if (categories.includes('travel')) {
    const travelLabels = getTravelLabelNames();
    if (travelLabels.length > 0) {
      queries.travel = `{category:travel ${travelLabels.map((l) => `label:${l.replace(/[/\\& ]/g, '-')}`).join(' ')}}`;
    }
  }

  const key = `${categories.join(',')}|${JSON.stringify(queries)}`;
  if (key === lastWantedKey) return;
  lastWantedKey = key;

  if (categories.length === 0) {
    categoryThreadMap = new Map();
  }

  window.postMessage(
    { source: BRIDGE_SOURCE, type: 'want', categories, queries },
    window.location.origin,
  );
}

export function bindBundleBridge(onUpdate: () => void): void {
  if (bridgeListenerBound) return;
  bridgeListenerBound = true;

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.source !== BRIDGE_SOURCE) return;
    if (e.data.type !== 'threads' || !e.data.threads) return;

    const incoming = e.data.threads as Record<string, unknown>;
    const next = new Map<string, 'Travel' | 'Purchases' | 'Finance'>();

    for (const [name, key] of Object.entries(SMART_CATEGORIES) as Array<
      ['Travel' | 'Purchases' | 'Finance', string]
    >) {
      const ids = Array.isArray(incoming[key]) ? incoming[key] : [];
      for (const id of ids.slice(0, 500)) {
        if (typeof id === 'string' && /^[0-9a-f]{1,32}$/.test(id) && !next.has(id)) {
          next.set(id, name);
        }
      }
    }

    const changed =
      next.size !== categoryThreadMap.size ||
      Array.from(next.entries()).some(([id, cat]) => categoryThreadMap.get(id) !== cat);
    if (!changed) return;

    categoryThreadMap = next;
    onUpdate();
  });
}

/**
 * Allows dragging an email row onto Social / Updates / Forums / Promotions in the left menu
 * to recategorize it without archiving it out of the inbox.
 */
export function bindCategoryDrops(): void {
  if (categoryDropBound) return;
  categoryDropBound = true;

  const DROPPABLE = new Set(['Social', 'Updates', 'Forums', 'Promotions']);
  let dragStart: { row: HTMLElement; x: number; y: number } | null = null;

  window.addEventListener(
    'pointerdown',
    (e) => {
      dragStart = null;
      if (e.button !== 0 || !e.isTrusted) return;
      const row = (e.target as Element | null)?.closest<HTMLElement>('tr.zA');
      if (!row || row.classList.contains(BUNDLE_ROW_CLASS)) return;
      dragStart = { row, x: e.clientX, y: e.clientY };
    },
    true,
  );

  window.addEventListener(
    'pointerup',
    (e) => {
      if (!dragStart || !e.isTrusted) return;
      const start = dragStart;
      dragStart = null;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;

      const target = (e.target as Element | null)?.closest<HTMLElement>('.TO[data-tooltip]');
      const category = target?.getAttribute('data-tooltip');
      if (!category || !DROPPABLE.has(category)) return;

      e.stopImmediatePropagation();
      e.preventDefault();

      // Cancel Gmail's archive-on-drop by replaying pointerup over the starting row
      start.row.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          clientX: start.x,
          clientY: start.y,
          button: 0,
        }),
      );

      // Select row & open Gmail's Labels toolbar menu to apply category in-place
      const list = start.row.parentElement;
      if (!list) return;
      selectExactBundleRows(list, [start.row]);
      const labelsBtn = firstVisible(document.querySelectorAll('.G-atb [aria-label="Labels"]'));
      if (!labelsBtn) return;
      simulateClick(labelsBtn);

      setTimeout(() => {
        const menu = firstVisible(document.querySelectorAll('.J-M[role="menu"]'));
        const item = menu
          ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')).find(
              (el) => el.textContent?.trim() === category,
            )
          : null;
        if (item && item.getAttribute('aria-checked') !== 'true') {
          simulateClick(item);
        }
      }, 140);
    },
    true,
  );
}
