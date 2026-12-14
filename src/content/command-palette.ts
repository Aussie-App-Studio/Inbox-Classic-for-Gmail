import { saveOptions } from '../shared/storage';
import type { EmailViewMode, ExtensionOptions, ThemeMode } from '../shared/types';
import { createEl } from './dom';
import { toggleZenMode } from './header';
import {
  DONE_HASH,
  FINANCE_HASH,
  getPinnedHash,
  REMINDERS_HASH,
  toSearchHash,
  TRAVEL_HASH,
} from './routing';
import { getKnownMenuLabelNames } from './selectors';
import { openSavedDrawer, openSomedayDrawer } from './someday-and-saved';
import { showToast } from './toast';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  run: () => void;
}

const BACKDROP_ID = 'ic-command-palette-backdrop';
let paletteBound = false;
let activeIndex = 0;

export function filterCommands(commands: PaletteCommand[], query: string): PaletteCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return commands;
  const tokens = q.split(/\s+/);
  return commands.filter((cmd) => {
    const hay = `${cmd.category} ${cmd.label}`.toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });
}

function buildCommands(getOptions: () => ExtensionOptions): PaletteCommand[] {
  const opts = getOptions();
  const go = (hash: string): void => {
    window.location.hash = hash;
  };

  const cmds: PaletteCommand[] = [
    { id: 'view-inbox', category: 'Go to', label: 'Inbox', run: () => go('#inbox') },
    { id: 'view-snoozed', category: 'Go to', label: 'Snoozed', run: () => go('#snoozed') },
    { id: 'view-done', category: 'Go to', label: 'Done', run: () => go(DONE_HASH) },
    {
      id: 'view-pinned',
      category: 'Go to',
      label: 'Pinned',
      shortcut: 'I',
      run: () => go(getPinnedHash(opts.reminderTreatment)),
    },
    {
      id: 'view-reminders',
      category: 'Go to',
      label: 'Reminders',
      run: () => go(REMINDERS_HASH),
    },
    { id: 'view-travel', category: 'Bundle', label: 'Travel', run: () => go(TRAVEL_HASH) },
    {
      id: 'view-purchases',
      category: 'Bundle',
      label: 'Purchases',
      run: () => go('#category/purchases'),
    },
    { id: 'view-finance', category: 'Bundle', label: 'Finance', run: () => go(FINANCE_HASH) },
    {
      id: 'view-updates',
      category: 'Bundle',
      label: 'Updates',
      run: () => go('#category/updates'),
    },
    {
      id: 'view-promotions',
      category: 'Bundle',
      label: 'Promotions',
      run: () => go('#category/promotions'),
    },
    { id: 'view-sent', category: 'Go to', label: 'Sent', run: () => go('#sent') },
    { id: 'view-drafts', category: 'Go to', label: 'Drafts', run: () => go('#drafts') },
    {
      id: 'act-zen',
      category: 'Action',
      label: 'Toggle Focus / Zen Triage Mode',
      shortcut: 'Z',
      run: () => {
        toggleZenMode();
      },
    },
    {
      id: 'act-theme',
      category: 'Action',
      label: 'Cycle Theme (Light / Dark / Auto)',
      run: () => {
        const order: ThemeMode[] = ['light', 'dark', 'auto'];
        const next = order[(order.indexOf(opts.themeMode) + 1) % order.length];
        void saveOptions({ themeMode: next, darkMode: next === 'dark' });
        showToast(`Theme: ${next === 'auto' ? 'Auto (Follow OS)' : next[0].toUpperCase() + next.slice(1)}`);
      },
    },
    {
      id: 'act-view-smart',
      category: 'View',
      label: 'Open emails: Smart (Auto — inline for automated, Gmail for people)',
      run: () => {
        const next: EmailViewMode = 'smart';
        void saveOptions({ emailViewMode: next, inlineCardExpand: true });
        showToast('Open emails: Smart (Auto)');
      },
    },
    {
      id: 'act-view-inline',
      category: 'View',
      label: 'Open emails: Inline card',
      run: () => {
        const next: EmailViewMode = 'inline';
        void saveOptions({ emailViewMode: next, inlineCardExpand: true });
        showToast('Open emails: Inline card');
      },
    },
    {
      id: 'act-view-side',
      category: 'View',
      label: 'Open emails: Right side pane',
      run: () => {
        const next: EmailViewMode = 'side';
        void saveOptions({ emailViewMode: next, inlineCardExpand: true });
        showToast('Open emails: Right side pane');
      },
    },
    {
      id: 'act-view-full',
      category: 'View',
      label: 'Open emails: Full page (Gmail)',
      run: () => {
        const next: EmailViewMode = 'full';
        void saveOptions({ emailViewMode: next, inlineCardExpand: false });
        showToast('Open emails: Full page (Gmail)');
      },
    },
    {
      id: 'act-pinned',
      category: 'Action',
      label: 'Toggle Pinned Only',
      shortcut: 'I',
      run: () => {
        document.querySelector<HTMLButtonElement>('.ic-pinned-toggle')?.click();
      },
    },
    {
      id: 'act-reminder',
      category: 'Action',
      label: 'New Quick Reminder',
      shortcut: 'T',
      run: () => {
        document.querySelector<HTMLButtonElement>('.ic-fab-reminder')?.click();
      },
    },
    {
      id: 'act-compose',
      category: 'Action',
      label: 'Compose New Email',
      shortcut: 'C',
      run: () => {
        document.querySelector<HTMLButtonElement>('.ic-fab-compose')?.click();
      },
    },
    {
      id: 'act-sweep',
      category: 'Action',
      label: 'Sweep First Section (Mark All Done)',
      run: () => {
        document.querySelector<HTMLButtonElement>('.ic-sweep-btn')?.click();
      },
    },
    {
      id: 'act-someday',
      category: 'Go to',
      label: 'Someday Bucket',
      run: () => openSomedayDrawer(),
    },
    {
      id: 'act-saved',
      category: 'Go to',
      label: 'Saved Links',
      run: () => openSavedDrawer(),
    },
  ];

  const labels = Array.from(getKnownMenuLabelNames()).sort((a, b) => a.localeCompare(b));
  for (const labelName of labels) {
    cmds.push({
      id: `label-${labelName}`,
      category: 'Label',
      label: labelName,
      run: () => go(toSearchHash(`label:${labelName}`)),
    });
  }

  return cmds;
}

