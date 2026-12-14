import type { ExtensionOptions } from '../shared/types';
import { createEl, simulateClick } from './dom';
import { createSweepIcon, createTrashIcon } from './icons';
import { showToast } from './toast';
import {
  firstVisible,
  getVisibleThreadListContainers,
  queryAllFirst,
  queryFirst,
  SELECTORS,
} from './selectors';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const DATE_LABELS = {
  PINNED: 'Pinned',
  TODAY: 'Today',
  YESTERDAY: 'Yesterday',
  THIS_WEEK: 'This week',
  THIS_MONTH: 'This month',
  LAST_YEAR: 'Last year',
} as const;

const DATE_HEADER_CLASS = 'ic-date-header';

export function parseRowDate(rawTitle: string | null | undefined): Date | null {
  if (!rawTitle) return null;
  const trimmed = rawTitle.trim();
  if (!trimmed) return null;

  // Gmail often uses "Sun, Dec 13, 2026, 4:15 PM" or "Dec 13, 2026, 4:15 PM"
  const direct = new Date(trimmed);
  if (!Number.isNaN(direct.getTime())) return direct;

  // Fallback for "Sun, Dec 13, 2026 at 4:15 PM"
  const normalized = trimmed.replace(/\sat\s/i, ', ');
  const retry = new Date(normalized);
  if (!Number.isNaN(retry.getTime())) return retry;

  return null;
}

export function buildDateLabel(date: Date | null, now = new Date()): string | null {
  if (!date || Number.isNaN(date.getTime())) return null;

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const rowStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysAgo = Math.round((todayStart.getTime() - rowStart.getTime()) / 86_400_000);

  if (daysAgo <= 0) return DATE_LABELS.TODAY;
  if (daysAgo === 1) return DATE_LABELS.YESTERDAY;
  if (daysAgo > 1 && daysAgo <= now.getDay()) return DATE_LABELS.THIS_WEEK;

  if (now.getFullYear() === date.getFullYear()) {
    if (now.getMonth() === date.getMonth()) return DATE_LABELS.THIS_MONTH;
    return MONTHS[date.getMonth()];
  }

  if (now.getFullYear() - 1 === date.getFullYear()) {
    return DATE_LABELS.LAST_YEAR;
  }

  return String(date.getFullYear());
}

export function isRowStarred(row: Element): boolean {
  const star = queryFirst(SELECTORS.rowStarButton, row);
  if (!star) return false;
  if (star.classList.contains('aXw')) return false;
  const aria = star.getAttribute('aria-label') ?? '';
  if (/^not starred$/i.test(aria.trim())) return false;
  if (star.getAttribute('aria-checked') === 'true') return true;
  if (star.classList.contains('T-KT-Jp')) return true;
  return aria.length > 0 && !/not starred/i.test(aria);
}

export function isRowSnoozed(row: Element, rowDate: Date | null, newerDateBelow: Date | null): boolean {
  const snoozeNode = queryFirst(SELECTORS.rowSnoozedLabel, row);
  if (snoozeNode && snoozeNode.textContent?.trim()) return true;
  return newerDateBelow !== null && rowDate !== null && rowDate.getTime() < newerDateBelow.getTime();
}

export function getDateGroupRows(headerRow: HTMLElement): HTMLElement[] {
  const rows: HTMLElement[] = [];
  for (let el = headerRow.nextElementSibling; el; el = el.nextElementSibling) {
    if (el.classList.contains(DATE_HEADER_CLASS)) break;
    if (el instanceof HTMLElement && el.matches('tr.zA')) {
      rows.push(el);
    }
  }
  return rows;
}

function selectExactRows(listContainer: Element, targetRows: HTMLElement[]): void {
  const wanted = new Set(targetRows);
  for (const selected of listContainer.querySelectorAll<HTMLElement>('tr.zA.x7')) {
    if (!wanted.has(selected)) {
      const box = queryFirst(SELECTORS.rowCheckbox, selected);
      if (box) simulateClick(box);
    }
  }
  for (const row of targetRows) {
    if (!row.classList.contains('x7')) {
      const box = queryFirst(SELECTORS.rowCheckbox, row);
      if (box) simulateClick(box);
    }
  }
}

function actOnUnpinnedGroup(
  headerRow: HTMLElement,
  toolbarSelectors: readonly string[],
  actionLabel: 'done' | 'trash',
): void {
  const container = headerRow.parentElement;
  if (!container) return;

  const candidates = getDateGroupRows(headerRow).filter(
    (row) => !isRowStarred(row) && queryFirst(SELECTORS.rowCheckbox, row) !== null,
  );
  if (candidates.length === 0) return;

  selectExactRows(container, candidates);

  const toolbarBtn = firstVisible(queryAllFirst(toolbarSelectors));
  if (toolbarBtn) {
    simulateClick(toolbarBtn);
    const n = candidates.length;
    showToast(
      actionLabel === 'done'
        ? `Marked ${n} ${n === 1 ? 'email' : 'emails'} as done`
        : `Moved ${n} ${n === 1 ? 'email' : 'emails'} to Trash`,
    );
  } else {
    // Fallback: don't leave rows selected if toolbar didn't appear
    selectExactRows(container, []);
  }
}

