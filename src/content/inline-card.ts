import { saveOptions } from '../shared/storage';
import type { EmailViewMode, ExtensionOptions } from '../shared/types';
import { isRowStarred } from './dates';
import {
  collectExternalParticipants,
  createEl,
  getSelfEmailsForRow,
  isolateFromGmailList,
  type ParticipantInfo,
  pickPrimaryParticipant,
  pickReplyTargetFromMessages,
  simulateClick,
} from './dom';
import { extractHighlights, type HighlightChip } from './highlights';
import {
  createDoneIcon,
  createPinIcon,
  createSnoozedIcon,
  createSomedayIcon,
  createTrashIcon,
} from './icons';
import {
  isAttachmentLightboxOpen,
  type LightboxItem,
  openAttachmentLightbox,
} from './lightbox';
import { buildThreadHash } from './routing';
import {
  firstVisible,
  getVisibleThreadListContainers,
  isVisible,
  queryAllFirst,
  queryFirst,
  SELECTORS,
} from './selectors';
import { saveToSomeday } from './someday-and-saved';
import {
  fetchThreadPreview,
  getRowLegacyThreadId,
  type ParsedAttachment,
} from './thread-preview';
import { showToast, showUndoToast } from './toast';
import { isTriageFlowActive } from './triage-flow';

const INLINE_ROW_CLASS = 'ic-inline-card-row';
const EXPANDED_ROW_CLASS = 'ic-inline-expanded';
const SIDE_PANE_CLASS = 'ic-side-pane';
const SIDE_ACTIVE_ROW_CLASS = 'ic-side-active';
const SIDE_OPEN_ROOT_CLASS = 'ic-side-pane-open';
const SIDE_WIDTH_STORAGE_KEY = 'ic_side_pane_width';
const SIDE_MIN_WIDTH = 380;
const SIDE_MAX_WIDTH = 860;

type ActiveCardMode = 'inline' | 'side';

let bound = false;
let activeSourceRow: HTMLElement | null = null;
let activeMode: ActiveCardMode | null = null;
let activeCardRow: HTMLTableRowElement | null = null;
let activeSidePane: HTMLElement | null = null;
let prefetchTimer: ReturnType<typeof setTimeout> | null = null;
let inlineCloseTimer: ReturnType<typeof setTimeout> | null = null;
let sideCloseTimer: ReturnType<typeof setTimeout> | null = null;
let currentGetOptions: (() => ExtensionOptions) | null = null;

const AUTOMATED_BUNDLES = new Set([
  'purchases',
  'travel',
  'finance',
  'updates',
  'promotions',
  'social',
  'forums',
  'newsletters',
  'receipts',
  'notifications',
  'billing',
  'alerts',
]);

const AUTOMATED_LOCAL_RE =
  /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|noreply|donotreply|mailer[-_.]?daemon|notifications?|alerts?|news(letter)?s?|updates?|billing|receipts?|invoices?|orders?|shipping|tracking|support|help(desk)?|security|accounts?|verify|verification|team|hello|info|marketing|promo(tions?)?|offers|deals|digest|automated|auto|bot|system|services?|bounce|postmaster|feedback|calendar[-_.]?notification|drive[-_.]?shares|comments[-_.]?noreply)$/i;

const AUTOMATED_DOMAIN_RE =
  /^(mail\.|email\.|e\.|em\.|notify\.|notifications\.|updates\.|news\.|newsletter\.|marketing\.|promo\.|alerts\.|billing\.|receipts\.|comms\.|bounce\.|amazonses\.|sendgrid\.|mailchimp\.|substack\.|beehiiv\.)|(github\.com|linkedin\.com|facebookmail\.com|accounts\.google\.com|notifications\.google\.com)$/i;

const AUTOMATED_SUBJECT_RE =
  /\b(verification code|security code|one[- ]?time|otp|receipt for|order\s*#|invoice\s*#|shipping confirmation|has shipped|out for delivery|password reset|confirm your email|weekly digest|daily digest|unsubscribe)\b/i;

/**
 * Heuristic classifier for Smart (Auto) view mode:
 * - Returns true for emails from real humans or active back-and-forth threads (opens in native Gmail).
 * - Returns false for automated notifications, receipts, newsletters, and bundled category mail (opens inline).
 */
export function isLikelyHumanEmail(row: HTMLElement): boolean {
  // 1. Active back-and-forth thread where user ("me") has already participated alongside someone else
  const participantSpans = Array.from(row.querySelectorAll<HTMLElement>('td.yX span.yP, td.yX span.zF'));
  const hasMe = participantSpans.some((s) => s.textContent?.trim().toLowerCase() === 'me');
  const hasOther = participantSpans.some((s) => {
    const txt = s.textContent?.trim().toLowerCase();
    return Boolean(txt) && txt !== 'me';
  });
  if (hasMe && hasOther) {
    return true;
  }

  // 2. Automated bundle or category label
  const bundleLabel = row.getAttribute('data-ic-bundle-label')?.trim().toLowerCase();
  if (bundleLabel && AUTOMATED_BUNDLES.has(bundleLabel)) {
    return false;
  }
  const labelPills = Array.from(row.querySelectorAll<HTMLElement>('.av')).map(
    (el) => el.textContent?.trim().toLowerCase() ?? '',
  );
  if (labelPills.some((lbl) => AUTOMATED_BUNDLES.has(lbl))) {
    return false;
  }

  // 3. Automated sender email local-part or bulk mail subdomain
  const primary = pickPrimaryParticipant(row);
  const email = primary.email.trim().toLowerCase();
  if (email.includes('@')) {
    const [localPart, domain] = email.split('@');
    if (localPart && AUTOMATED_LOCAL_RE.test(localPart)) {
      return false;
    }
    if (domain && AUTOMATED_DOMAIN_RE.test(domain)) {
      return false;
    }
  }

  // 4. Automated transactional subject line
  const subject = row.querySelector('.y6')?.textContent?.trim() ?? '';
  if (subject && AUTOMATED_SUBJECT_RE.test(subject)) {
    return false;
  }

  return true;
}

function createReplyIcon(size = 16): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z');
  svg.appendChild(p);
  return svg;
}

function createReplyAllIcon(size = 16): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute(
    'd',
    'M7 8V5l-7 7 7 7v-3l-4-4 4-4zm6 1V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
  );
  svg.appendChild(p);
  return svg;
}

