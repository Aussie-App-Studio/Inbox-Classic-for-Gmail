import { beforeEach, describe, expect, it } from 'vitest';
import {
  closeCommandPalette,
  filterCommands,
  openCommandPalette,
  type PaletteCommand,
} from '../src/content/command-palette';
import { toggleZenMode } from '../src/content/header';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('command palette & focus mode', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.classList.remove('ic-zen-mode');
    closeCommandPalette();
  });

  it('filters commands by category and label tokens', () => {
    const sample: PaletteCommand[] = [
      { id: '1', category: 'Go to', label: 'Snoozed', run: () => {} },
      { id: '2', category: 'Bundle', label: 'Travel', run: () => {} },
      { id: '3', category: 'Action', label: 'Toggle Focus / Zen Triage Mode', run: () => {} },
    ];

    expect(filterCommands(sample, '')).toHaveLength(3);
    expect(filterCommands(sample, 'zen')).toHaveLength(1);
    expect(filterCommands(sample, 'bundle travel')).toHaveLength(1);
    expect(filterCommands(sample, 'nonexistent')).toHaveLength(0);
  });

  it('opens, filters, and closes the Command Palette dialog', () => {
    openCommandPalette(() => DEFAULT_OPTIONS);

    const backdrop = document.getElementById('ic-command-palette-backdrop');
    expect(backdrop).not.toBeNull();

    const input = document.querySelector<HTMLInputElement>('.ic-palette-input')!;
    input.value = 'travel';
    input.dispatchEvent(new Event('input'));

    const items = document.querySelectorAll('.ic-palette-item');
    expect(items.length).toBeGreaterThanOrEqual(1);

    closeCommandPalette();
    expect(document.getElementById('ic-command-palette-backdrop')).toBeNull();
  });

  it('toggles Focus / Zen mode class cleanly', () => {
    expect(toggleZenMode()).toBe(true);
    expect(document.documentElement.classList.contains('ic-zen-mode')).toBe(true);

    expect(toggleZenMode()).toBe(false);
    expect(document.documentElement.classList.contains('ic-zen-mode')).toBe(false);
  });

  it('includes email view mode commands and falls back to Gmail search on unmatched query', () => {
    openCommandPalette(() => DEFAULT_OPTIONS);
    const input = document.querySelector<HTMLInputElement>('.ic-palette-input')!;

    input.value = 'right side pane';
    input.dispatchEvent(new Event('input'));
    expect(document.querySelector('.ic-palette-label')?.textContent).toContain('Right side pane');

    input.value = 'quarterly invoice 2026';
    input.dispatchEvent(new Event('input'));
    expect(document.querySelector('.ic-palette-cat')?.textContent).toBe('Search');
    expect(document.querySelector('.ic-palette-label')?.textContent).toContain(
      'Search Gmail for "quarterly invoice 2026"',
    );

    closeCommandPalette();
  });
});
