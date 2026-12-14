import { createEl } from './dom';
import { createTravelIcon } from './icons';
import { toggleInlineCardForRow } from './inline-card';
import { getViewHash, parseGmailRoute } from './routing';
import { getVisibleThreadListContainers } from './selectors';
import { getRowLegacyThreadId } from './thread-preview';

export interface TripThreadItem {
  legacyId: string | null;
  subject: string;
  flights: string[];
  row: HTMLElement;
}

export interface TripSummary {
  items: TripThreadItem[];
  flights: string[];
}

const TRIP_CARD_CLASS = 'ic-trip-card-row';
const ORDER_CARD_CLASS = 'ic-order-card-row';
const FLIGHT_RE = /\b([A-Z]{2}\s?\d{2,4})\b/g;
const TRAVEL_SIGNAL_RE =
  /\b(flight|boarding pass|itinerary|hotel|check-?in|reservation|booking|airline|e-?ticket|car rental)\b/i;
const ORDER_SIGNAL_RE =
  /\b(order\s+(?:confirmed|#|number|placed|shipped)|out for delivery|shipped|tracking\s+(?:number|#)|package|parcel|dispatched|delivered)\b/i;
const ORDER_NUM_RE = /\b(?:order|tracking)\s*(?:#|no\.?|number)?\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{4,16})\b/gi;

export interface OrderStorySummary {
  items: Array<{ legacyId: string | null; subject: string; row: HTMLElement }>;
  refs: string[];
}

export function extractOrderStorySummary(rows: HTMLElement[]): OrderStorySummary | null {
  const items: Array<{ legacyId: string | null; subject: string; row: HTMLElement }> = [];
  const refs = new Set<string>();

  for (const row of rows) {
    const subject = row.querySelector('.y6')?.textContent?.trim() ?? '';
    const snippet = row.querySelector('.y2')?.textContent?.trim() ?? '';
    const text = `${subject} ${snippet}`;
    if (!ORDER_SIGNAL_RE.test(text)) continue;

    for (const m of text.matchAll(ORDER_NUM_RE)) {
      const code = m[1]?.trim();
      if (code && !refs.has(code)) refs.add(code);
    }

    items.push({
      legacyId: getRowLegacyThreadId(row),
      subject: subject || '(Order update)',
      row,
    });
  }

  if (items.length < 2) return null;
  return { items, refs: Array.from(refs).slice(0, 3) };
}

export function extractTripSummary(rows: HTMLElement[]): TripSummary | null {
  const items: TripThreadItem[] = [];
  const allFlights = new Set<string>();

  for (const row of rows) {
    const subject = row.querySelector('.y6')?.textContent?.trim() ?? '';
    const snippet = row.querySelector('.y2')?.textContent?.trim() ?? '';
    const text = `${subject} ${snippet}`;
    if (!TRAVEL_SIGNAL_RE.test(text)) continue;

    const flights: string[] = [];
    for (const m of text.matchAll(FLIGHT_RE)) {
      const code = m[1]?.replace(/\s+/g, ' ').toUpperCase();
      if (code && !allFlights.has(code)) {
        allFlights.add(code);
        flights.push(code);
      }
    }

    items.push({
      legacyId: getRowLegacyThreadId(row),
      subject: subject || '(Travel update)',
      flights,
      row,
    });
  }

  if (items.length < 2) return null;
  return { items, flights: Array.from(allFlights).slice(0, 4) };
}

export function syncTrips(): void {
  const route = parseGmailRoute(getViewHash());
  const containers = getVisibleThreadListContainers();
  if (containers.length === 0) return;

  for (const tbody of containers) {
    tbody.querySelectorAll(`.${TRIP_CARD_CLASS}, .${ORDER_CARD_CLASS}`).forEach((el) => el.remove());

    const rows = Array.from(
      tbody.querySelectorAll<HTMLElement>(':scope > tr.zA:not([data-ic-bundled="true"])'),
    );

    // Smart Story: Active Orders (on #inbox or #purchases)
    if (route.viewId === 'purchases' || route.viewId === 'inbox') {
      const orderSummary = extractOrderStorySummary(rows);
      if (orderSummary) {
        const orderSub =
          orderSummary.refs.length > 0
            ? `${orderSummary.items.length} order updates · Refs ${orderSummary.refs.join(', ')}`
            : `${orderSummary.items.length} shipping & order updates grouped`;

        const orderChips = orderSummary.items.slice(0, 4).map((item) => {
          const btn = createEl('button', 'ic-trip-chip', { type: 'button' }, [item.subject]);
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (item.row.isConnected) {
              item.row.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
              toggleInlineCardForRow(item.row);
            } else if (item.legacyId) {
              window.location.hash = `#inbox/${item.legacyId}`;
            }
          });
          return btn;
        });

        const orderCard = createEl('div', 'ic-trip-card', {}, [
          createEl('div', 'ic-trip-icon', { 'aria-hidden': 'true' }, ['📦']),
          createEl('div', 'ic-trip-body', {}, [
            createEl('div', 'ic-trip-title', {}, ['Active Orders']),
            createEl('div', 'ic-trip-sub', {}, [orderSub]),
            createEl('div', 'ic-trip-chips', {}, orderChips),
          ]),
        ]);

        const orderTr = createEl('tr', `${TRIP_CARD_CLASS} ${ORDER_CARD_CLASS}`, { 'data-ic-owned': 'true' }, [
          createEl('td', '', { colspan: '99' }, [orderCard]),
        ]);
        tbody.prepend(orderTr);
      }
    }

    if (route.viewId !== 'travel' && route.viewId !== 'inbox') continue;

    const summary = extractTripSummary(rows);
    if (!summary) continue;

    const subtitle =
      summary.flights.length > 0
        ? `${summary.items.length} confirmations · Flights ${summary.flights.join(', ')}`
        : `${summary.items.length} travel confirmations grouped`;

    const chips = summary.items.slice(0, 4).map((item) => {
      const btn = createEl('button', 'ic-trip-chip', { type: 'button' }, [item.subject]);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (item.row.isConnected) {
          item.row.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
          toggleInlineCardForRow(item.row);
        } else if (item.legacyId) {
          window.location.hash = `#inbox/${item.legacyId}`;
        }
      });
      return btn;
    });

    const card = createEl('div', 'ic-trip-card', {}, [
      createEl('div', 'ic-trip-icon', {}, [createTravelIcon(20)]),
      createEl('div', 'ic-trip-body', {}, [
        createEl('div', 'ic-trip-title', {}, ['Upcoming Trip']),
        createEl('div', 'ic-trip-sub', {}, [subtitle]),
        createEl('div', 'ic-trip-chips', {}, chips),
      ]),
    ]);

    const tr = createEl('tr', TRIP_CARD_CLASS, { 'data-ic-owned': 'true' }, [
      createEl('td', '', { colspan: '99' }, [card]),
    ]);
    tbody.prepend(tr);
  }
}
