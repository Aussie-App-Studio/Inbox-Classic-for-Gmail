import { createEl, pickPrimaryParticipant } from './dom';
import { toggleInlineCardForRow } from './inline-card';
import { toSearchHash } from './routing';
import { openRuleHelperModal } from './rule-helper';
import { getVisibleThreadListContainers } from './selectors';
import { showToast } from './toast';

const VIP_STORAGE_KEY = 'icVipSenders';
const CARD_CLASS = 'ic-sender-card';
const VIP_ATTR = 'data-ic-vip';
const SHOW_DELAY_MS = 420;
const HIDE_DELAY_MS = 180;

let vipSet = new Set<string>();
let vipStoreInitialized = false;
let hoverBound = false;
let activeCard: HTMLElement | null = null;
let showTimer: ReturnType<typeof setTimeout> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let onVipChangeCallback: (() => void) | null = null;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function getStorageArea(): chrome.storage.StorageArea | null {
  if (typeof chrome === 'undefined' || !chrome.storage) return null;
  return chrome.storage.sync ?? chrome.storage.local ?? null;
}

async function persistVips(): Promise<void> {
  const list = Array.from(vipSet);
  const area = getStorageArea();
  if (!area) return;
  try {
    await area.set({ [VIP_STORAGE_KEY]: list });
  } catch {
    await chrome.storage.local.set({ [VIP_STORAGE_KEY]: list }).catch(() => {});
  }
}

export async function initVipStore(onChange: () => void): Promise<void> {
  onVipChangeCallback = onChange;
  if (vipStoreInitialized) return;
  vipStoreInitialized = true;

  const area = getStorageArea();
  if (area) {
    try {
      const res = await area.get(VIP_STORAGE_KEY);
      if (Array.isArray(res[VIP_STORAGE_KEY])) {
        vipSet = new Set((res[VIP_STORAGE_KEY] as string[]).map(normalizeEmail).filter(Boolean));
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if ((areaName === 'sync' || areaName === 'local') && changes[VIP_STORAGE_KEY]) {
        const val = changes[VIP_STORAGE_KEY].newValue;
        vipSet = new Set(Array.isArray(val) ? (val as string[]).map(normalizeEmail).filter(Boolean) : []);
        onChange();
      }
    });
  }
}

export function isVipSender(email: string): boolean {
  const norm = normalizeEmail(email);
  return norm ? vipSet.has(norm) : false;
}

export function getVipSenders(): string[] {
  return Array.from(vipSet);
}

export async function toggleVipSender(email: string): Promise<boolean> {
  const norm = normalizeEmail(email);
  if (!norm) return false;
  let nowVip: boolean;
  if (vipSet.has(norm)) {
    vipSet.delete(norm);
    nowVip = false;
  } else {
    vipSet.add(norm);
    nowVip = true;
  }
  await persistVips();
  syncVipRowBadges();
  onVipChangeCallback?.();
  return nowVip;
}

export function syncVipRowBadges(): void {
  const containers = getVisibleThreadListContainers();
  for (const tbody of containers) {
    for (const row of tbody.querySelectorAll<HTMLElement>(':scope > tr.zA:not(.ic-bundle-row)')) {
      const primary = pickPrimaryParticipant(row);
      const vip = Boolean(primary.email && isVipSender(primary.email));
      if (vip) {
        if (row.getAttribute(VIP_ATTR) !== 'true') {
          row.setAttribute(VIP_ATTR, 'true');
        }
      } else if (row.hasAttribute(VIP_ATTR)) {
        row.removeAttribute(VIP_ATTR);
      }
    }
  }
}

export function hideSenderMiniCard(): void {
  if (showTimer !== null) {
    clearTimeout(showTimer);
    showTimer = null;
  }
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (activeCard) {
    activeCard.remove();
    activeCard = null;
  }
}

function scheduleHide(): void {
  if (hideTimer !== null) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = null;
    hideSenderMiniCard();
  }, HIDE_DELAY_MS);
}

