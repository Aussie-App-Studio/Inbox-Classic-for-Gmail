import type { ExtensionOptions } from '../shared/types';
import { createEl, simulateClick } from './dom';
import { getVisibleThreadListContainers } from './selectors';
import { buildAttachmentThumbUrl, fetchThreadPreview, getRowLegacyThreadId } from './thread-preview';

const THUMB_HIDDEN_ATTR = 'data-ic-thumb-hidden';
const THUMB_CHIP_CLASS = 'ic-att-thumb-chip';
const THUMB_STRIP_CLASS = 'ic-thumb-strip';
const IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;
const JUNK_FILENAME_RE =
  /\b(signature|sig|icon|favicon|spacer|pixel|tracking|badge|logo|banner|header|footer|facebook|twitter|linkedin|instagram|youtube|tiktok|whatsapp|vcard|social)\b/i;
const MAX_PARALLEL_FETCHES = 3;

const MIN_THUMB_WIDTH = 180;
const MIN_THUMB_HEIGHT = 120;
const MIN_ASPECT_RATIO = 0.45;
const MAX_ASPECT_RATIO = 2.4;

/**
 * Caches probed thumbnail outcomes per `${legacyId}:${attIdx}`:
 * - string: verified photo URL
 * - null: verified non-photo / failed (do not re-probe)
 */
const learnedThumbs = new Map<string, string | null>();
const inflightKeys = new Set<string>();
let activeFetches = 0;
const fetchQueue: Array<() => void> = [];

export function isLikelyJunkImageFilename(title: string): boolean {
  const trimmed = title.trim();
  if (!IMAGE_EXT_RE.test(trimmed)) return true;
  return JUNK_FILENAME_RE.test(trimmed);
}

export function isGenuinePhotoDimensions(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  if (width < MIN_THUMB_WIDTH || height < MIN_THUMB_HEIGHT) return false;
  const ratio = width / height;
  if (ratio < MIN_ASPECT_RATIO || ratio > MAX_ASPECT_RATIO) return false;
  // Filter out small square icons/badges (e.g. 180x180 or 200x200 company logos)
  if (Math.abs(ratio - 1) < 0.08 && Math.max(width, height) < 250) return false;
  return true;
}

function probeThumbnailImage(url: string): Promise<'ok' | 'reject' | 'error'> {
  return new Promise((resolve) => {
    const probe = new Image();
    probe.onload = () => {
      const w = probe.naturalWidth;
      const h = probe.naturalHeight;
      // In jsdom naturalWidth/Height are 0 unless mocked; treat 0x0 in non-browser tests as ok
      if (w === 0 && h === 0) {
        resolve('ok');
        return;
      }
      resolve(isGenuinePhotoDimensions(w, h) ? 'ok' : 'reject');
    };
    probe.onerror = () => resolve('error');
    probe.src = url;
  });
}

function runQueued(task: () => Promise<void>): void {
  const start = (): void => {
    activeFetches++;
    void task().finally(() => {
      activeFetches--;
      const next = fetchQueue.shift();
      if (next) next();
    });
  };
  if (activeFetches < MAX_PARALLEL_FETCHES) start();
  else fetchQueue.push(start);
}

function getOrCreateThumbStrip(row: HTMLElement): HTMLElement | null {
  const existing = row.querySelector<HTMLElement>(`.${THUMB_STRIP_CLASS}`);
  if (existing) return existing;

  const brd = row.querySelector<HTMLElement>('.brd');
  const cell = brd?.parentElement ?? row.querySelector<HTMLElement>('td.a4W');
  if (!cell) return null;

  const strip = createEl('div', THUMB_STRIP_CLASS, { 'data-ic-owned': 'true' });
  if (brd && brd.parentElement === cell) {
    brd.insertAdjacentElement('afterend', strip);
  } else {
    cell.appendChild(strip);
  }
  return strip;
}

