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

function getInput(key: keyof ExtensionOptions): HTMLInputElement {
  return document.getElementById(`opt-${key}`) as HTMLInputElement;
}

function getSelect(
  key: 'reminderTreatment' | 'quickReminderMode' | 'themeMode' | 'emailViewMode',
): HTMLSelectElement {
  return document.getElementById(`opt-${key}`) as HTMLSelectElement;
}

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'auto' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

function renderOptions(opts: ExtensionOptions): void {
  for (const key of BOOL_IDS) {
    const el = getInput(key);
    if (el) el.checked = Boolean(opts[key]);
  }
  getSelect('themeMode').value = opts.themeMode;
  getSelect('emailViewMode').value = opts.emailViewMode;
  getSelect('reminderTreatment').value = opts.reminderTreatment;
  getSelect('quickReminderMode').value = opts.quickReminderMode;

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
    result[key] = getInput(key).checked;
  }
  const themeMode = getSelect('themeMode').value as ThemeMode;
  result.themeMode = themeMode;
  result.darkMode = themeMode === 'dark';
  const emailViewMode = getSelect('emailViewMode').value as EmailViewMode;
  result.emailViewMode = emailViewMode;
  result.inlineCardExpand = emailViewMode !== 'full';
  result.reminderTreatment = getSelect('reminderTreatment').value as ReminderTreatment;
  result.quickReminderMode = getSelect('quickReminderMode').value as QuickReminderMode;
  return result as unknown as ExtensionOptions;
}

function showSaved(msg: string): void {
  const el = document.getElementById('save-status');
  if (el) el.textContent = msg;
}

function setupTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab'));
  const panels = new Map<string, HTMLElement>([
    ['settings', document.getElementById('panel-settings') as HTMLElement],
    ['diagnostics', document.getElementById('panel-diagnostics') as HTMLElement],
  ]);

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

  summary.textContent = `View: ${report.viewTitle} — ${report.passed} ok, ${report.failed} failed, ${report.skipped} skipped`;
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

  summary.textContent = 'Checking active Gmail tab...';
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

async function initPopup(): Promise<void> {
  const badge = document.getElementById('version-badge');
  if (badge && typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
    badge.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  setupTabs();
  document.getElementById('btn-run-diag')?.addEventListener('click', () => {
    void runGmailDiagnostics();
  });

  const initial = await loadOptions();
  renderOptions(initial);
  const customize = document.getElementById('customize-section') as HTMLDetailsElement | null;
  if (customize) customize.open = !initial.classicPreset;

  document.addEventListener('change', async (e) => {
    const target = e.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target?.id?.startsWith('opt-')) return;

    const changedKey = target.id.slice('opt-'.length) as keyof ExtensionOptions;
    const next = readControls();

    if (changedKey === 'classicPreset' && next.classicPreset) {
      Object.assign(next, CLASSIC_PRESET_VALUES);
    } else if (CLASSIC_PRESET_KEYS.includes(changedKey)) {
      next.classicPreset = false;
    }

    const saved = await saveOptions(next);
    renderOptions(saved);
    showSaved('Saved — applied live');
  });
}

document.addEventListener('DOMContentLoaded', () => {
  void initPopup();
});