function createMarkUnreadIcon(size = 18): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute(
    'd',
    'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z',
  );
  svg.appendChild(p);
  return svg;
}

function createDockSideIcon(size = 18): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute(
    'd',
    'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 16H5V5h7v14zm7 0h-5V5h5v14z',
  );
  svg.appendChild(p);
  return svg;
}

function createDockInlineIcon(size = 18): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute(
    'd',
    'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 6H5V5h14v4zm0 10H5v-8h14v8z',
  );
  svg.appendChild(p);
  return svg;
}

function isInteractiveTarget(target: Element): boolean {
  return Boolean(
    target.closest(
      [
        'td.oZ-x3',
        'td.apU',
        'td.WA',
        'ul.bqY',
        '.brc',
        '.ic-thumb-strip',
        '.ic-att-thumb-chip',
        '.ic-highlight-chip',
        '.ic-bundle-row',
        '.ic-date-header',
        `.${INLINE_ROW_CLASS}`,
        `.${SIDE_PANE_CLASS}`,
        'a',
        'button',
        'input',
        '[role="checkbox"]',
        '[role="button"]',
      ].join(', '),
    ),
  );
}

function resolveViewMode(override?: ActiveCardMode): EmailViewMode {
  if (override) return override;
  if (currentGetOptions) {
    return currentGetOptions().emailViewMode;
  }
  return 'inline';
}

function syncSidePaneMetrics(): void {
  const header = document.querySelector<HTMLElement>('header[role="banner"]');
  const topPx = header ? Math.max(48, Math.round(header.getBoundingClientRect().bottom)) : 64;
  document.documentElement.style.setProperty('--ic-side-top', `${topPx}px`);

  try {
    const saved = Number(window.localStorage.getItem(SIDE_WIDTH_STORAGE_KEY));
    if (Number.isFinite(saved) && saved >= SIDE_MIN_WIDTH && saved <= SIDE_MAX_WIDTH) {
      document.documentElement.style.setProperty('--ic-side-width', `${Math.round(saved)}px`);
    }
  } catch {
    // Ignore storage restrictions
  }
}

function attachSideResizeHandle(pane: HTMLElement): HTMLElement {
  const handle = createEl('div', 'ic-side-resize-handle', {
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': 'Resize reading pane',
    title: 'Drag to resize reading pane',
  });

  handle.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = pane.getBoundingClientRect().width;
    document.documentElement.classList.add('ic-side-resizing');
    handle.classList.add('is-dragging');

    const onMove = (ev: MouseEvent): void => {
      const maxAllowed = Math.min(SIDE_MAX_WIDTH, Math.max(SIDE_MIN_WIDTH, window.innerWidth - 320));
      const nextWidth = Math.max(
        SIDE_MIN_WIDTH,
        Math.min(maxAllowed, Math.round(startWidth + (startX - ev.clientX))),
      );
      document.documentElement.style.setProperty('--ic-side-width', `${nextWidth}px`);
    };

    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.documentElement.classList.remove('ic-side-resizing');
      handle.classList.remove('is-dragging');
      const finalWidth = Math.round(pane.getBoundingClientRect().width);
      try {
        window.localStorage.setItem(SIDE_WIDTH_STORAGE_KEY, String(finalWidth));
      } catch {
        // Ignore storage restrictions
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  return handle;
}

/**
 * Collects all visible navigable email rows in the current list for keyboard stepping & auto-advance.
 */
function getVisibleNavigableRows(): HTMLElement[] {
  const containers = getVisibleThreadListContainers();
  const rows: HTMLElement[] = [];
  for (const tbody of containers) {
    for (const row of tbody.querySelectorAll<HTMLElement>(':scope > tr.zA:not(.ic-bundle-row)')) {
      if (row.classList.contains('ic-row-clearing')) continue;
      if (!getRowLegacyThreadId(row)) continue;
      // In jsdom tests getClientRects() is empty, so allow rows that aren't explicitly hidden
      if (row.style.display === 'none' || row.hidden) continue;
      if (typeof window !== 'undefined' && window.getComputedStyle) {
        const style = window.getComputedStyle(row);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
      }
      rows.push(row);
    }
  }
  return rows;
}

function findAdjacentRow(currentRow: HTMLElement, delta: 1 | -1): HTMLElement | null {
  const rows = getVisibleNavigableRows();
  const idx = rows.indexOf(currentRow);
  if (idx === -1) return rows[0] ?? null;
  const next = rows[idx + delta];
  if (next) return next;
  // When removing the last row, fall back to the previous row
  return delta === 1 ? (rows[idx - 1] ?? null) : null;
}

export function collapseInlineCard(animate = false): void {
  if (inlineCloseTimer !== null) {
    clearTimeout(inlineCloseTimer);
    inlineCloseTimer = null;
  }
  if (sideCloseTimer !== null) {
    clearTimeout(sideCloseTimer);
    sideCloseTimer = null;
  }

  const src = activeSourceRow;
  const card = activeCardRow;
  const pane = activeSidePane;
  activeSourceRow = null;
  activeMode = null;
  activeCardRow = null;
  activeSidePane = null;

  if (src) {
    src.classList.remove(EXPANDED_ROW_CLASS, SIDE_ACTIVE_ROW_CLASS);
  }
  document.documentElement.classList.remove(SIDE_OPEN_ROOT_CLASS, 'ic-side-resizing');

  if (card) {
    if (!animate) {
      card.remove();
    } else {
      const animWrap = card.querySelector('.ic-inline-card-anim');
      if (!animWrap) {
        card.remove();
      } else {
        animWrap.classList.remove('is-open');
        inlineCloseTimer = setTimeout(() => {
          inlineCloseTimer = null;
          card.remove();
        }, 190);
      }
    }
  }

  if (pane) {
    if (!animate) {
      pane.remove();
    } else {
      pane.classList.remove('is-open');
      sideCloseTimer = setTimeout(() => {
        sideCloseTimer = null;
        pane.remove();
      }, 210);
    }
  }
}

function buildActionBtn(
  className: string,
  title: string,
  icon: SVGSVGElement | string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = createEl(
    'button',
    `ic-inline-action-btn ${className}`,
    {
      type: 'button',
      title,
      'aria-label': title,
    },
    [icon],
  );
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return btn;
}

function ensureRowHoverAction(row: HTMLElement, selector: string): HTMLElement | null {
  let btn = row.querySelector<HTMLElement>(selector);
  if (btn) return btn;
  // Gmail lazily creates ul.bqY on first mouseover of a row
  row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
  row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, cancelable: true }));
  btn = row.querySelector<HTMLElement>(selector);
  return btn;
}

