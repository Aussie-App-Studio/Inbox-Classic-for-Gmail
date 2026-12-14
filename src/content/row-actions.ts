import type { ExtensionOptions } from '../shared/types';
import { createEl, pickPrimaryParticipant, simulateClick } from './dom';
import { createDoneIcon, createMoreVertIcon } from './icons';
import { toSearchHash } from './routing';
import { firstVisible, isVisible, queryAllFirst, queryFirst, SELECTORS } from './selectors';
import { showToast, showUndoToast } from './toast';

const MORE_BTN_CLASS = 'ic-row-more-btn';
const NATIVE_SEND_DONE_CLASS = 'ic-native-send-done-btn';
const SWIPE_MAX_PX = 124;
const SWIPE_ARM_PX = 82;
const SWIPE_COMMIT_PX = 112;
const SWIPE_COOLDOWN_MS = 550;

let bound = false;

export function triggerRowDone(row: HTMLElement): boolean {
  let btn = row.querySelector<HTMLElement>('.bqX.brq');
  if (!btn) {
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
    row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, cancelable: true }));
    btn = row.querySelector<HTMLElement>('.bqX.brq');
  }
  if (btn) {
    row.classList.add('ic-row-clearing');
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  }

  const checkbox = queryFirst(SELECTORS.rowCheckbox, row);
  if (!checkbox) return false;
  if (!row.classList.contains('x7')) {
    checkbox.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    checkbox.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    checkbox.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }
  const toolbarBtn = firstVisible(queryAllFirst(SELECTORS.archiveButtons));
  if (toolbarBtn) {
    row.classList.add('ic-row-clearing');
    toolbarBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    toolbarBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    toolbarBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  }
  return false;
}

export function triggerRowSnooze(row: HTMLElement): boolean {
  let btn = row.querySelector<HTMLElement>('.bqX.brv');
  if (!btn) {
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
    row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, cancelable: true }));
    btn = row.querySelector<HTMLElement>('.bqX.brv');
  }
  if (!btn) return false;
  btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return true;
}

export function toggleRowPin(row: HTMLElement): boolean | null {
  const pinBtn = row.querySelector<HTMLElement>('.T-KT');
  if (!pinBtn) return null;
  const wasPinned = !pinBtn.classList.contains('aXw');
  pinBtn.click();
  return !wasPinned;
}

function openRowContextMenu(row: HTMLElement, x: number, y: number): void {
  row.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
      buttons: 2,
      clientX: x,
      clientY: y,
    }),
  );
}

function attachMoreButton(row: HTMLElement): void {
  const actionsList = queryFirst(SELECTORS.rowHoverActionsList, row);
  if (!actionsList || actionsList.querySelector(`.${MORE_BTN_CLASS}`)) return;

  const moreBtn = createEl(
    'li',
    `bqX ${MORE_BTN_CLASS}`,
    {
      role: 'button',
      tabindex: '0',
      'aria-label': 'More actions',
      title: 'More actions (Reply, Mark unread, Mute, Label…)',
      'data-ic-owned': 'true',
    },
    [createMoreVertIcon(18)],
  );

  for (const type of ['mousedown', 'mouseup', 'dblclick'] as const) {
    moreBtn.addEventListener(type, (e) => e.stopPropagation());
  }

  const trigger = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    const rect = moreBtn.getBoundingClientRect();
    openRowContextMenu(row, rect.left + rect.width / 2, rect.bottom);
  };

  moreBtn.addEventListener('click', trigger);
  moreBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') trigger(e);
  });

  actionsList.appendChild(moreBtn);
}

/**
 * Measures the visible hover action buttons on the hovered row and places
 * the Pin directly in front of the first action (Pin | Snooze | Trash | Done | More).
 */
function positionRowPin(row: HTMLElement): void {
  const buttons = Array.from(row.querySelectorAll<HTMLElement>('ul.bqY > li')).filter(
    (li) => li.getClientRects().length > 0,
  );
  if (buttons.length === 0) return;

  const firstLeft = Math.min(...buttons.map((li) => li.getBoundingClientRect().left));
  const rowRight = row.getBoundingClientRect().right;
  const pinRightPx = Math.max(48, Math.round(rowRight - firstLeft + 8));
  const value = `${pinRightPx}px`;

  if (row.style.getPropertyValue('--ic-pin-right') !== value) {
    row.style.setProperty('--ic-pin-right', value);
  }
}

/**
 * Clears Gmail's sticky hover-action classes (buL / bz5) left behind when a user
 * dismisses the Snooze picker by clicking outside.
 */
function clearStickyHoverState(): void {
  const stale = document.querySelectorAll('tr.zA.buL, tr.zA li.bqX.bz5');
  if (stale.length === 0) return;

  const hasOpenMenu = Array.from(document.querySelectorAll('[role="menu"]')).some(isVisible);
  if (hasOpenMenu) return;

  for (const el of stale) {
    el.classList.remove('buL', 'bz5');
  }
}

