import { createEl, pickPrimaryParticipant } from './dom';
import { extractHighlights } from './highlights';
import { toggleInlineCardForRow } from './inline-card';
import { getViewHash, isInboxListHash } from './routing';
import { getVisibleThreadListContainers } from './selectors';
import { getRowLegacyThreadId } from './thread-preview';
import { showToast } from './toast';

export interface NowShelfItem {
  id: string;
  kind: 'code' | 'meeting' | 'delivery' | 'flight' | 'bill';
  icon: string;
  title: string;
  subtitle: string;
  actionValue?: string;
  href?: string;
  row: HTMLElement;
}

const SHELF_ROW_CLASS = 'ic-now-shelf-row';
const DELIVERY_RE =
  /\b(out for delivery|arriving today|delivered today|delivery today|expected today|package.*today)\b/i;
const BILL_RE =
  /\b(bill due|invoice due|payment due|due (?:today|tomorrow|soon|in \d+ days)|statement ready)\b/i;

const dismissedIds = new Set<string>();

export function clearDismissedNowItems(): void {
  dismissedIds.clear();
}

export function extractNowShelfItems(rows: HTMLElement[]): NowShelfItem[] {
  const items: NowShelfItem[] = [];
  const seenKeys = new Set<string>();

  for (const row of rows) {
    if (items.length >= 4) break;
    const legacyId = getRowLegacyThreadId(row) ?? `row-${items.length}`;
    if (dismissedIds.has(legacyId)) continue;

    const subject = row.querySelector('.y6')?.textContent?.trim() ?? '';
    const snippet = row.querySelector('.y2')?.textContent?.trim() ?? '';
    const sender = pickPrimaryParticipant(row).name || 'Gmail';
    const text = `${subject} ${snippet}`;
    const highlights = extractHighlights(text);

    // 1. 2FA / Verification Code
    const codeChip = highlights.find((h) => h.kind === 'code');
    if (codeChip) {
      const key = `code:${codeChip.value}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        items.push({
          id: legacyId,
          kind: 'code',
          icon: '🔐',
          title: `Code ${codeChip.value}`,
          subtitle: `${sender} · Click to copy`,
          actionValue: codeChip.value,
          row,
        });
        continue;
      }
    }

    // 2. Live Meeting Link
    const meetChip = highlights.find((h) => h.kind === 'meeting' && h.href);
    if (meetChip?.href) {
      const key = `meet:${meetChip.href}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        items.push({
          id: legacyId,
          kind: 'meeting',
          icon: '🎥',
          title: meetChip.label,
          subtitle: subject || sender,
          href: meetChip.href,
          row,
        });
        continue;
      }
    }

    // 3. Flight
    const flightChip = highlights.find((h) => h.kind === 'flight');
    if (flightChip) {
      const key = `flight:${flightChip.value}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        items.push({
          id: legacyId,
          kind: 'flight',
          icon: '✈️',
          title: flightChip.label,
          subtitle: subject || sender,
          row,
        });
        continue;
      }
    }

    // 4. Package arriving today
    if (DELIVERY_RE.test(text)) {
      const key = `delivery:${legacyId}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        items.push({
          id: legacyId,
          kind: 'delivery',
          icon: '📦',
          title: 'Arriving today',
          subtitle: `${sender} · ${subject}`.slice(0, 56),
          row,
        });
        continue;
      }
    }

    // 5. Upcoming Bill / Invoice due
    if (BILL_RE.test(text)) {
      const key = `bill:${legacyId}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        items.push({
          id: legacyId,
          kind: 'bill',
          icon: '💳',
          title: 'Bill due',
          subtitle: `${sender} · ${subject}`.slice(0, 56),
          row,
        });
      }
    }
  }

  return items;
}

export function syncNowShelf(onMutate?: () => void): void {
  const containers = getVisibleThreadListContainers();
  if (containers.length === 0) return;

  for (const tbody of containers) {
    tbody.querySelectorAll(`.${SHELF_ROW_CLASS}`).forEach((el) => el.remove());
  }

  if (!isInboxListHash(getViewHash())) return;

  const firstTbody = containers[0];
  if (!firstTbody) return;

  const rows = Array.from(
    firstTbody.querySelectorAll<HTMLElement>(':scope > tr.zA:not(.ic-bundle-row):not(.ic-row-clearing)'),
  );
  const items = extractNowShelfItems(rows);
  if (items.length === 0) return;

  const cards = items.map((item) => {
    const mainBtn = createEl(
      'button',
      'ic-now-card-main',
      { type: 'button', title: item.subtitle },
      [
        createEl('span', 'ic-now-card-icon', { 'aria-hidden': 'true' }, [item.icon]),
        createEl('span', 'ic-now-card-text', {}, [
          createEl('span', 'ic-now-card-title', {}, [item.title]),
          createEl('span', 'ic-now-card-sub', {}, [item.subtitle]),
        ]),
      ],
    );
    mainBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (item.kind === 'code' && item.actionValue) {
        try {
          void navigator.clipboard?.writeText(item.actionValue);
        } catch {
          // Ignore clipboard error
        }
        showToast(`Copied code ${item.actionValue}`);
        return;
      }
      if (item.href) {
        window.open(item.href, '_blank', 'noopener,noreferrer');
        showToast(`Opening ${item.title}`);
        return;
      }
      if (item.row.isConnected) {
        item.row.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        toggleInlineCardForRow(item.row);
      }
    });

    const dismissBtn = createEl(
      'button',
      'ic-now-card-dismiss',
      { type: 'button', title: 'Dismiss from Live Now shelf', 'aria-label': 'Dismiss' },
      ['✕'],
    );
    dismissBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dismissedIds.add(item.id);
      syncNowShelf(onMutate);
      onMutate?.();
    });

    return createEl('div', `ic-now-card ic-now-kind-${item.kind}`, {}, [mainBtn, dismissBtn]);
  });

  const shelf = createEl(
    'div',
    'ic-now-shelf',
    { role: 'region', 'aria-label': 'Live Now highlights' },
    [createEl('span', 'ic-now-shelf-label', {}, ['NOW']), ...cards],
  );

  const tr = createEl('tr', SHELF_ROW_CLASS, { 'data-ic-owned': 'true' }, [
    createEl('td', '', { colspan: '99' }, [shelf]),
  ]);
  for (const type of ['mousedown', 'mouseup'] as const) {
    tr.addEventListener(type, (e) => e.stopPropagation());
  }
  firstTbody.prepend(tr);
}
