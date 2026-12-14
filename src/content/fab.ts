import type { ExtensionOptions } from '../shared/types';
import { getRecentContacts, type RecentContact } from './contacts';
import { createEl, getMyEmailAddress, simulateClick } from './dom';
import { createComposeIcon, createPlusIcon, createReminderIcon } from './icons';
import { addLocalReminder } from './reminders';
import { queryFirst, SELECTORS } from './selectors';

const FAB_STACK_CLASS = 'ic-fab-stack';
const SPEED_DIAL_LIST_CLASS = 'ic-speed-dial-contacts';
const QUICK_POPOVER_CLASS = 'ic-quick-reminder-popover';

const CONTACT_COLORS = [
  '#1bbc9b', '#3598db', '#9a59b5', '#e84c3d', '#ef6c00', '#27ae61', '#607d8b',
];

let sidePanelObserver: ResizeObserver | null = null;
let closeTimer: ReturnType<typeof setTimeout> | null = null;
let lastContactsKey = '';

function openNativeCompose(prefill?: {
  to?: string;
  subject?: string;
  body?: string;
  autoSend?: boolean;
}): void {
  const composeBtn = queryFirst(SELECTORS.composeButton);
  composeBtn?.click();
  if (!prefill) return;

  let tries = 30;
  const fill = (): void => {
    const toInput = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'input[aria-label="To recipients"], textarea[name="to"], input[peoplekit-id]',
    );
    const subjectInput = document.querySelector<HTMLInputElement>('input[name="subjectbox"]');
    const bodyEl = document.querySelector<HTMLElement>(
      'div[role="textbox"][g_editable="true"], div[aria-label="Message Body"]',
    );
    if (!toInput && !subjectInput) {
      if (--tries > 0) setTimeout(fill, 100);
      return;
    }
    if (prefill.to && toInput) {
      toInput.focus();
      toInput.value = prefill.to;
      toInput.dispatchEvent(new Event('input', { bubbles: true }));
      toInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }),
      );
    }
    if (prefill.subject && subjectInput) {
      subjectInput.value = prefill.subject;
      subjectInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (prefill.body && bodyEl) {
      bodyEl.textContent = prefill.body;
      bodyEl.dispatchEvent(new Event('input', { bubbles: true }));
    }

    if (prefill.autoSend && prefill.to) {
      const sendBtn = document.querySelector<HTMLElement>('.T-I.aoO');
      if (sendBtn) {
        setTimeout(() => simulateClick(sendBtn), 160);
        return;
      }
    }

    (prefill.subject ? bodyEl : subjectInput)?.focus();
  };
  setTimeout(fill, 120);
}

function updateSidePanelOffset(): void {
  const stack = document.querySelector<HTMLElement>(`.${FAB_STACK_CLASS}`);
  if (!stack) return;

  const panel = queryFirst(SELECTORS.sidePanel);
  const addOnsFrame = document.querySelector<HTMLElement>('.buW, div.aUx');
  const openWidth = Math.max(
    panel?.getBoundingClientRect().width ?? 0,
    addOnsFrame?.getBoundingClientRect().width ?? 0,
  );
  stack.classList.toggle('ic-fab-shifted', openWidth > 120);
}

function observeSidePanel(): void {
  const target = document.querySelector<HTMLElement>('.buW, div.aUx, div[role="complementary"]');
  if (!target || sidePanelObserver) return;

  sidePanelObserver = new ResizeObserver(() => updateSidePanelOffset());
  sidePanelObserver.observe(target);
  updateSidePanelOffset();
}

function buildContactButton(contact: RecentContact): HTMLElement {
  const label = contact.name && contact.name !== contact.email
    ? `${contact.name} (${contact.email})`
    : contact.email;
  const letter = (contact.name || contact.email || '?')[0].toUpperCase();
  const color = CONTACT_COLORS[letter.charCodeAt(0) % CONTACT_COLORS.length];

  const btn = createEl('button', 'ic-fab ic-fab-contact', {
    type: 'button',
    'aria-label': `Email ${label}`,
    'data-label': label,
    'data-ic-owned': 'true',
    style: contact.photo ? '' : `background-color: ${color};`,
  });

  if (contact.photo) {
    const img = createEl('img', 'ic-fab-contact-img', { src: contact.photo, alt: '' });
    btn.appendChild(img);
  } else {
    btn.textContent = letter;
  }

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openNativeCompose({ to: contact.email });
  });
  return btn;
}