export function bindRowHoverActions(getOptions: () => ExtensionOptions): void {
  if (bound) return;
  bound = true;

  document.addEventListener('mouseover', (e) => {
    clearStickyHoverState();
    if (!getOptions().rowHoverActions) return;

    const target = e.target as Element | null;
    const row = target?.closest<HTMLElement>('tr.zA');
    if (!row) return;

    // Ensure native Importance chevron always has a crisp hover tooltip
    const impBtn = row.querySelector<HTMLElement>('td.WA .pG');
    const impAria = impBtn?.getAttribute('aria-label')?.trim();
    if (impBtn && impAria && !impBtn.title) {
      impBtn.title = `${impAria} (Click to teach Gmail)`;
    }

    // Clarify that our Done checkmark archives the email (removes from Inbox, keeps in Done / All Mail)
    const doneBtn = row.querySelector<HTMLElement>('ul.bqY .bqX.brq');
    if (doneBtn) {
      const doneTip = 'Done (Archive — removes from Inbox, keeps in Done / All Mail)';
      if (doneBtn.getAttribute('data-tooltip') !== doneTip) {
        doneBtn.setAttribute('data-tooltip', doneTip);
        doneBtn.setAttribute('aria-label', 'Done (Archive)');
        doneBtn.title = doneTip;
      }
    }

    attachMoreButton(row);
    // Gmail lazily populates ul.bqY on first hover
    requestAnimationFrame(() => {
      if (!row.isConnected) return;
      attachMoreButton(row);
      positionRowPin(row);
    });
  });

  // Smooth slide/fade + toast feedback when clicking Done (✓) on a row
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as Element | null;

      // Alt+Click on Sender Name or Avatar filters all mail from that sender
      if (e.altKey) {
        const senderOrAvatar = target?.closest<HTMLElement>('tr.zA td.oZ-x3, tr.zA td.yX');
        const altRow = senderOrAvatar?.closest<HTMLElement>('tr.zA');
        if (altRow) {
          const primary = pickPrimaryParticipant(altRow);
          const email = primary.email || primary.name;
          if (email) {
            e.preventDefault();
            e.stopPropagation();
            window.location.hash = toSearchHash(`from:${email}`);
            showToast(`Filtering by ${email}`);
            return;
          }
        }
      }

      const doneBtn = target?.closest('.bqX.brq');
      const row = doneBtn?.closest<HTMLElement>('tr.zA');
      if (row) {
        row.classList.add('ic-row-clearing');
        showUndoToast('Marked as done');
        return;
      }

      // One-click copy for sender email address inside opened conversations
      const emailSpan = target?.closest<HTMLElement>('div[role="main"] .go');
      if (emailSpan) {
        const email = emailSpan.textContent?.replace(/[<>]/g, '').trim() ?? '';
        if (email.includes('@')) {
          e.stopPropagation();
          try {
            void navigator.clipboard?.writeText(email);
          } catch {
            // Ignore clipboard restrictions
          }
          showToast(`Copied ${email}`);
        }
      }
    },
    true,
  );

  bindTrackpadSwipeGestures();
}

