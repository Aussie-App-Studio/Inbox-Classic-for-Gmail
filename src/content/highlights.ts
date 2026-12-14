import { createEl } from './dom';
import { getVisibleThreadListContainers } from './selectors';
import { showToast } from './toast';

export interface HighlightChip {
  kind: 'code' | 'order' | 'flight' | 'meeting';
  label: string;
  value: string;
  href?: string;
}

const HIGHLIGHTS_DONE_ATTR = 'data-ic-highlights-done';
const HIGHLIGHT_STRIP_CLASS = 'ic-highlight-strip';

const CODE_RE =
  /(?:verification|security|login|sign[- ]?in|one[- ]?time|pass|otp|confirm(?:ation)?)\s*(?:code|pin)?\s*(?:is|:|#)?\s*\b(\d{4,8})\b/gi;
const ORDER_RE =
  /(?:order|tracking|booking|invoice)\s*(?:#|no\.?|number|id|ref)?\s*[:#-]\s*([A-Z0-9][A-Z0-9-]{4,16})/gi;
const FLIGHT_RE = /\bflight\s+([A-Z]{2}\s?\d{2,4})\b/gi;
const MEET_RE = /https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}\b/gi;
const ZOOM_RE = /https:\/\/[a-z0-9.-]*zoom\.us\/j\/\d+[^\s"'<>]*/gi;
const TEAMS_RE = /https:\/\/teams\.microsoft\.com\/l\/meetup-join\/[^\s"'<>]+/gi;

/**
 * Extracts structured Google Inbox-style highlights (2FA codes, order/booking refs, flights)
 * from visible email subject/snippet text.
 */
export function extractHighlights(text: string): HighlightChip[] {
  if (!text) return [];

  const chips: HighlightChip[] = [];
  const seen = new Set<string>();

  const pushUnique = (chip: HighlightChip): void => {
    const norm = chip.value.trim();
    if (!norm || seen.has(norm) || chips.length >= 2) return;
    seen.add(norm);
    chips.push({ ...chip, value: norm });
  };

  for (const m of text.matchAll(CODE_RE)) {
    const val = m[1];
    if (val) pushUnique({ kind: 'code', label: `Code: ${val}`, value: val });
  }

  for (const m of text.matchAll(ORDER_RE)) {
    const val = m[1];
    if (val) pushUnique({ kind: 'order', label: `Ref: ${val}`, value: val });
  }

  for (const m of text.matchAll(FLIGHT_RE)) {
    const val = m[1]?.replace(/\s+/g, ' ').toUpperCase();
    if (val) pushUnique({ kind: 'flight', label: `Flight ${val}`, value: val });
  }

  for (const m of text.matchAll(MEET_RE)) {
    const href = m[0];
    if (href) pushUnique({ kind: 'meeting', label: 'Join Meet', value: href, href });
  }

  for (const m of text.matchAll(ZOOM_RE)) {
    const href = m[0];
    if (href) pushUnique({ kind: 'meeting', label: 'Join Zoom', value: href, href });
  }

  for (const m of text.matchAll(TEAMS_RE)) {
    const href = m[0];
    if (href) pushUnique({ kind: 'meeting', label: 'Join Teams', value: href, href });
  }

  return chips;
}

function handleChipClick(chip: HighlightChip): void {
  if (chip.href) {
    window.open(chip.href, '_blank', 'noopener,noreferrer');
    showToast(`Opening ${chip.label}`);
    return;
  }
  try {
    void navigator.clipboard?.writeText(chip.value);
  } catch {
    // Ignore clipboard restrictions in non-focused contexts
  }
  showToast(`Copied ${chip.value}`);
}

/**
 * Injects clickable one-click Highlight chips onto matching email rows.
 */
export function syncHighlights(): void {
  const containers = getVisibleThreadListContainers();
  for (const tbody of containers) {
    const rows = tbody.querySelectorAll<HTMLElement>(`:scope > tr.zA:not([${HIGHLIGHTS_DONE_ATTR}])`);
    for (const row of rows) {
      row.setAttribute(HIGHLIGHTS_DONE_ATTR, 'true');

      const subjectText = row.querySelector('.y6')?.textContent ?? '';
      const snippetText = row.querySelector('.y2')?.textContent ?? '';
      const chips = extractHighlights(`${subjectText} ${snippetText}`);
      if (chips.length === 0) continue;

      const host = row.querySelector<HTMLElement>('td.a4W .xT') ?? row.querySelector<HTMLElement>('td.a4W');
      if (!host || host.querySelector(`.${HIGHLIGHT_STRIP_CLASS}`)) continue;

      const strip = createEl('div', HIGHLIGHT_STRIP_CLASS, { 'data-ic-owned': 'true' });
      for (const chip of chips) {
        const btn = createEl(
          'button',
          `ic-highlight-chip ic-highlight-${chip.kind}`,
          {
            type: 'button',
            title: chip.href ? `Open ${chip.href}` : `Click to copy ${chip.value}`,
            'data-ic-highlight-value': chip.value,
          },
          [chip.label],
        );
        for (const type of ['mousedown', 'mouseup'] as const) {
          btn.addEventListener(type, (e) => e.stopPropagation());
        }
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          handleChipClick(chip);
        });
        strip.appendChild(btn);
      }

      host.appendChild(strip);
    }
  }
}