function createDateHeaderRow(label: string): HTMLTableRowElement {
  const sweepBtn = createEl(
    'button',
    'ic-group-btn ic-sweep-btn',
    {
      type: 'button',
      title: 'Mark all as done / Archive (pinned emails stay)',
      'aria-label': `Mark all in ${label} as done`,
    },
    [createSweepIcon(22)],
  );

  const trashBtn = createEl(
    'button',
    'ic-group-btn ic-trash-btn',
    {
      type: 'button',
      title: 'Move all to Trash (pinned emails stay)',
      'aria-label': `Delete all in ${label}`,
    },
    [createTrashIcon(20)],
  );

  const labelEl = createEl('span', 'ic-date-label', {}, [label]);
  const actionsEl = createEl('div', 'ic-date-actions', {}, [trashBtn, sweepBtn]);
  const inner = createEl('div', 'ic-date-header-inner', {}, [labelEl, actionsEl]);
  const td = createEl('td', '', { colspan: '99' }, [inner]);
  const tr = createEl(
    'tr',
    label === DATE_LABELS.PINNED ? `${DATE_HEADER_CLASS} ic-date-header-pinned` : DATE_HEADER_CLASS,
    {
      'data-ic-owned': 'true',
      'data-ic-date-label': label,
    },
    [td],
  );

  for (const type of ['mousedown', 'mouseup'] as const) {
    tr.addEventListener(type, (e) => e.stopPropagation());
  }

  sweepBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    actOnUnpinnedGroup(tr, SELECTORS.archiveButtons, 'done');
  });

  trashBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    actOnUnpinnedGroup(tr, SELECTORS.deleteButtons, 'trash');
  });

  return tr;
}

export function clearDateHeaders(): void {
  for (const header of document.querySelectorAll(`tr.${DATE_HEADER_CLASS}`)) {
    header.remove();
  }
}

export function syncDateGroups(options: ExtensionOptions, now = new Date()): void {
  if (!options.dateGrouping) {
    clearDateHeaders();
    return;
  }

  const containers = getVisibleThreadListContainers();
  for (const tbody of containers) {
    const rows = Array.from(
      tbody.querySelectorAll<HTMLElement>(
        ':scope > tr.zA:not([data-ic-bundled="true"]):not([data-ic-bundle-member-open="true"])',
      ),
    );
    if (rows.length === 0) continue;

    // Pass 1 (bottom-to-top): determine dates & snoozed status cleanly within this tbody
    const dates: Array<Date | null> = new Array(rows.length).fill(null);
    const snoozed: boolean[] = new Array(rows.length).fill(false);
    let prevNonSnoozedDate: Date | null = null;

    for (let i = rows.length - 1; i >= 0; i--) {
      const dateSpan = queryFirst(SELECTORS.rowDateSpan, rows[i]);
      const parsed = parseRowDate(dateSpan?.getAttribute('title'));
      dates[i] = parsed;
      const isSnooze = isRowSnoozed(rows[i], parsed, prevNonSnoozedDate);
      snoozed[i] = isSnooze;
      if (!isSnooze && parsed) {
        prevNonSnoozedDate = parsed;
      }
    }

    // Pass 2 (top-to-bottom): place/update date headers without redundant DOM churn
    let lastLabel: string | null = null;
    let inLeadingPinned = true;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.isConnected) continue;

      const starred = isRowStarred(row);
      if (!starred) inLeadingPinned = false;
      let label = inLeadingPinned && starred ? DATE_LABELS.PINNED : buildDateLabel(dates[i], now);
      if (snoozed[i] && label !== DATE_LABELS.PINNED) {
        label = lastLabel ?? DATE_LABELS.TODAY;
      }
      if (!label) continue;

      const prev = row.previousElementSibling;
      if (label !== lastLabel) {
        if (prev?.classList.contains(DATE_HEADER_CLASS)) {
          if (prev.getAttribute('data-ic-date-label') !== label) {
            prev.remove();
            tbody.insertBefore(createDateHeaderRow(label), row);
          }
        } else {
          tbody.insertBefore(createDateHeaderRow(label), row);
        }
        lastLabel = label;
      } else if (prev?.classList.contains(DATE_HEADER_CLASS)) {
        prev.remove();
      }
    }

    // Remove any orphaned consecutive or trailing date headers in this tbody
    const headers = Array.from(tbody.querySelectorAll<HTMLElement>(`:scope > tr.${DATE_HEADER_CLASS}`));
    for (const h of headers) {
      const next = h.nextElementSibling;
      if (!next || next.classList.contains(DATE_HEADER_CLASS)) {
        h.remove();
      }
    }
  }
}
