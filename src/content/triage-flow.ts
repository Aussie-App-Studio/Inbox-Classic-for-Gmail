import { createEl, pickPrimaryParticipant } from './dom';
import { collapseInlineCard, toggleInlineCardForRow } from './inline-card';
import { isAttachmentLightboxOpen } from './lightbox';
import { getViewHash, isInboxListHash } from './routing';
import { toggleRowPin, triggerRowDone, triggerRowSnooze } from './row-actions';
import { getHeaderActionsContainer, getVisibleThreadListContainers, isVisible } from './selectors';
import { saveToSomeday } from './someday-and-saved';
import { getRowLegacyThreadId } from './thread-preview';
import { showToast } from './toast';

const HUD_CLASS = 'ic-triage-hud';
const HEADER_BTN_CLASS = 'ic-triage-header-btn';
const ROOT_ACTIVE_CLASS = 'ic-triage-active';
const CURRENT_ROW_CLASS = 'ic-triage-current';

let bound = false;
let active = false;
let hudEl: HTMLElement | null = null;
let queue: HTMLElement[] = [];
let currentIndex = 0;
let initialTotal = 0;
let clearedCount = 0;

export function isTriageFlowActive(): boolean {
  return active;
}

function collectTriageCandidates(): HTMLElement[] {
  const containers = getVisibleThreadListContainers();
  const rows: HTMLElement[] = [];
  for (const tbody of containers) {
    for (const row of tbody.querySelectorAll<HTMLElement>(':scope > tr.zA:not(.ic-bundle-row)')) {
      if (row.classList.contains('ic-row-clearing')) continue;
      if (!isVisible(row)) continue;
      if (!getRowLegacyThreadId(row)) continue;
      rows.push(row);
    }
  }
  return rows;
}

function clearCurrentRowHighlight(): void {
  for (const el of document.querySelectorAll(`.${CURRENT_ROW_CLASS}`)) {
    el.classList.remove(CURRENT_ROW_CLASS);
  }
}

function pruneDisconnectedQueue(): void {
  queue = queue.filter((r) => r.isConnected && !r.classList.contains('ic-row-clearing'));
  if (currentIndex >= queue.length) {
    currentIndex = Math.max(0, queue.length - 1);
  }
}

function updateHud(): void {
  if (!hudEl) return;
  const remaining = queue.length;
  const pct =
    initialTotal > 0
      ? Math.min(100, Math.round((clearedCount / initialTotal) * 100))
      : 100;

  const progressFill = hudEl.querySelector<HTMLElement>('.ic-triage-progress-fill');
  if (progressFill) progressFill.style.width = `${pct}%`;

  const counterEl = hudEl.querySelector<HTMLElement>('.ic-triage-counter');
  const keysEl = hudEl.querySelector<HTMLElement>('.ic-triage-keys');

  if (remaining === 0) {
    if (counterEl) {
      counterEl.textContent = `🎉 All caught up! Cleared ${clearedCount} email${clearedCount === 1 ? '' : 's'}`;
    }
    if (keysEl) keysEl.hidden = true;
    return;
  }

  if (keysEl) keysEl.hidden = false;
  if (counterEl) {
    counterEl.textContent = `${currentIndex + 1} of ${remaining} · ${clearedCount} cleared`;
  }
}

function focusCurrentRow(): void {
  pruneDisconnectedQueue();
  clearCurrentRowHighlight();
  updateHud();

  const row = queue[currentIndex];
  if (!row) {
    collapseInlineCard(false);
    return;
  }

  row.classList.add(CURRENT_ROW_CLASS);
  // Open in inline mode if not already open for this row
  if (!row.classList.contains('ic-inline-expanded')) {
    toggleInlineCardForRow(row, 'inline');
  }
  row.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
}

function performDone(): void {
  pruneDisconnectedQueue();
  const row = queue[currentIndex];
  if (!row) return;
  collapseInlineCard(false);
  triggerRowDone(row);
  queue.splice(currentIndex, 1);
  clearedCount++;
  showToast('Marked as done');
  focusCurrentRow();
}

function performSnooze(): void {
  pruneDisconnectedQueue();
  const row = queue[currentIndex];
  if (!row) return;
  if (!triggerRowSnooze(row)) {
    showToast('Hover row to snooze');
  }
}

function performPin(): void {
  pruneDisconnectedQueue();
  const row = queue[currentIndex];
  if (!row) return;
  const pinned = toggleRowPin(row);
  if (pinned !== null) {
    showToast(pinned ? 'Pinned' : 'Unpinned');
    if (currentIndex < queue.length - 1) {
      currentIndex++;
      focusCurrentRow();
    }
  }
}

function performSomeday(): void {
  pruneDisconnectedQueue();
  const row = queue[currentIndex];
  if (!row) return;
  const legacyId = getRowLegacyThreadId(row);
  const subject = row.querySelector('.y6')?.textContent?.trim() || '(No subject)';
  const sender = pickPrimaryParticipant(row).name || pickPrimaryParticipant(row).email;
  collapseInlineCard(false);
  if (legacyId) {
    void saveToSomeday({ id: legacyId, subject, sender });
  }
  triggerRowDone(row);
  queue.splice(currentIndex, 1);
  clearedCount++;
  showToast('Moved to Someday');
  focusCurrentRow();
}

function performReplyFocus(): void {
  const replyBtn = document.querySelector<HTMLButtonElement>('.ic-inline-reply-primary');
  if (replyBtn) {
    replyBtn.click();
    return;
  }
  const input = document.querySelector<HTMLInputElement>('.ic-inline-reply-input');
  if (input) {
    input.focus();
  }
}

function stepQueue(delta: number): void {
  pruneDisconnectedQueue();
  if (queue.length === 0) return;
  currentIndex = (currentIndex + delta + queue.length) % queue.length;
  focusCurrentRow();
}

