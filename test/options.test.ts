import { describe, expect, it } from 'vitest';
import { CLASSIC_PRESET_VALUES, DEFAULT_OPTIONS, mergeOptions } from '../src/shared/defaults';

describe('options merging', () => {
  it('returns Classic defaults when nothing is stored', () => {
    expect(mergeOptions()).toEqual(DEFAULT_OPTIONS);
  });

  it('enforces Classic preset values while classicPreset is true', () => {
    const merged = mergeOptions({
      classicPreset: true,
      dateGrouping: false,
      hideAiInbox: false,
      darkMode: true,
    });
    expect(merged.dateGrouping).toBe(CLASSIC_PRESET_VALUES.dateGrouping);
    expect(merged.hideAiInbox).toBe(CLASSIC_PRESET_VALUES.hideAiInbox);
    // Dark mode is independent of Classic preset
    expect(merged.darkMode).toBe(true);
  });

  it('preserves custom toggles when classicPreset is false', () => {
    const merged = mergeOptions({
      classicPreset: false,
      dateGrouping: false,
      hideRowDates: false,
      quickReminderMode: 'local',
    });
    expect(merged.dateGrouping).toBe(false);
    expect(merged.hideRowDates).toBe(false);
    expect(merged.quickReminderMode).toBe('local');
  });

  it('supports 4-way emailViewMode with Smart default independently of Classic preset', () => {
    expect(DEFAULT_OPTIONS.emailViewMode).toBe('smart');

    const sideMode = mergeOptions({ classicPreset: true, emailViewMode: 'side' });
    expect(sideMode.emailViewMode).toBe('side');
    expect(sideMode.inlineCardExpand).toBe(true);

    const fullMode = mergeOptions({ classicPreset: true, emailViewMode: 'full' });
    expect(fullMode.emailViewMode).toBe('full');
    expect(fullMode.inlineCardExpand).toBe(false);

    const legacyDisabled = mergeOptions({ inlineCardExpand: false });
    expect(legacyDisabled.emailViewMode).toBe('full');
    expect(legacyDisabled.inlineCardExpand).toBe(false);
  });
});