function triggerRowReadToggle(row: HTMLElement, wantRead: boolean): boolean {
  const isUnread = row.classList.contains('zE');
  if (wantRead && !isUnread) return false;
  if (!wantRead && isUnread) return false;

  const hoverBtn = ensureRowHoverAction(row, '.bqX.brr, .bqX.SHFPQe');
  if (hoverBtn) {
    simulateClick(hoverBtn);
  }
  // Keep visual row state immediately in sync even before Gmail's DOM pass
  row.classList.toggle('zE', !wantRead);
  row.classList.toggle('yO', wantRead);
  return true;
}

function triggerRowActionWithToolbarFallback(
  row: HTMLElement,
  hoverSelector: string,
  toolbarSelectors: readonly string[],
): boolean {
  const hoverBtn = ensureRowHoverAction(row, hoverSelector);
  if (hoverBtn) {
    simulateClick(hoverBtn);
    return true;
  }

  const checkbox = queryFirst(SELECTORS.rowCheckbox, row);
  if (!checkbox) return false;
  if (!row.classList.contains('x7')) {
    simulateClick(checkbox);
  }
  const toolbarBtn = firstVisible(queryAllFirst(toolbarSelectors));
  if (toolbarBtn) {
    simulateClick(toolbarBtn);
    return true;
  }
  return false;
}

function findVisibleReplyButton(replyAll: boolean): HTMLElement | null {
  if (replyAll) {
    const allCandidates = document.querySelectorAll<HTMLElement>(
      [
        'div[role="main"] span.ams.bkI',
        'div[role="main"] [role="button"][aria-label="Reply all"]',
        'div[role="main"] [role="button"][data-tooltip="Reply all"]',
        'div[role="main"] [role="button"][aria-label^="Reply all" i]',
      ].join(', '),
    );
    const foundAll = Array.from(allCandidates).find(isVisible);
    if (foundAll) return foundAll;
  }

  const candidates = document.querySelectorAll<HTMLElement>(
    [
      'div[role="main"] span.ams.bkH',
      'div[role="main"] [role="button"][aria-label="Reply"]',
      'div[role="main"] [role="button"][data-tooltip="Reply"]',
      'div[role="main"] [role="button"][aria-label^="Reply "]',
    ].join(', '),
  );
  return Array.from(candidates).find(isVisible) ?? null;
}

function findVisibleReplyTextbox(): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(
    'div[role="main"] div[role="textbox"][g_editable="true"], div[role="main"] div[role="textbox"][contenteditable="true"]',
  );
  return Array.from(candidates).find(isVisible) ?? null;
}

/**
 * Opens the thread in Gmail and triggers Gmail's native in-thread Reply or Reply all box,
 * optionally prefilling any text the user typed in the Quick-Reply bar, and optionally
 * auto-triggering Send & Done when sendAndDone is true and draftText is non-empty.
 */