function renderSpeedDialContacts(listEl: HTMLElement): void {
  const contacts = getRecentContacts();
  const key = JSON.stringify(contacts);
  if (key === lastContactsKey) return;
  lastContactsKey = key;

  // Render oldest-to-newest so newest sits closest to the Reminder button
  listEl.replaceChildren(...[...contacts].reverse().map(buildContactButton));
}

function toggleQuickReminderPopover(
  stack: HTMLElement,
  getOptions: () => ExtensionOptions,
  onReminderAdded: () => void,
): void {
  const existing = stack.querySelector<HTMLElement>(`.${QUICK_POPOVER_CLASS}`);
  if (existing) {
    existing.remove();
    return;
  }

  const input = createEl('input', 'ic-quick-reminder-input', {
    type: 'text',
    placeholder: 'Remind me to...',
    'aria-label': 'Quick reminder text',
  });
  const saveBtn = createEl('button', 'ic-quick-reminder-save', { type: 'submit' }, ['Add']);
  const form = createEl('form', 'ic-quick-reminder-form', {}, [input, saveBtn]);
  const popover = createEl('div', QUICK_POPOVER_CLASS, { 'data-ic-owned': 'true' }, [form]);

  const closePopover = (): void => {
    popover.remove();
    document.removeEventListener('mousedown', onOutsideClick, true);
  };
  const onOutsideClick = (e: MouseEvent): void => {
    const target = e.target as Element | null;
    if (!target?.closest(`.${QUICK_POPOVER_CLASS}, .ic-fab-reminder`)) {
      closePopover();
    }
  };
  document.addEventListener('mousedown', onOutsideClick, true);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const text = input.value.trim();
    if (!text) return;
    closePopover();

    const opts = getOptions();
    if (opts.quickReminderMode === 'local') {
      void addLocalReminder(text).then(onReminderAdded);
    } else {
      const myEmail = getMyEmailAddress();
      openNativeCompose({
        to: myEmail || undefined,
        subject: `Reminder: ${text}`,
        body: text,
        autoSend: Boolean(myEmail),
      });
    }
  });

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      closePopover();
    }
  });

  stack.appendChild(popover);
  input.focus();
}

export function syncFab(
  getOptions: () => ExtensionOptions,
  onReminderAdded: () => void = () => {},
): void {
  if (!document.body) return;
  observeSidePanel();

  const existingStack = document.querySelector<HTMLElement>(`.${FAB_STACK_CLASS}`);
  if (existingStack) {
    const contactsList = existingStack.querySelector<HTMLElement>(`.${SPEED_DIAL_LIST_CLASS}`);
    if (contactsList) renderSpeedDialContacts(contactsList);
    return;
  }

  const contactsList = createEl('div', SPEED_DIAL_LIST_CLASS, { 'data-ic-owned': 'true' });
  renderSpeedDialContacts(contactsList);

  const reminderBtn = createEl(
    'button',
    'ic-fab ic-fab-reminder',
    {
      type: 'button',
      'aria-label': 'Add reminder',
      'data-label': 'Reminder',
      'data-ic-owned': 'true',
    },
    [createReminderIcon(20)],
  );

  const plusIcon = createPlusIcon(24);
  plusIcon.classList.add('ic-fab-icon-plus');
  const editIcon = createComposeIcon(22);
  editIcon.classList.add('ic-fab-icon-edit');

  const composeBtn = createEl(
    'button',
    'ic-fab ic-fab-compose',
    {
      type: 'button',
      'aria-label': 'Compose',
      'data-label': 'Compose',
      'data-ic-owned': 'true',
    },
    [plusIcon, editIcon],
  );

  composeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openNativeCompose();
  });

  const stack = createEl(
    'div',
    FAB_STACK_CLASS,
    { 'data-ic-owned': 'true' },
    [contactsList, reminderBtn, composeBtn],
  );

  reminderBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleQuickReminderPopover(stack, getOptions, onReminderAdded);
  });

  const openDial = (): void => {
    if (closeTimer) clearTimeout(closeTimer);
    stack.classList.add('is-open');
  };
  const closeDial = (): void => {
    closeTimer = setTimeout(() => stack.classList.remove('is-open'), 240);
  };

  stack.addEventListener('mouseenter', openDial);
  stack.addEventListener('mouseleave', closeDial);

  document.body.appendChild(stack);
  updateSidePanelOffset();
}