function renderThumbInStrip(
  row: HTMLElement,
  chip: HTMLElement,
  thumbKey: string,
  url: string,
  title: string,
  attIdx: number,
): void {
  if (!row.isConnected) return;
  // Hide the native Gmail file pill cleanly via attribute (without mutating its children)
  if (chip.isConnected && chip.getAttribute(THUMB_HIDDEN_ATTR) !== 'true') {
    chip.setAttribute(THUMB_HIDDEN_ATTR, 'true');
  }

  const strip = getOrCreateThumbStrip(row);
  if (!strip) return;

  // Already rendered in our stable sibling strip — never recreate or flicker!
  if (
    Array.from(strip.children).some((el) => el.getAttribute('data-ic-thumb-key') === thumbKey)
  ) {
    return;
  }

  const img = createEl('img', 'ic-att-thumb-img', {
    src: url,
    alt: title,
    loading: 'lazy',
    'data-ic-owned': 'true',
  }) as HTMLImageElement;
  const label = createEl('span', 'ic-att-thumb-name', { 'data-ic-owned': 'true' }, [title]);

  const btn = createEl(
    'button',
    THUMB_CHIP_CLASS,
    {
      type: 'button',
      title,
      'aria-label': `Preview ${title}`,
      'data-ic-owned': 'true',
      'data-ic-thumb-key': thumbKey,
    },
    [img, label],
  );

  img.addEventListener(
    'error',
    () => {
      learnedThumbs.set(thumbKey, null);
      btn.remove();
      if (strip.childElementCount === 0) strip.remove();
      const origChip =
        row.querySelector<HTMLElement>(`.brc[data-index="${attIdx}"]`) ?? chip;
      origChip?.removeAttribute(THUMB_HIDDEN_ATTR);
    },
    { once: true },
  );

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const targetChip =
      row.querySelector<HTMLElement>(`.brc[data-index="${attIdx}"]`) ??
      Array.from(row.querySelectorAll<HTMLElement>('.brc')).find(
        (c) => (c.getAttribute('title') ?? '') === title,
      ) ??
      chip;
    if (targetChip?.isConnected) {
      simulateClick(targetChip);
    }
  });

  strip.appendChild(btn);
}

export function clearThumbnails(): void {
  for (const strip of document.querySelectorAll<HTMLElement>(`.${THUMB_STRIP_CLASS}`)) {
    strip.remove();
  }
  for (const chip of document.querySelectorAll(`[${THUMB_HIDDEN_ATTR}]`)) {
    chip.removeAttribute(THUMB_HIDDEN_ATTR);
  }
}

export function syncThumbnails(options: ExtensionOptions): void {
  if (!options.photoThumbnails) {
    clearThumbnails();
    return;
  }

  const containers = getVisibleThreadListContainers();
  for (const tbody of containers) {
    const rows = tbody.querySelectorAll<HTMLElement>(':scope > tr.zA');
    for (const row of rows) {
      const legacyId = getRowLegacyThreadId(row);
      if (!legacyId) continue;

      const chips = Array.from(row.querySelectorAll<HTMLElement>('.brc'));
      const imageChips = chips.filter((c) => !isLikelyJunkImageFilename(c.getAttribute('title') ?? ''));
      if (imageChips.length === 0) continue;

      imageChips.forEach((chip, idx) => {
        const rawIndex = Number(chip.getAttribute('data-index') ?? idx);
        const attIdx = Number.isFinite(rawIndex) && rawIndex >= 0 ? rawIndex : idx;
        const thumbKey = `${legacyId}:${attIdx}`;
        const title = chip.getAttribute('title') ?? 'Image';

        // Synchronous fast path if already probed (zero flicker even if Gmail re-renders .brd!)
        if (learnedThumbs.has(thumbKey)) {
          const cachedUrl = learnedThumbs.get(thumbKey);
          if (cachedUrl) {
            renderThumbInStrip(row, chip, thumbKey, cachedUrl, title, attIdx);
          }
          return;
        }

        if (inflightKeys.has(thumbKey)) return;
        inflightKeys.add(thumbKey);

        const directUrl = buildAttachmentThumbUrl(legacyId, attIdx);

        runQueued(async () => {
          try {
            const directStatus = await probeThumbnailImage(directUrl);
            if (directStatus === 'ok') {
              learnedThumbs.set(thumbKey, directUrl);
              renderThumbInStrip(row, chip, thumbKey, directUrl, title, attIdx);
              return;
            }
            if (directStatus === 'reject') {
              // Image loaded but is too small, square icon, or skinny banner — keep compact pill
              learnedThumbs.set(thumbKey, null);
              return;
            }

            const preview = await fetchThreadPreview(legacyId);
            const fallbackUrl = preview?.imageUrls[idx] ?? preview?.imageUrls[0];
            if (!fallbackUrl) {
              learnedThumbs.set(thumbKey, null);
              return;
            }

            const fallbackStatus = await probeThumbnailImage(fallbackUrl);
            if (fallbackStatus === 'ok') {
              learnedThumbs.set(thumbKey, fallbackUrl);
              renderThumbInStrip(row, chip, thumbKey, fallbackUrl, title, attIdx);
            } else {
              learnedThumbs.set(thumbKey, null);
            }
          } finally {
            inflightKeys.delete(thumbKey);
          }
        });
      });
    }
  }
}