function openNativeThreadReply(
  legacyId: string,
  draftText: string,
  replyAll = false,
  sendAndDone = false,
): void {
  const targetHash = buildThreadHash(legacyId);
  collapseInlineCard(false);
  window.location.hash = targetHash;

  const populateBox = (msgBox: HTMLElement): void => {
    msgBox.focus();
    if (draftText) {
      msgBox.textContent = draftText;
      msgBox.dispatchEvent(new Event('input', { bubbles: true }));
      try {
        const range = document.createRange();
        range.selectNodeContents(msgBox);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {
        // Ignore selection errors
      }
    }

    if (sendAndDone && draftText) {
      setTimeout(() => {
        const composer = msgBox.closest<HTMLElement>('.M9') ?? document;
        const sendDoneBtn = composer.querySelector<HTMLElement>('.ic-native-send-done-btn');
        if (sendDoneBtn) {
          simulateClick(sendDoneBtn);
          return;
        }
        const sendBtn = composer.querySelector<HTMLElement>('[role="button"].T-I.aoO');
        if (sendBtn) {
          simulateClick(sendBtn);
          setTimeout(() => {
            const archiveBtn = firstVisible(queryAllFirst(SELECTORS.archiveButtons));
            if (archiveBtn) simulateClick(archiveBtn);
          }, 420);
        }
      }, 200);
    }
  };

  let replyClicked = false;
  let tries = 32;
  const poll = (): void => {
    const existingBox = findVisibleReplyTextbox();
    if (existingBox) {
      populateBox(existingBox);
      return;
    }

    if (!replyClicked) {
      const replyBtn = findVisibleReplyButton(replyAll);
      if (replyBtn) {
        replyClicked = true;
        simulateClick(replyBtn);
      }
    }

    if (--tries > 0) {
      setTimeout(poll, 110);
    }
  };

  setTimeout(poll, 160);
}

function dismissAndMaybeAdvance(row: HTMLElement, mode: ActiveCardMode): void {
  if (mode === 'side') {
    const nextRow = findAdjacentRow(row, 1);
    if (nextRow && nextRow !== row) {
      openInSidePane(nextRow, getRowLegacyThreadId(nextRow) ?? '');
      return;
    }
  }
  collapseInlineCard(false);
}

function extractPlainSnippet(html: string): string {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const text = (tmp.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text.length > 96 ? `${text.slice(0, 95)}…` : text;
}

function handleBodyHighlightClick(chip: HighlightChip): void {
  if (chip.href) {
    window.open(chip.href, '_blank', 'noopener,noreferrer');
    showToast(`Opening ${chip.label}`);
    return;
  }
  try {
    void navigator.clipboard?.writeText(chip.value);
  } catch {
    // Ignore clipboard restrictions
  }
  showToast(`Copied ${chip.value}`);
}

interface BuiltCard {
  card: HTMLElement;
  bodyEl: HTMLElement;
  subtitleEl: HTMLElement;
  subRow: HTMLElement;
  smartStripEl: HTMLElement;
  attachmentsEl: HTMLElement;
  populateReplyModes: (participants: ParticipantInfo[]) => void;
  updateSender: (target: ParticipantInfo) => void;
  getSenderLabel: () => string;
}

function buildConversationCard(
  row: HTMLElement,
  legacyId: string,
  mode: ActiveCardMode,
): BuiltCard {
  const subject = row.querySelector('.y6')?.textContent?.trim() || '(No subject)';
  let replyTarget = pickPrimaryParticipant(row);
  let senderLabel = replyTarget.name || replyTarget.email || '';
  let externalParticipants = collectExternalParticipants(row);

  let isImportant = Boolean(row.querySelector('td.WA .pH'));
  const impReason = row.querySelector('td.WA .pG')?.getAttribute('aria-label')?.trim() || '';

  const priorityPill = createEl(
    'button',
    `ic-inline-priority-pill${isImportant ? ' is-important' : ''}`,
    {
      type: 'button',
      title: impReason ? `${impReason} — Click to teach Gmail` : 'Click to teach Gmail importance',
    },
    [isImportant ? 'Important' : 'Mark important'],
  );

  priorityPill.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const nativeImp = row.querySelector<HTMLElement>('td.WA .pG');
    if (nativeImp) {
      simulateClick(nativeImp);
      isImportant = !isImportant;
      priorityPill.classList.toggle('is-important', isImportant);
      priorityPill.textContent = isImportant ? 'Important' : 'Mark important';
      showToast(isImportant ? 'Marked as important' : 'Marked as not important');
    }
  });

  const markUnreadBtn = buildActionBtn(
    'ic-inline-unread',
    'Mark as unread (U)',
    createMarkUnreadIcon(17),
    () => {
      triggerRowReadToggle(row, false);
      collapseInlineCard(true);
      showToast('Marked as unread');
    },
  );

  let isPinned = isRowStarred(row);
  const pinBtn = buildActionBtn(
    `ic-inline-pin${isPinned ? ' is-pinned' : ''}`,
    isPinned ? 'Unpin (P)' : 'Pin (P)',
    createPinIcon(18),
    () => {
      const nativePin = row.querySelector<HTMLElement>('td.apU .T-KT');
      if (nativePin) {
        const wasPinned = !nativePin.classList.contains('aXw');
        nativePin.click();
        isPinned = !wasPinned;
        pinBtn.classList.toggle('is-pinned', isPinned);
        pinBtn.title = isPinned ? 'Unpin (P)' : 'Pin (P)';
        pinBtn.setAttribute('aria-label', isPinned ? 'Unpin' : 'Pin');
        showToast(wasPinned ? 'Unpinned' : 'Pinned');
      }
    },
  );

  const snoozeBtn = buildActionBtn('ic-inline-snooze', 'Snooze (S)', createSnoozedIcon(18), () => {
    const nativeSnooze = ensureRowHoverAction(row, '.bqX.brv');
    if (nativeSnooze) {
      simulateClick(nativeSnooze);
    } else {
      showToast('Hover row to snooze');
    }
  });

  const somedayBtn = buildActionBtn('ic-inline-someday', 'Move to Someday', createSomedayIcon(18), () => {
    row.classList.add('ic-row-clearing');
    dismissAndMaybeAdvance(row, mode);
    void saveToSomeday({ id: legacyId, subject, sender: senderLabel });
    triggerRowActionWithToolbarFallback(row, '.bqX.brq', SELECTORS.archiveButtons);
  });

  const trashBtn = buildActionBtn('ic-inline-trash', 'Delete (#)', createTrashIcon(18), () => {
    row.classList.add('ic-row-clearing');
    dismissAndMaybeAdvance(row, mode);
    if (triggerRowActionWithToolbarFallback(row, '.bqX.bru', SELECTORS.deleteButtons)) {
      showUndoToast('Moved to Trash');
    }
  });

  const doneBtn = buildActionBtn('ic-inline-done', 'Mark as done (E)', createDoneIcon(19), () => {
    row.classList.add('ic-row-clearing');
    dismissAndMaybeAdvance(row, mode);
    if (triggerRowActionWithToolbarFallback(row, '.bqX.brq', SELECTORS.archiveButtons)) {
      showUndoToast('Marked as done');
    }
  });

  const nextDockMode: ActiveCardMode = mode === 'inline' ? 'side' : 'inline';
  const dockSwitchBtn = buildActionBtn(
    'ic-inline-dock-switch',
    mode === 'inline' ? 'Switch to right side pane' : 'Switch to inline card',
    mode === 'inline' ? createDockSideIcon(17) : createDockInlineIcon(17),
    () => {
      void saveOptions({ emailViewMode: nextDockMode, inlineCardExpand: true });
      toggleInlineCardForRow(row, nextDockMode);
      showToast(nextDockMode === 'side' ? 'Switched to Right side pane' : 'Switched to Inline card');
    },
  );

  const openFullBtn = buildActionBtn('ic-inline-open', 'Open full view & reply', '↗', () => {
    collapseInlineCard(false);
    window.location.hash = buildThreadHash(legacyId);
  });

  const closeBtn = buildActionBtn(
    'ic-inline-close',
    mode === 'side' ? 'Close pane (Esc)' : 'Collapse (Esc)',
    '✕',
    () => {
      collapseInlineCard(true);
    },
  );

  const subtitleEl = createEl('span', 'ic-inline-subtitle', {}, [senderLabel]);
  const subRow = createEl('div', 'ic-inline-subrow', {}, [subtitleEl, priorityPill]);

  const titleEl = createEl('div', 'ic-inline-title-wrap', {}, [
    createEl('div', 'ic-inline-subject', {}, [subject]),
    subRow,
  ]);

  const triageActions = createEl('div', 'ic-inline-actions-group ic-inline-actions-triage', {}, [
    markUnreadBtn,
    pinBtn,
    snoozeBtn,
    somedayBtn,
    trashBtn,
    doneBtn,
  ]);
  const sep = createEl('span', 'ic-inline-actions-sep', { 'aria-hidden': 'true' });
  const viewActions = createEl('div', 'ic-inline-actions-group ic-inline-actions-view', {}, [
    dockSwitchBtn,
    openFullBtn,
    closeBtn,
  ]);

  const actionsEl = createEl('div', 'ic-inline-actions', {}, [triageActions, sep, viewActions]);

  const headerEl = createEl(
    'div',
    'ic-inline-card-header',
    {},
    mode === 'side' ? [actionsEl, titleEl] : [titleEl, actionsEl],
  );
  const smartStripEl = createEl('div', 'ic-inline-smart-strip');
  smartStripEl.hidden = true;

  const bodyEl = createEl('div', 'ic-inline-card-body', {}, [
    createEl('div', 'ic-inline-loading', {}, ['Loading conversation…']),
  ]);

  const attachmentsEl = createEl('div', 'ic-inline-attachments');
  attachmentsEl.hidden = true;

  const replyPrimaryBtn = createEl(
    'button',
    'ic-inline-reply-btn ic-inline-reply-primary',
    {
      type: 'button',
      title: `Reply to ${senderLabel || 'sender'} in Gmail (R)`,
    },
    [createReplyIcon(16), createEl('span', 'ic-inline-reply-btn-label', {}, ['Reply'])],
  );
  replyPrimaryBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openNativeThreadReply(legacyId, '', false, false);
    showToast('Opening Gmail reply…');
  });

  const replyAllBtn = createEl(
    'button',
    'ic-inline-reply-btn ic-inline-reply-all',
    {
      type: 'button',
      title: 'Reply to everyone in Gmail',
    },
    [createReplyAllIcon(16), createEl('span', 'ic-inline-reply-btn-label', {}, ['Reply all'])],
  );
  replyAllBtn.hidden = externalParticipants.length <= 1;
  replyAllBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openNativeThreadReply(legacyId, '', true, false);
    showToast('Opening Gmail Reply All…');
  });

  const openGmailFooterBtn = createEl(
    'button',
    'ic-inline-reply-open-gmail',
    {
      type: 'button',
      title: 'Open full conversation in Gmail',
    },
    ['Open in Gmail ↗'],
  );
  openGmailFooterBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    collapseInlineCard(false);
    window.location.hash = buildThreadHash(legacyId);
  });

  const populateReplyModes = (participants: ParticipantInfo[]): void => {
    externalParticipants = participants;
    replyAllBtn.hidden = participants.length <= 1;
    if (participants.length > 1) {
      const shortNames = participants
        .slice(0, 3)
        .map((p) => p.name.split(/\s+/)[0] || p.email)
        .join(', ');
      replyAllBtn.title = shortNames
        ? `Reply all (${shortNames}${participants.length > 3 ? '…' : ''}) in Gmail`
        : 'Reply to everyone in Gmail';
    }
    replyPrimaryBtn.title = `Reply to ${senderLabel || 'sender'} in Gmail (R)`;
  };

  populateReplyModes(externalParticipants);

  const replyActionsWrap = createEl('div', 'ic-inline-reply-actions', {}, [
    replyPrimaryBtn,
    replyAllBtn,
  ]);
  const replyBar = createEl('div', 'ic-inline-reply-bar', {}, [
    replyActionsWrap,
    openGmailFooterBtn,
  ]);

  const cardChildren: Array<Node | string> = [
    headerEl,
    smartStripEl,
    bodyEl,
    attachmentsEl,
    replyBar,
  ];
  if (mode === 'side') {
    const kbdHint = createEl('div', 'ic-side-shortcut-bar', { 'aria-hidden': 'true' }, [
      createEl('span', '', {}, [createEl('kbd', '', {}, ['J']), '/', createEl('kbd', '', {}, ['K']), ' Next']),
      createEl('span', '', {}, [createEl('kbd', '', {}, ['E']), ' Done']),
      createEl('span', '', {}, [createEl('kbd', '', {}, ['S']), ' Snooze']),
      createEl('span', '', {}, [createEl('kbd', '', {}, ['P']), ' Pin']),
      createEl('span', '', {}, [createEl('kbd', '', {}, ['U']), ' Unread']),
      createEl('span', '', {}, [createEl('kbd', '', {}, ['R']), ' Reply']),
      createEl('span', '', {}, [createEl('kbd', '', {}, ['Esc']), ' Close']),
    ]);
    cardChildren.push(kbdHint);
  }

  const card = createEl(
    'div',
    `ic-inline-card${mode === 'side' ? ' ic-side-card' : ''}`,
    {},
    cardChildren,
  );

  return {
    card,
    bodyEl,
    subtitleEl,
    subRow,
    smartStripEl,
    attachmentsEl,
    populateReplyModes,
    updateSender: (target: ParticipantInfo) => {
      replyTarget = target;
      senderLabel = target.name || target.email;
      subtitleEl.textContent =
        target.email && target.name && target.name !== target.email
          ? `${target.name} <${target.email}>`
          : senderLabel;
    },
    getSenderLabel: () => senderLabel,
  };
}

