import { CLASSIC_PRESET_KEYS, CLASSIC_PRESET_VALUES } from '../shared/defaults';
import { loadOptions, saveOptions } from '../shared/storage';
import type {
  DiagnosticsReport,
  EmailViewMode,
  ExtensionOptions,
  QuickReminderMode,
  ReminderTreatment,
  ThemeMode,
} from '../shared/types';

const BOOL_IDS: Array<keyof ExtensionOptions> = [
  'classicPreset',
  'trashOnSweep',
  'showAvatars',
  'gravatar',
  'dateGrouping',
  'hideRowDates',
  'pinnedToggle',
  'rowHoverActions',
  'photoThumbnails',
  'emailBundling',
  'bundleSingleEmails',
  'bundleInToday',
  'bundlePurchases',
  'bundleTravel',
  'bundleFinance',
  'bundleQuietHours',
  'hideAiInbox',
  'hideAllMail',
  'hideMeetChat',
];

let currentThemeMode: ThemeMode = 'light';
let currentEmailViewMode: EmailViewMode = 'full';
let saveBadgeTimer: ReturnType<typeof setTimeout> | null = null;

function getInput(key: keyof ExtensionOptions): HTMLInputElement | null {
  return document.getElementById(`opt-${key}`) as HTMLInputElement | null;
}

function getSelect(
  key: 'reminderTreatment' | 'quickReminderMode',
): HTMLSelectElement | null {
  return document.getElementById(`opt-${key}`) as HTMLSelectElement | null;
}

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'auto' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

function syncSegmentedGroup(groupKey: 'themeMode' | 'emailViewMode', activeValue: string): void {
  const group = document.querySelector<HTMLElement>(`[data-seg-for="${groupKey}"]`);
  if (!group) return;
  for (const btn of group.querySelectorAll<HTMLButtonElement>('[data-value]')) {
    const selected = btn.dataset.value === activeValue;
    btn.classList.toggle('is-selected', selected);
    btn.setAttribute('aria-checked', String(selected));
  }
}

function renderOptions(opts: ExtensionOptions): void {
  for (const key of BOOL_IDS) {
    const el = getInput(key);
    if (el) el.checked = Boolean(opts[key]);
  }

  currentThemeMode = opts.themeMode;
  currentEmailViewMode = opts.emailViewMode;
  syncSegmentedGroup('themeMode', opts.themeMode);
  syncSegmentedGroup('emailViewMode', opts.emailViewMode);

  const remSel = getSelect('reminderTreatment');
  if (remSel) remSel.value = opts.reminderTreatment;
  const quickSel = getSelect('quickReminderMode');
  if (quickSel) quickSel.value = opts.quickReminderMode;

  document.documentElement.classList.toggle('dark-mode', resolveDark(opts.themeMode));

  const status = document.getElementById('preset-status');
  const badge = document.getElementById('customize-badge');
  if (status) {
    status.textContent = opts.classicPreset
      ? 'On — classic Google Inbox defaults'
      : 'Custom — toggle on to restore Classic defaults';
  }
  if (badge) {
    badge.textContent = opts.classicPreset ? 'Classic' : 'Custom';
  }

  const gravatarInput = getInput('gravatar');
  if (gravatarInput) {
    gravatarInput.disabled = !opts.showAvatars;
  }
}

function readControls(): ExtensionOptions {
  const result = {} as Record<string, unknown>;
  for (const key of BOOL_IDS) {
    const el = getInput(key);
    if (el) result[key] = el.checked;
  }
  result.themeMode = currentThemeMode;
  result.darkMode = currentThemeMode === 'dark';
  result.emailViewMode = currentEmailViewMode;
  result.inlineCardExpand = currentEmailViewMode !== 'full';
  result.reminderTreatment = (getSelect('reminderTreatment')?.value ?? 'containing-word') as ReminderTreatment;
  result.quickReminderMode = (getSelect('quickReminderMode')?.value ?? 'gmail-sync') as QuickReminderMode;
  return result as unknown as ExtensionOptions;
}

function showSaved(msg = 'Saved ✓'): void {
  const el = document.getElementById('save-status');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-saved');
  if (saveBadgeTimer !== null) clearTimeout(saveBadgeTimer);
  saveBadgeTimer = setTimeout(() => {
    el.textContent = 'Live-synced';
    el.classList.remove('is-saved');
    saveBadgeTimer = null;
  }, 1600);
}

function setupTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab'));
  const panels = new Map<string, HTMLElement>();
  for (const id of ['settings', 'shortcuts', 'diagnostics']) {
    const el = document.getElementById(`panel-${id}`);
    if (el) panels.set(id, el);
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab ?? 'settings';
      for (const t of tabs) {
        const active = t.dataset.tab === target;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      }
      for (const [id, panel] of panels) {
        panel.hidden = id !== target;
      }
      if (target === 'diagnostics') {
        void runGmailDiagnostics();
      }
    });
  }
}

function renderDiagnostics(report: DiagnosticsReport): void {
  const summary = document.getElementById('diag-summary');
  const list = document.getElementById('diag-list');
  if (!summary || !list) return;

  summary.textContent = `${report.viewTitle} — ${report.passed} ok, ${report.failed} failed, ${report.skipped} skipped`;
  list.replaceChildren();

  for (const check of report.checks) {
    const item = document.createElement('div');
    item.className = 'diag-item';

    const dot = document.createElement('span');
    dot.className = `diag-dot ${check.skipped ? 'skip' : check.matched ? 'ok' : 'fail'}`;

    const meta = document.createElement('div');
    meta.className = 'diag-meta';

    const feat = document.createElement('div');
    feat.className = 'diag-feature';
    feat.textContent = `${check.feature}${check.skipped ? '' : ` (${check.count})`}`;

    const sel = document.createElement('div');
    sel.className = 'diag-selector';
    sel.textContent = check.note ?? check.selector;

    meta.append(feat, sel);
    item.append(dot, meta);
    list.append(item);
  }
}

async function runGmailDiagnostics(): Promise<void> {
  const summary = document.getElementById('diag-summary');
  const list = document.getElementById('diag-list');
  if (!summary || !list) return;

  summary.textContent = 'Checking active Gmail tab…';
  list.replaceChildren();

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.startsWith('https://mail.google.com/')) {
      summary.textContent = 'Switch to a Gmail tab (mail.google.com) and click Run Check.';
      return;
    }
    const resp = (await chrome.tabs.sendMessage(tab.id, { type: 'RUN_DIAGNOSTICS' })) as
      | { ok: boolean; report?: DiagnosticsReport }
      | undefined;

    if (resp?.ok && resp.report) {
      renderDiagnostics(resp.report);
    } else {
      summary.textContent = 'Could not reach Inbox Classic on this Gmail tab. Try reloading Gmail once.';
    }
  } catch {
    summary.textContent = 'Content script not active on this tab yet. Reload Gmail after loading the extension.';
  }
}

async function commitChange(changedKey?: keyof ExtensionOptions): Promise<void> {
  const next = readControls();

  if (changedKey === 'classicPreset' && next.classicPreset) {
    Object.assign(next, CLASSIC_PRESET_VALUES);
  } else if (changedKey && CLASSIC_PRESET_KEYS.includes(changedKey)) {
    next.classicPreset = false;
  }

  const saved = await saveOptions(next);
  renderOptions(saved);
  showSaved('Saved ✓');
}

function setupSegmentedControls(): void {
  for (const group of document.querySelectorAll<HTMLElement>('[data-seg-for]')) {
    const key = group.dataset.segFor as 'themeMode' | 'emailViewMode';
    for (const btn of group.querySelectorAll<HTMLButtonElement>('[data-value]')) {
      btn.addEventListener('click', () => {
        const val = btn.dataset.value;
        if (!val) return;
        if (key === 'themeMode') {
          currentThemeMode = val as ThemeMode;
        } else if (key === 'emailViewMode') {
          currentEmailViewMode = val as EmailViewMode;
        }
        void commitChange(key);
      });
    }
  }
}

async function initPopup(): Promise<void> {
  const badge = document.getElementById('version-badge');
  if (badge && typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
    badge.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  setupTabs();
  setupSegmentedControls();
  document.getElementById('btn-run-diag')?.addEventListener('click', () => {
    void runGmailDiagnostics();
  });

  const initial = await loadOptions();
  renderOptions(initial);
  const customize = document.getElementById('customize-section') as HTMLDetailsElement | null;
  if (customize) customize.open = !initial.classicPreset;

  document.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target?.id?.startsWith('opt-')) return;
    const changedKey = target.id.slice('opt-'.length) as keyof ExtensionOptions;
    void commitChange(changedKey);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  void initPopup();
});