function bindTrackpadSwipeGestures(): void {
  let swipeRow: HTMLElement | null = null;
  let swipeOffset = 0;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let cooldownUntil = 0;

  const resetRowVisual = (row: HTMLElement | null): void => {
    if (!row) return;
    row.style.transform = '';
    row.classList.remove('ic-swiping');
    row.removeAttribute('data-ic-swipe');
    row.removeAttribute('data-ic-swipe-armed');
  };

  const commitOrSnapBack = (): void => {
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
    const row = swipeRow;
    const offset = swipeOffset;
    swipeRow = null;
    swipeOffset = 0;
    if (!row || !row.isConnected) return;

    if (offset >= SWIPE_ARM_PX) {
      cooldownUntil = Date.now() + SWIPE_COOLDOWN_MS;
      resetRowVisual(row);
      if (triggerRowDone(row)) {
        showUndoToast('Marked as done');
      }
      return;
    }

    if (offset <= -SWIPE_ARM_PX) {
      cooldownUntil = Date.now() + SWIPE_COOLDOWN_MS;
      resetRowVisual(row);
      if (!triggerRowSnooze(row)) {
        showToast('Hover row to snooze');
      }
      return;
    }

    resetRowVisual(row);
  };

  document.addEventListener(
    'wheel',
    (e) => {
      if (Date.now() < cooldownUntil) return;
      if (e.ctrlKey || e.metaKey) return;
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX < 3 || absX < absY * 1.35) return;

      const target = e.target as Element | null;
      if (!target || target.closest('.ic-inline-card-row, .ic-side-pane, .ic-lightbox-backdrop')) {
        return;
      }
      const row = target.closest<HTMLElement>('div[role="main"] tr.zA:not(.ic-bundle-row)');
      if (!row || row.classList.contains('ic-row-clearing')) return;

      if (swipeRow && swipeRow !== row) {
        resetRowVisual(swipeRow);
        swipeOffset = 0;
      }
      swipeRow = row;

      // Natural horizontal trackpad drag: swipe right => positive offset (Done), swipe left => negative (Snooze)
      swipeOffset = Math.max(-SWIPE_MAX_PX, Math.min(SWIPE_MAX_PX, swipeOffset - e.deltaX * 0.72));

      if (Math.abs(swipeOffset) > 10) {
        e.preventDefault();
      }

      row.classList.add('ic-swiping');
      row.style.transform = `translateX(${Math.round(swipeOffset)}px)`;
      const dir = swipeOffset >= 0 ? 'done' : 'snooze';
      row.setAttribute('data-ic-swipe', dir);
      if (Math.abs(swipeOffset) >= SWIPE_ARM_PX) {
        row.setAttribute('data-ic-swipe-armed', 'true');
      } else {
        row.removeAttribute('data-ic-swipe-armed');
      }

      if (Math.abs(swipeOffset) >= SWIPE_COMMIT_PX) {
        commitOrSnapBack();
        return;
      }

      if (settleTimer !== null) clearTimeout(settleTimer);
      settleTimer = setTimeout(commitOrSnapBack, 145);
    },
    { passive: false },
  );
}

function triggerSendAndArchive(composer: HTMLElement, sendBtn: HTMLElement): void {
  simulateClick(sendBtn);
  setTimeout(() => {
    const archiveBtn = firstVisible(queryAllFirst(SELECTORS.archiveButtons));
    if (archiveBtn) {
      simulateClick(archiveBtn);
      showToast('Sent & marked as done (Archived)');
    } else if (!composer.isConnected) {
      showToast('Sent');
    }
  }, 420);
}

/**
 * Enhances Gmail's native conversation view with:
 * 1. Clear "Done (Archive)" tooltip on the conversation toolbar checkmark
 * 2. A native "Send & Done" (Send & Archive) button + Ctrl+Shift+Enter shortcut inside .M9 reply boxes
 */
export function syncConversationEnhancements(): void {
  // 1. Clarify the conversation toolbar Done (Archive) button tooltip
  for (const btn of queryAllFirst(SELECTORS.archiveButtons)) {
    const tip = 'Done (Archive — removes from Inbox, keeps in Done / All Mail)';
    if (btn.getAttribute('data-tooltip') !== tip) {
      btn.setAttribute('data-tooltip', tip);
      btn.title = tip;
    }
  }

  // 2. Inject "Send & Done" beside Gmail's Send button inside in-thread .M9 reply composers
  const composers = document.querySelectorAll<HTMLElement>('div[role="main"] .M9');
  for (const composer of composers) {
    if (composer.querySelector(`.${NATIVE_SEND_DONE_CLASS}`)) continue;

    // Skip if Gmail's own built-in "Send & Archive" button is already active in this composer
    const hasNativeSendArchive = Boolean(
      composer.querySelector('[role="button"][data-tooltip*="archive" i], [role="button"][aria-label*="archive" i]'),
    );
    if (hasNativeSendArchive) continue;

    const sendBtn = Array.from(
      composer.querySelectorAll<HTMLElement>(
        '[role="button"].T-I.aoO, [role="button"][data-tooltip^="Send" i], [role="button"][aria-label^="Send" i]',
      ),
    ).find((el) => {
      const lbl = `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-tooltip') ?? ''}`.toLowerCase();
      return !lbl.includes('more send') && !lbl.includes('schedule');
    });
    if (!sendBtn) continue;

    const anchor = sendBtn.closest<HTMLElement>('.dC') ?? sendBtn;
    const sendDoneBtn = createEl(
      'button',
      NATIVE_SEND_DONE_CLASS,
      {
        type: 'button',
        title: 'Send reply & mark as done / Archive (Ctrl+Shift+Enter)',
        'aria-label': 'Send and mark as done (Archive)',
        'data-ic-owned': 'true',
      },
      [createDoneIcon(16), 'Send & Done'],
    );
    sendDoneBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerSendAndArchive(composer, sendBtn);
    });

    anchor.insertAdjacentElement('afterend', sendDoneBtn);

    // Also support Ctrl+Shift+Enter inside this native reply composer
    if (composer.dataset.icSendDoneKeyBound !== 'true') {
      composer.dataset.icSendDoneKeyBound = 'true';
      composer.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          triggerSendAndArchive(composer, sendBtn);
        }
      });
    }
  }
}