function renderAttachmentsStrip(
  container: HTMLElement,
  attachments: ParsedAttachment[],
): void {
  if (attachments.length === 0) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  const previewable: LightboxItem[] = attachments
    .filter((a): a is ParsedAttachment & { kind: 'image' | 'pdf' } => a.kind === 'image' || a.kind === 'pdf')
    .map((a) => ({
      name: a.name,
      url: a.url,
      inlineUrl: a.inlineUrl,
      kind: a.kind,
    }));

  const chips = attachments.map((att) => {
    const icon = att.kind === 'image' ? '🖼' : att.kind === 'pdf' ? '📄' : '📎';
    const chip = createEl(
      'button',
      'ic-inline-att-chip',
      {
        type: 'button',
        title: att.kind === 'file' ? `Download ${att.name}` : `Preview ${att.name}`,
      },
      [createEl('span', '', { 'aria-hidden': 'true' }, [icon]), createEl('span', 'ic-inline-att-name', {}, [att.name])],
    );
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (att.kind === 'image' || att.kind === 'pdf') {
        const idx = previewable.findIndex((p) => p.url === att.url && p.name === att.name);
        openAttachmentLightbox(previewable, Math.max(0, idx));
      } else {
        window.open(att.url, '_blank', 'noopener,noreferrer');
      }
    });
    return chip;
  });

  container.replaceChildren(...chips);
  container.hidden = false;
}