export function closeCommandPalette(): void {
  document.getElementById(BACKDROP_ID)?.remove();
}

export function openCommandPalette(getOptions: () => ExtensionOptions): void {
  if (document.getElementById(BACKDROP_ID)) {
    closeCommandPalette();
    return;
  }

  const allCommands = buildCommands(getOptions);
  let filtered = allCommands;
  activeIndex = 0;

  const input = createEl('input', 'ic-palette-input', {
    type: 'text',
    placeholder: 'Type a view, action, label, or Gmail search…',
    'aria-label': 'Command Palette',
  }) as HTMLInputElement;

  const list = createEl('div', 'ic-palette-list', { role: 'listbox' });

  const execute = (cmd: PaletteCommand | undefined): void => {
    if (!cmd) return;
    closeCommandPalette();
    cmd.run();
  };

  const getDisplayCommands = (): PaletteCommand[] => {
    if (filtered.length > 0) return filtered;
    const rawQuery = input.value.trim();
    if (!rawQuery) return [];
    return [
      {
        id: 'fallback-search',
        category: 'Search',
        label: `Search Gmail for "${rawQuery}"`,
        shortcut: '↵',
        run: () => {
          window.location.hash = toSearchHash(rawQuery);
          showToast(`Searching "${rawQuery}"`);
        },
      },
    ];
  };

  const renderList = (): void => {
    list.replaceChildren();
    const visible = getDisplayCommands();
    if (visible.length === 0) {
      list.appendChild(createEl('div', 'ic-palette-empty', {}, ['No matching commands']));
      return;
    }
    if (activeIndex >= visible.length) activeIndex = 0;
    if (activeIndex < 0) activeIndex = visible.length - 1;

    visible.forEach((cmd, idx) => {
      const children: Array<Node | string> = [
        createEl('span', 'ic-palette-cat', {}, [cmd.category]),
        createEl('span', 'ic-palette-label', {}, [cmd.label]),
      ];
      if (cmd.shortcut) {
        children.push(createEl('kbd', 'ic-palette-kbd', {}, [cmd.shortcut]));
      }
      const item = createEl(
        'button',
        `ic-palette-item${idx === activeIndex ? ' is-active' : ''}`,
        {
          type: 'button',
          role: 'option',
          'aria-selected': String(idx === activeIndex),
        },
        children,
      );
      item.addEventListener('mouseenter', () => {
        activeIndex = idx;
        renderList();
      });
      item.addEventListener('click', () => execute(cmd));
      list.appendChild(item);
    });
  };

  input.addEventListener('input', () => {
    filtered = filterCommands(allCommands, input.value);
    activeIndex = 0;
    renderList();
  });

  for (const type of ['keyup', 'keypress'] as const) {
    input.addEventListener(type, (e) => e.stopPropagation());
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const visible = getDisplayCommands();
      activeIndex = (activeIndex + 1) % Math.max(1, visible.length);
      renderList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const visible = getDisplayCommands();
      activeIndex = (activeIndex - 1 + Math.max(1, visible.length)) % Math.max(1, visible.length);
      renderList();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const visible = getDisplayCommands();
      execute(visible[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    }
  });

  const dialog = createEl(
    'div',
    'ic-palette-dialog',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Command Palette' },
    [input, list],
  );
  dialog.addEventListener('click', (e) => e.stopPropagation());

  const backdrop = createEl(
    'div',
    'ic-palette-backdrop',
    { id: BACKDROP_ID, 'data-ic-owned': 'true' },
    [dialog],
  );
  backdrop.addEventListener('click', closeCommandPalette);

  document.body.appendChild(backdrop);
  renderList();
  input.focus();
}

export function bindCommandPalette(getOptions: () => ExtensionOptions): void {
  if (paletteBound) return;
  paletteBound = true;

  document.addEventListener(
    'keydown',
    (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        openCommandPalette(getOptions);
      }
    },
    true,
  );
}
