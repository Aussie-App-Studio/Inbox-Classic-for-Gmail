import { createEl } from './dom';
import { showToast } from './toast';

const MODAL_ID = 'ic-rule-helper-backdrop';
const STUDIO_URL = 'https://studio.workspace.google.com/';
const DEFAULT_LABELS = ['Newsletters', 'Financial', 'CRCA', 'Education', 'Receipts'];

export function buildGmailFilterQuery(email: string, matchDomain: boolean): string {
  const clean = email.trim().toLowerCase();
  if (!clean) return '';
  if (matchDomain && clean.includes('@')) {
    const domain = clean.slice(clean.indexOf('@') + 1);
    return `from:@${domain}`;
  }
  return `from:${clean}`;
}

export function buildWorkspaceStudioPrompt(
  email: string,
  label: string,
  matchDomain: boolean,
): string {
  const clean = email.trim().toLowerCase();
  const target =
    matchDomain && clean.includes('@') ? `any sender at @${clean.slice(clean.indexOf('@') + 1)}` : clean;
  const cleanLabel = label.trim() || 'Newsletters';
  return `When a new email arrives from ${target}, apply the Gmail label "${cleanLabel}" so it stays bundled cleanly in my inbox.`;
}

export function closeRuleHelperModal(): void {
  document.getElementById(MODAL_ID)?.remove();
}

export function openRuleHelperModal(opts: {
  senderName: string;
  senderEmail: string;
  suggestedLabel?: string;
}): void {
  closeRuleHelperModal();

  const email = opts.senderEmail.trim();
  const domain = email.includes('@') ? email.slice(email.indexOf('@') + 1) : '';

  const labelInput = createEl('input', 'ic-rule-input', {
    type: 'text',
    value: opts.suggestedLabel || 'Newsletters',
    placeholder: 'Target bundle label (e.g. Newsletters, Financial)',
    'aria-label': 'Target label name',
  }) as HTMLInputElement;

  const quickLabelPills = createEl(
    'div',
    'ic-rule-quick-labels',
    {},
    DEFAULT_LABELS.map((lbl) => {
      const pill = createEl('button', 'ic-rule-label-pill', { type: 'button' }, [lbl]);
      pill.addEventListener('click', () => {
        labelInput.value = lbl;
        syncPreview();
      });
      return pill;
    }),
  );

  const domainCheckbox = createEl('input', '', {
    type: 'checkbox',
    id: 'ic-rule-match-domain',
  }) as HTMLInputElement;

  const scopeRow = domain
    ? createEl('label', 'ic-rule-scope-row', { for: 'ic-rule-match-domain' }, [
        domainCheckbox,
        ` Match entire domain (@${domain})`,
      ])
    : null;

  const previewCode = createEl('pre', 'ic-rule-preview');

  const syncPreview = (): void => {
    const prompt = buildWorkspaceStudioPrompt(email || opts.senderName, labelInput.value, domainCheckbox.checked);
    previewCode.textContent = prompt;
  };
  labelInput.addEventListener('input', syncPreview);
  domainCheckbox.addEventListener('change', syncPreview);
  syncPreview();

  const gmailFilterBtn = createEl(
    'button',
    'ic-rule-btn ic-rule-btn-secondary',
    { type: 'button' },
    ['Copy filter & open Gmail Filters'],
  );
  gmailFilterBtn.addEventListener('click', () => {
    const query = buildGmailFilterQuery(email, domainCheckbox.checked);
    if (query) {
      try {
        void navigator.clipboard?.writeText(query);
      } catch {
        // Ignore clipboard errors
      }
    }
    closeRuleHelperModal();
    window.location.hash = '#settings/filters';
    showToast(query ? `Copied "${query}" — opening Gmail Filters` : 'Opening Gmail Filters');
  });

  const studioBtn = createEl(
    'button',
    'ic-rule-btn ic-rule-btn-primary',
    { type: 'button' },
    ['Copy prompt & open Workspace Studio ↗'],
  );
  studioBtn.addEventListener('click', () => {
    const prompt = buildWorkspaceStudioPrompt(email || opts.senderName, labelInput.value, domainCheckbox.checked);
    try {
      void navigator.clipboard?.writeText(prompt);
    } catch {
      // Ignore clipboard errors
    }
    window.open(STUDIO_URL, '_blank', 'noopener,noreferrer');
    closeRuleHelperModal();
    showToast('Copied Workspace Studio rule prompt');
  });

  const closeBtn = createEl(
    'button',
    'ic-rule-close',
    { type: 'button', 'aria-label': 'Close' },
    ['✕'],
  );
  closeBtn.addEventListener('click', closeRuleHelperModal);

  const header = createEl('div', 'ic-rule-header', {}, [
    createEl('div', 'ic-rule-title', {}, [`Auto-sort rule · ${opts.senderName || email}`]),
    closeBtn,
  ]);

  const body = createEl('div', 'ic-rule-body', {}, [
    createEl('div', 'ic-rule-field-label', {}, ['Bundle / Label']),
    labelInput,
    quickLabelPills,
    ...(scopeRow ? [scopeRow] : []),
    createEl('div', 'ic-rule-field-label', {}, ['Workspace Studio prompt']),
    previewCode,
  ]);

  const footer = createEl('div', 'ic-rule-footer', {}, [gmailFilterBtn, studioBtn]);
  const dialog = createEl(
    'div',
    'ic-rule-modal',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Auto-sort Rule Helper' },
    [header, body, footer],
  );
  dialog.addEventListener('click', (e) => e.stopPropagation());

  const backdrop = createEl(
    'div',
    'ic-rule-backdrop',
    { id: MODAL_ID, 'data-ic-owned': 'true' },
    [dialog],
  );
  backdrop.addEventListener('click', closeRuleHelperModal);

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeRuleHelperModal();
      document.removeEventListener('keydown', onKey, true);
    }
  };
  document.addEventListener('keydown', onKey, true);

  document.body.appendChild(backdrop);
}