function wireBodyImageLightbox(bodyEl: HTMLElement): void {
  const imgs = Array.from(bodyEl.querySelectorAll<HTMLImageElement>('.ic-inline-msg-body img')).filter(
    (img) => {
      const src = img.getAttribute('src') ?? '';
      if (!src) return false;
      const wAttr = Number(img.getAttribute('width') ?? '');
      const hAttr = Number(img.getAttribute('height') ?? '');
      if ((Number.isFinite(wAttr) && wAttr > 0 && wAttr < 48) || (Number.isFinite(hAttr) && hAttr > 0 && hAttr < 48)) {
        return false;
      }
      return true;
    },
  );
  if (imgs.length === 0) return;

  const items: LightboxItem[] = imgs.map((img, i) => ({
    name: img.alt?.trim() || `Image ${i + 1}`,
    url: img.src,
    inlineUrl: img.src,
    kind: 'image',
  }));

  imgs.forEach((img, idx) => {
    img.classList.add('ic-lightbox-zoomable');
    img.title = img.title || 'Click to zoom';
    img.addEventListener('click', (e) => {
      if (img.closest('a')) return;
      e.preventDefault();
      e.stopPropagation();
      openAttachmentLightbox(items, idx);
    });
  });
}

function hydrateCardPreview(
  row: HTMLElement,
  legacyId: string,
  built: BuiltCard,
  isStillActive: () => boolean,
): void {
  const rowSelfEmails = getSelfEmailsForRow(row);
  const subject = row.querySelector('.y6')?.textContent?.trim() || '';

  void fetchThreadPreview(legacyId).then((preview) => {
    if (!isStillActive()) return;

    if (!preview || preview.messages.length === 0) {
      built.bodyEl.replaceChildren(
        createEl('div', 'ic-inline-empty', {}, [
          'Preview unavailable. ',
          createEl(
            'button',
            'ic-inline-fallback-link',
            { type: 'button' },
            ['Open full email →'],
          ),
        ]),
      );
      built.bodyEl.querySelector('.ic-inline-fallback-link')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        collapseInlineCard(false);
        window.location.hash = buildThreadHash(legacyId);
      });
      return;
    }

    const refinedTarget = pickReplyTargetFromMessages(preview.messages, undefined, rowSelfEmails);
    if (refinedTarget && (refinedTarget.name || refinedTarget.email)) {
      built.updateSender(refinedTarget);
    }

    built.populateReplyModes(collectExternalParticipants(row, preview.messages));

    // Surface 1-click Unsubscribe pill if detected in print view
    if (preview.unsubscribeUrl && !built.subRow.querySelector('.ic-inline-unsub-pill')) {
      const unsubUrl = preview.unsubscribeUrl;
      const unsubPill = createEl(
        'button',
        'ic-inline-unsub-pill',
        {
          type: 'button',
          title: 'Open unsubscribe link in a new tab',
        },
        ['Unsubscribe'],
      );
      unsubPill.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        window.open(unsubUrl, '_blank', 'noopener,noreferrer');
        showToast('Opened unsubscribe link');
      });
      built.subRow.appendChild(unsubPill);
    }

    // Extract highlights (2FA codes, order refs, flights, Meet/Zoom/Teams) from latest message body
    const latestMsg = preview.messages[preview.messages.length - 1];
    const latestPlain = latestMsg ? extractPlainSnippet(latestMsg.bodyHtml) : '';
    const fullLatestText = latestMsg
      ? (() => {
          const d = document.createElement('div');
          d.innerHTML = latestMsg.bodyHtml;
          return `${subject} ${d.textContent ?? ''}`;
        })()
      : subject;
    const bodyChips = extractHighlights(fullLatestText);
    if (bodyChips.length > 0) {
      const chipEls = bodyChips.map((chip) => {
        const btn = createEl(
          'button',
          `ic-highlight-chip ic-highlight-${chip.kind}`,
          {
            type: 'button',
            title: chip.href ? `Open ${chip.label}` : `Click to copy ${chip.value}`,
          },
          [chip.label],
        );
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          handleBodyHighlightClick(chip);
        });
        return btn;
      });
      built.smartStripEl.replaceChildren(...chipEls);
      built.smartStripEl.hidden = false;
    }

    // Render messages — collapse older messages into 1-line classic Inbox strips with chevron
    const total = preview.messages.length;
    const fallbackSender = built.getSenderLabel();
    const msgNodes = preview.messages.map((msg, idx) => {
      const isOlder = total > 1 && idx < total - 1;
      const snippetText = isOlder ? extractPlainSnippet(msg.bodyHtml) : '';
      const snippetEl = snippetText
        ? createEl('span', 'ic-inline-msg-snippet', {}, [snippetText])
        : null;

      const metaChildren: Array<Node | string> = [];
      if (total > 1) {
        metaChildren.push(createEl('span', 'ic-inline-msg-chevron', { 'aria-hidden': 'true' }, ['▾']));
      }
      metaChildren.push(
        createEl('span', 'ic-inline-msg-sender', {}, [msg.sender || fallbackSender]),
      );
      if (snippetEl) metaChildren.push(snippetEl);
      if (msg.date) metaChildren.push(createEl('span', 'ic-inline-msg-date', {}, [msg.date]));

      const meta = createEl(
        'div',
        `ic-inline-msg-meta${total > 1 ? ' is-collapsible' : ''}`,
        total > 1 ? { title: 'Click to expand or collapse message' } : {},
        metaChildren,
      );

      const content = createEl('div', 'ic-inline-msg-body');
      content.innerHTML = msg.bodyHtml;
      const msgEl = createEl(
        'div',
        `ic-inline-msg${isOlder ? ' is-collapsed' : ''}`,
        {},
        [meta, content],
      );

      if (total > 1) {
        meta.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          msgEl.classList.toggle('is-collapsed');
        });
      }

      return msgEl;
    });

    const bodyChildren: Node[] = [];
    if (total >= 3) {
      let allExpanded = false;
      const countLabel = createEl('span', 'ic-inline-thread-count', {}, [
        `${total - 1} earlier messages`,
      ]);
      const toggleAllBtn = createEl(
        'button',
        'ic-inline-thread-toggle',
        { type: 'button' },
        ['Expand all'],
      );
      toggleAllBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        allExpanded = !allExpanded;
        msgNodes.forEach((node, i) => {
          if (i < total - 1) {
            node.classList.toggle('is-collapsed', !allExpanded);
          }
        });
        toggleAllBtn.textContent = allExpanded ? 'Collapse earlier' : 'Expand all';
      });
      bodyChildren.push(
        createEl('div', 'ic-inline-thread-bar', {}, [countLabel, toggleAllBtn]),
      );
    }
    bodyChildren.push(...msgNodes);

    built.bodyEl.replaceChildren(...bodyChildren);
    wireBodyImageLightbox(built.bodyEl);
    renderAttachmentsStrip(built.attachmentsEl, preview.attachments);

    if (msgNodes.length > 1) {
      const lastMsg = msgNodes[msgNodes.length - 1];
      built.bodyEl.scrollTop = Math.max(0, lastMsg.offsetTop - 12);
    } else {
      built.bodyEl.scrollTop = 0;
    }

    void latestPlain;
  });
}