function cancelHide(): void {
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function findRecentThreadsForSender(email: string, name: string): Array<{ row: HTMLElement; subject: string }> {
  const normEmail = normalizeEmail(email);
  const normName = name.trim().toLowerCase();
  const matches: Array<{ row: HTMLElement; subject: string }> = [];

  for (const row of document.querySelectorAll<HTMLElement>('div[role="main"] tr.zA:not(.ic-bundle-row)')) {
    const p = pickPrimaryParticipant(row);
    const same =
      (normEmail && normalizeEmail(p.email) === normEmail) ||
      (!normEmail && normName && p.name.trim().toLowerCase() === normName);
    if (!same) continue;
    const subject = row.querySelector('.y6')?.textContent?.trim() || '(No subject)';
    matches.push({ row, subject });
    if (matches.length >= 3) break;
  }
  return matches;
}

function openSenderMiniCard(anchor: HTMLElement, row: HTMLElement): void {
  const primary = pickPrimaryParticipant(row);
  if (!primary.name && !primary.email) return;

  hideSenderMiniCard();

  const displayName = primary.name || primary.email;
  const initial = (displayName[0] || '?').toUpperCase();
  const email = primary.email;
  let isVip = isVipSender(email);

  const avatarEl = createEl('div', 'ic-sender-card-avatar', {}, [initial]);
  const nameEl = createEl('div', 'ic-sender-card-name', {}, [displayName]);
  const emailBtn = email
    ? createEl(
        'button',
        'ic-sender-card-email',
        { type: 'button', title: 'Click to copy email address' },
        [email],
      )
    : null;
  emailBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      void navigator.clipboard?.writeText(email);
    } catch {
      // Ignore clipboard restrictions
    }
    showToast(`Copied ${email}`);
  });

  const vipBtn = email
    ? (createEl(
        'button',
        `ic-sender-card-vip${isVip ? ' is-vip' : ''}`,
        {
          type: 'button',
          title: isVip
            ? 'VIP sender — bypasses quiet hours & highlighted in inbox'
            : 'Mark as VIP sender',
        },
        [isVip ? '★ VIP' : '☆ VIP'],
      ) as HTMLButtonElement)
    : null;

  vipBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    void toggleVipSender(email).then((nowVip) => {
      isVip = nowVip;
      vipBtn.classList.toggle('is-vip', nowVip);
      vipBtn.textContent = nowVip ? '★ VIP' : '☆ VIP';
      showToast(nowVip ? `${displayName} marked as VIP ★` : `Removed ${displayName} from VIPs`);
    });
  });

  const headerEl = createEl('div', 'ic-sender-card-header', {}, [
    avatarEl,
    createEl('div', 'ic-sender-card-meta', {}, [nameEl, ...(emailBtn ? [emailBtn] : [])]),
    ...(vipBtn ? [vipBtn] : []),
  ]);

  const recent = findRecentThreadsForSender(email, displayName);
  const recentSection =
    recent.length > 0
      ? createEl('div', 'ic-sender-card-recent', {}, [
          createEl('div', 'ic-sender-card-section-label', {}, [
            `Recent in view (${recent.length})`,
          ]),
          ...recent.map(({ row: targetRow, subject }) => {
            const itemBtn = createEl('button', 'ic-sender-card-thread', { type: 'button' }, [
              subject,
            ]);
            itemBtn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              hideSenderMiniCard();
              toggleInlineCardForRow(targetRow);
            });
            return itemBtn;
          }),
        ])
      : null;

  const filterBtn = createEl(
    'button',
    'ic-sender-card-action',
    { type: 'button' },
    ['Filter from sender'],
  );
  filterBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideSenderMiniCard();
    const queryTarget = email || displayName;
    window.location.hash = toSearchHash(`from:${queryTarget}`);
    showToast(`Filtering by ${queryTarget}`);
  });

  const ruleBtn = email
    ? createEl('button', 'ic-sender-card-action', { type: 'button' }, ['Auto-sort rule'])
    : null;
  ruleBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideSenderMiniCard();
    openRuleHelperModal({ senderName: displayName, senderEmail: email });
  });

  const footerEl = createEl('div', 'ic-sender-card-footer', {}, [
    ...(ruleBtn ? [ruleBtn] : []),
    filterBtn,
  ]);

  const card = createEl(
    'div',
    CARD_CLASS,
    { role: 'dialog', 'aria-label': `Sender info for ${displayName}`, 'data-ic-owned': 'true' },
    [headerEl, ...(recentSection ? [recentSection] : []), footerEl],
  );

  card.addEventListener('mouseenter', cancelHide);
  card.addEventListener('mouseleave', scheduleHide);

  document.body.appendChild(card);
  activeCard = card;

  // Position cleanly below the hovered sender cell, clamped to viewport
  const rect = anchor.getBoundingClientRect();
  const cardWidth = 300;
  const left = Math.max(12, Math.min(window.innerWidth - cardWidth - 12, rect.left));
  const top = Math.min(window.innerHeight - 220, rect.bottom + 6);
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(Math.max(68, top))}px`;
}

export function bindSenderMiniCard(): void {
  if (hoverBound) return;
  hoverBound = true;

  document.addEventListener('mouseover', (e) => {
    const target = e.target as Element | null;
    if (!target) return;
    if (target.closest(`.${CARD_CLASS}`)) {
      cancelHide();
      return;
    }

    const triggerCell = target.closest<HTMLElement>(
      'div[role="main"] tr.zA:not(.ic-bundle-row) td.oZ-x3, div[role="main"] tr.zA:not(.ic-bundle-row) td.yX',
    );
    if (!triggerCell) return;

    const row = triggerCell.closest<HTMLElement>('tr.zA');
    if (!row || row.classList.contains('ic-row-clearing')) return;

    cancelHide();
    if (showTimer !== null) clearTimeout(showTimer);
    showTimer = setTimeout(() => {
      showTimer = null;
      if (!row.isConnected) return;
      openSenderMiniCard(triggerCell, row);
    }, SHOW_DELAY_MS);
  });

  document.addEventListener('mouseout', (e) => {
    const target = e.target as Element | null;
    const related = e.relatedTarget as Element | null;
    if (related?.closest(`.${CARD_CLASS}`)) return;
    if (
      target?.closest('td.oZ-x3, td.yX') ||
      target?.closest(`.${CARD_CLASS}`)
    ) {
      if (showTimer !== null) {
        clearTimeout(showTimer);
        showTimer = null;
      }
      scheduleHide();
    }
  });

  document.addEventListener('scroll', () => hideSenderMiniCard(), true);
  document.addEventListener('mousedown', (e) => {
    if (activeCard && !(e.target as Element | null)?.closest(`.${CARD_CLASS}`)) {
      hideSenderMiniCard();
    }
  });
}