function buildHud(): HTMLElement {
  const makeKeyBtn = (kbd: string, label: string, onClick: () => void): HTMLButtonElement => {
    const btn = createEl(
      'button',
      'ic-triage-key-btn',
      { type: 'button', title: `${label} (${kbd})` },
      [createEl('kbd', '', {}, [kbd]), ` ${label}`],
    );
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return btn;
  };

  const keysEl = createEl('div', 'ic-triage-keys', {}, [
    makeKeyBtn('E', 'Done', performDone),
    makeKeyBtn('H', 'Snooze', performSnooze),
    makeKeyBtn('P', 'Pin', performPin),
    makeKeyBtn('S', 'Someday', performSomeday),
    makeKeyBtn('R', 'Reply', performReplyFocus),
    makeKeyBtn('J', 'Skip', () => stepQueue(1)),
  ]);

  const exitBtn = createEl(
    'button',
    'ic-triage-exit-btn',
    { type: 'button', title: 'Exit Focus Triage (Esc)' },
    ['Exit'],
  );
  exitBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    stopTriageFlow();
  });

  const counterEl = createEl('span', 'ic-triage-counter');
  const titleWrap = createEl('div', 'ic-triage-title-wrap', {}, [
    createEl('span', 'ic-triage-badge', {}, ['⚡ Focus Triage']),
    counterEl,
  ]);

  const topRow = createEl('div', 'ic-triage-hud-row', {}, [titleWrap, keysEl, exitBtn]);
  const progressBar = createEl('div', 'ic-triage-progress', {}, [
    createEl('div', 'ic-triage-progress-fill'),
  ]);

  return createEl(
    'div',
    HUD_CLASS,
    {
      role: 'region',
      'aria-label': 'Focus Triage Sprint',
      'data-ic-owned': 'true',
    },
    [topRow, progressBar],
  );
}

export function startTriageFlow(): boolean {
  if (active) return true;
  const candidates = collectTriageCandidates();
  if (candidates.length === 0) {
    showToast("Nothing to triage right now — you're caught up!");
    return false;
  }

  active = true;
  queue = candidates;
  initialTotal = candidates.length;
  clearedCount = 0;
  currentIndex = 0;

  document.documentElement.classList.add(ROOT_ACTIVE_CLASS);
  hudEl = buildHud();
  document.body.appendChild(hudEl);

  const headerBtn = document.querySelector<HTMLElement>(`.${HEADER_BTN_CLASS}`);
  headerBtn?.classList.add('is-active');

  focusCurrentRow();
  return true;
}

export function stopTriageFlow(): void {
  if (!active) return;
  active = false;
  queue = [];
  currentIndex = 0;
  document.documentElement.classList.remove(ROOT_ACTIVE_CLASS);
  clearCurrentRowHighlight();
  hudEl?.remove();
  hudEl = null;

  const headerBtn = document.querySelector<HTMLElement>(`.${HEADER_BTN_CLASS}`);
  headerBtn?.classList.remove('is-active');
}

export function toggleTriageFlow(): boolean {
  if (active) {
    stopTriageFlow();
    showToast('Focus Triage ended');
    return false;
  }
  return startTriageFlow();
}

export function syncTriageHeaderButton(): void {
  const inInbox = isInboxListHash(getViewHash());
  const existing = document.querySelector<HTMLElement>(`.${HEADER_BTN_CLASS}`);
  if (!inInbox) {
    existing?.remove();
    if (active) stopTriageFlow();
    return;
  }

  if (existing) {
    existing.classList.toggle('is-active', active);
    return;
  }

  const actions = getHeaderActionsContainer();
  if (!actions) return;

  const btn = createEl(
    'button',
    HEADER_BTN_CLASS,
    {
      type: 'button',
      title: 'Focus Triage Sprint — clear emails one card at a time (Shift+Space)',
      'aria-label': 'Focus Triage Sprint',
      'data-ic-owned': 'true',
    },
    ['⚡ Triage'],
  );
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleTriageFlow();
  });

  actions.prepend(btn);
}

export function bindTriageFlow(): void {
  if (bound) return;
  bound = true;

  window.addEventListener('hashchange', () => {
    if (active && !isInboxListHash(getViewHash())) {
      stopTriageFlow();
    }
  });

  document.addEventListener(
    'keydown',
    (e) => {
      if (isAttachmentLightboxOpen()) return;

      const target = e.target as HTMLElement | null;
      const inInput = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );

      // Shift+Space toggles Focus Triage Sprint
      if (e.shiftKey && e.key === ' ' && !e.altKey && !e.ctrlKey && !e.metaKey && !inInput) {
        if (isInboxListHash(getViewHash()) || active) {
          e.preventDefault();
          e.stopImmediatePropagation();
          toggleTriageFlow();
        }
        return;
      }

      if (!active) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        stopTriageFlow();
        return;
      }

      if (inInput || e.altKey || e.ctrlKey || e.metaKey) return;

      const key = e.key.toLowerCase();
      if (key === 'e') {
        e.preventDefault();
        e.stopImmediatePropagation();
        performDone();
      } else if (key === 'h') {
        e.preventDefault();
        e.stopImmediatePropagation();
        performSnooze();
      } else if (key === 'p') {
        e.preventDefault();
        e.stopImmediatePropagation();
        performPin();
      } else if (key === 's') {
        e.preventDefault();
        e.stopImmediatePropagation();
        performSomeday();
      } else if (key === 'r') {
        e.preventDefault();
        e.stopImmediatePropagation();
        performReplyFocus();
      } else if (key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        stepQueue(1);
      } else if (key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopImmediatePropagation();
        stepQueue(-1);
      }
    },
    true,
  );
}