export function toggleInlineCardForRow(row: HTMLElement, modeOverride?: ActiveCardMode): void {
  const rawMode = resolveViewMode(modeOverride);
  if (rawMode === 'full') return;

  const resolved: ActiveCardMode = rawMode === 'smart' ? 'inline' : rawMode;
  if (rawMode === 'smart' && isLikelyHumanEmail(row)) {
    const legacyId = getRowLegacyThreadId(row);
    if (legacyId) {
      collapseInlineCard(false);
      window.location.hash = buildThreadHash(legacyId);
    }
    return;
  }

  const isSameRowOpen =
    activeSourceRow === row &&
    activeMode === resolved &&
    ((resolved === 'inline' && Boolean(activeCardRow?.isConnected)) ||
      (resolved === 'side' && Boolean(activeSidePane?.isConnected)));

  if (isSameRowOpen) {
    collapseInlineCard(true);
    return;
  }

  const legacyId = getRowLegacyThreadId(row);
  if (!legacyId) return;

  // Automatically mark unread emails as read when opened via quick-peek / side pane
  if (row.classList.contains('zE')) {
    triggerRowReadToggle(row, true);
  }

  if (resolved === 'side') {
    openInSidePane(row, legacyId);
    return;
  }

  if (!row.parentElement) return;
  openInlineAccordion(row, legacyId);
}

function openInlineAccordion(row: HTMLElement, legacyId: string): void {
  collapseInlineCard(false);

  const built = buildConversationCard(row, legacyId, 'inline');
  const animWrap = createEl('div', 'ic-inline-card-anim', {}, [built.card]);
  const td = createEl('td', '', { colspan: '99' }, [animWrap]);
  const cardRow = createEl(
    'tr',
    INLINE_ROW_CLASS,
    { 'data-ic-owned': 'true', 'data-ic-thread-id': legacyId },
    [td],
  );
  isolateFromGmailList(cardRow, { allowEscape: true });

  row.classList.add(EXPANDED_ROW_CLASS);
  row.insertAdjacentElement('afterend', cardRow);
  activeSourceRow = row;
  activeMode = 'inline';
  activeCardRow = cardRow;

  requestAnimationFrame(() => {
    if (cardRow.isConnected) {
      animWrap.classList.add('is-open');
      row.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  });

  hydrateCardPreview(row, legacyId, built, () => cardRow.isConnected);
}

function openInSidePane(row: HTMLElement, legacyId: string): void {
  if (!legacyId) return;
  syncSidePaneMetrics();

  // If side pane is already open, smoothly cross-swap its contents without re-sliding the shell
  if (activeMode === 'side' && activeSidePane?.isConnected) {
    if (sideCloseTimer !== null) {
      clearTimeout(sideCloseTimer);
      sideCloseTimer = null;
    }
    if (activeSourceRow) {
      activeSourceRow.classList.remove(SIDE_ACTIVE_ROW_CLASS);
    }

    const built = buildConversationCard(row, legacyId, 'side');
    const inner = activeSidePane.querySelector<HTMLElement>('.ic-side-pane-inner');
    activeSidePane.setAttribute('data-ic-thread-id', legacyId);

    if (inner) {
      inner.classList.remove('ic-side-swap');
      inner.replaceChildren(built.card);
      // Force reflow so the subtle content cross-fade restarts cleanly
      void inner.offsetWidth;
      inner.classList.add('ic-side-swap');
    }

    row.classList.add(SIDE_ACTIVE_ROW_CLASS);
    activeSourceRow = row;
    activeSidePane.classList.add('is-open');
    document.documentElement.classList.add(SIDE_OPEN_ROOT_CLASS);
    row.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });

    const paneRef = activeSidePane;
    hydrateCardPreview(
      row,
      legacyId,
      built,
      () => paneRef.isConnected && activeSourceRow === row && activeMode === 'side',
    );
    return;
  }

  collapseInlineCard(false);

  const built = buildConversationCard(row, legacyId, 'side');
  const inner = createEl('div', 'ic-side-pane-inner', {}, [built.card]);
  const pane = createEl(
    'aside',
    SIDE_PANE_CLASS,
    {
      role: 'complementary',
      'aria-label': 'Email conversation',
      'data-ic-owned': 'true',
      'data-ic-thread-id': legacyId,
    },
    [inner],
  );
  pane.prepend(attachSideResizeHandle(pane));
  isolateFromGmailList(pane, { allowEscape: true });

  document.body.appendChild(pane);
  row.classList.add(SIDE_ACTIVE_ROW_CLASS);
  activeSourceRow = row;
  activeMode = 'side';
  activeSidePane = pane;

  requestAnimationFrame(() => {
    if (pane.isConnected) {
      pane.classList.add('is-open');
      document.documentElement.classList.add(SIDE_OPEN_ROOT_CLASS);
      row.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  });

  hydrateCardPreview(
    row,
    legacyId,
    built,
    () => pane.isConnected && activeSourceRow === row && activeMode === 'side',
  );
}

/**
 * Reacts cleanly when the user switches emailViewMode live from the popup.
 */
export function syncEmailViewMode(mode: EmailViewMode): void {
  if (!activeSourceRow) return;
  if (mode === 'full') {
    collapseInlineCard(true);
    return;
  }
  if (mode === 'smart') {
    if (isLikelyHumanEmail(activeSourceRow)) {
      collapseInlineCard(true);
      return;
    }
    if (activeMode === 'side' && activeSourceRow.isConnected) {
      toggleInlineCardForRow(activeSourceRow, 'inline');
    }
    return;
  }
  if (activeMode && activeMode !== mode && activeSourceRow.isConnected) {
    const row = activeSourceRow;
    toggleInlineCardForRow(row, mode);
  }
}

