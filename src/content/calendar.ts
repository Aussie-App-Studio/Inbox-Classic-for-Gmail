import { createEl } from './dom';
import { getVisibleThreadListContainers } from './selectors';

const CALENDAR_CARD_CLASS = 'ic-calendar-card';
const CALENDAR_ROW_ATTR = 'data-ic-calendar';

export function isCalendarInviteRow(row: Element): boolean {
  const rsvpBtn = row.querySelector<HTMLElement>('.aKS .aJ6');
  return Boolean(rsvpBtn && rsvpBtn.textContent?.trim() === 'RSVP');
}

export function parseCalendarEventDetails(rawSubject: string): { title: string; time: string } {
  const match = rawSubject.match(/[^:]*:\s*([^@]+)@(.+)/);
  if (match) {
    return { title: match[1].trim(), time: match[2].trim() };
  }
  return { title: rawSubject.trim() || 'Calendar Event', time: '' };
}

function attachCalendarCard(row: HTMLElement): void {
  if (row.querySelector(`.${CALENDAR_CARD_CLASS}`)) return;

  const subjectContainer = row.querySelector<HTMLElement>('.a4W');
  if (!subjectContainer) return;

  const titleNode = row.querySelector<HTMLElement>('.bqe, .bog');
  const { title, time } = parseCalendarEventDetails(titleNode?.textContent ?? '');

  const iconEl = createEl('span', 'ic-calendar-badge', { 'aria-hidden': 'true' }, ['📅']);
  const titleEl = createEl('span', 'ic-calendar-title', {}, [title]);
  const timeEl = createEl('span', 'ic-calendar-time', {}, [time]);
  const bodyEl = createEl('div', 'ic-calendar-body', {}, [titleEl, ...(time ? [timeEl] : [])]);

  // Move Gmail's native RSVP button into our card so click handlers remain intact
  const action = row.querySelector<HTMLElement>('.aKS');
  const card = createEl(
    'div',
    CALENDAR_CARD_CLASS,
    { 'data-ic-owned': 'true', role: 'region', 'aria-label': `Calendar event: ${title}` },
    [iconEl, bodyEl, ...(action ? [action] : [])],
  );

  subjectContainer.appendChild(card);
  row.setAttribute(CALENDAR_ROW_ATTR, 'true');
}

export function syncCalendarCards(): void {
  const containers = getVisibleThreadListContainers();
  for (const tbody of containers) {
    for (const row of tbody.querySelectorAll<HTMLElement>(':scope > tr.zA')) {
      if (!row.hasAttribute(CALENDAR_ROW_ATTR) && isCalendarInviteRow(row)) {
        attachCalendarCard(row);
      }
    }
  }
}