function hasInjectedRowBefore(row: HTMLElement): boolean {
  if (row.hasAttribute('data-ic-bundle-label')) return true;
  for (let prev = row.previousElementSibling; prev; prev = prev.previousElementSibling) {
    if (prev.getAttribute('data-ic-owned') === 'true') return true;
  }
  return false;
}

export function bindInlineCardExpand(getOptions: () => ExtensionOptions): void {
  currentGetOptions = getOptions;
  if (bound) return;
  bound = true;

  // Hover prefetch for near-instant inline or side-pane opening
  document.addEventListener('mouseover', (e) => {
    const mode = getOptions().emailViewMode;
    if (mode === 'full') return;
    const row = (e.target as Element | null)?.closest<HTMLElement>('div[role="main"] tr.zA');
    if (!row) return;
    if (mode === 'smart' && isLikelyHumanEmail(row)) return;
    const legacyId = getRowLegacyThreadId(row);
    if (!legacyId) return;

    if (prefetchTimer !== null) clearTimeout(prefetchTimer);
    prefetchTimer = setTimeout(() => {
      prefetchTimer = null;
      void fetchThreadPreview(legacyId);
    }, 140);
  });

  // Block Gmail's tbody mousedown/mouseup rowIndex handlers BEFORE click fires
  // (in Split / Reading Pane mode Gmail selects & opens rows on mousedown/mouseup using tr.rowIndex,
  // which is shifted whenever date headers, bundles, or inline cards sit above the clicked row).
  for (const evtType of ['mousedown', 'mouseup'] as const) {
    document.addEventListener(
      evtType,
      (e) => {
        if (e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const target = e.target as Element | null;
        if (!target || isInteractiveTarget(target)) return;

        const row = target.closest<HTMLElement>('div[role="main"] tr.zA');
        const legacyId = row ? getRowLegacyThreadId(row) : null;
        if (!row || !legacyId) return;

        const mode = getOptions().emailViewMode;
        const openInNativeGmail =
          mode === 'full' || (mode === 'smart' && isLikelyHumanEmail(row));

        if (!openInNativeGmail || hasInjectedRowBefore(row)) {
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      },
      true,
    );
  }

  document.addEventListener(
    'click',
    (e) => {
      if (e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

      const target = e.target as Element | null;
      if (!target || isInteractiveTarget(target)) return;

      const row = target.closest<HTMLElement>('div[role="main"] tr.zA');
      const legacyId = row ? getRowLegacyThreadId(row) : null;
      if (!row || !legacyId) return;

      const mode = getOptions().emailViewMode;
      const openInNativeGmail =
        mode === 'full' || (mode === 'smart' && isLikelyHumanEmail(row));

      if (openInNativeGmail) {
        // Gmail resolves native row clicks by tr.rowIndex in tbody, which shifts whenever
        // date headers, bundle rows, or inline cards are injected above the clicked row.
        // Route directly by data-legacy-thread-id so the exact clicked email always opens.
        if (hasInjectedRowBefore(row)) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          collapseInlineCard(false);
          window.location.hash = buildThreadHash(legacyId);
        }
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      toggleInlineCardForRow(row, mode === 'smart' ? 'inline' : mode);
    },
    true,
  );

  document.addEventListener('keydown', (e) => {
    if (isAttachmentLightboxOpen() || isTriageFlowActive()) return;

    if (e.key === 'Escape' && (activeCardRow || activeSidePane)) {
      e.preventDefault();
      collapseInlineCard(true);
      return;
    }

    const target = e.target as HTMLElement | null;
    const inEditable = Boolean(
      target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable),
    );
    if (inEditable) return;

    // Single-key triage & j/k/Arrow stepping while an inline card or right side pane is open
    if (activeSourceRow && activeMode && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const container = activeMode === 'side' ? activeSidePane : activeCardRow;
      if (container?.isConnected) {
        const key = e.key.toLowerCase();
        if (key === 'j' || e.key === 'ArrowDown') {
          const next = findAdjacentRow(activeSourceRow, 1);
          if (next && next !== activeSourceRow) {
            e.preventDefault();
            e.stopPropagation();
            toggleInlineCardForRow(next, activeMode);
          }
          return;
        }
        if (key === 'k' || e.key === 'ArrowUp') {
          const prev = findAdjacentRow(activeSourceRow, -1);
          if (prev && prev !== activeSourceRow) {
            e.preventDefault();
            e.stopPropagation();
            toggleInlineCardForRow(prev, activeMode);
          }
          return;
        }
        if (key === 'e' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          container.querySelector<HTMLButtonElement>('.ic-inline-done')?.click();
          return;
        }
        if (e.key === '#') {
          e.preventDefault();
          e.stopPropagation();
          container.querySelector<HTMLButtonElement>('.ic-inline-trash')?.click();
          return;
        }
        if (key === 's' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          container.querySelector<HTMLButtonElement>('.ic-inline-snooze')?.click();
          return;
        }
        if (key === 'p' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          container.querySelector<HTMLButtonElement>('.ic-inline-pin')?.click();
          return;
        }
        if (key === 'u' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          container.querySelector<HTMLButtonElement>('.ic-inline-unread')?.click();
          return;
        }
        if (key === 'r' && !e.shiftKey) {
          const replyBtn = container.querySelector<HTMLButtonElement>('.ic-inline-reply-primary');
          if (replyBtn) {
            e.preventDefault();
            e.stopPropagation();
            replyBtn.click();
          }
          return;
        }
      }
    }

    if (e.key !== ' ' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const mode = getOptions().emailViewMode;
    if (mode === 'full') return;

    if (target?.closest(`.${INLINE_ROW_CLASS}, .${SIDE_PANE_CLASS}`)) {
      return;
    }

    const activeRow =
      document.querySelector<HTMLElement>('div[role="main"] tr.zA:hover') ??
      document.querySelector<HTMLElement>('div[role="main"] tr.zA.btb') ??
      document.querySelector<HTMLElement>('div[role="main"] tr.zA.x7');
    if (activeRow) {
      e.preventDefault();
      e.stopPropagation();
      toggleInlineCardForRow(activeRow, mode === 'smart' ? undefined : mode);
    }
  });
}
