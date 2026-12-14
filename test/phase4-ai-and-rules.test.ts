import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildExtractiveTldr,
  resetSummarizerStateForTests,
  shouldSummarizeThread,
  summarizeThread,
} from '../src/content/ai-summary';
import {
  buildGmailFilterQuery,
  buildWorkspaceStudioPrompt,
  closeRuleHelperModal,
  openRuleHelperModal,
} from '../src/content/rule-helper';

describe('Phase 4 — Zero-Key On-Device TL;DR Summarizer', () => {
  afterEach(() => {
    resetSummarizerStateForTests();
    delete (globalThis as Record<string, unknown>).Summarizer;
  });

  it('skips short 1-message emails and summarizes multi-message or long emails', () => {
    expect(shouldSummarizeThread('Thanks, sounds good!', 1)).toBe(false);
    expect(shouldSummarizeThread('We agreed to move the launch to Friday morning so QA has time to finish regression testing.', 2)).toBe(true);
    expect(shouldSummarizeThread('word '.repeat(150), 1)).toBe(true);
  });

  it('uses Chromium on-device Summarizer API when available', async () => {
    const summarizeSpy = vi.fn().mockResolvedValue('• Final invoice of $420 is due Friday.');
    (globalThis as Record<string, unknown>).Summarizer = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockResolvedValue({ summarize: summarizeSpy }),
    };

    const res = await summarizeThread(
      'th-ai-1',
      'Invoice #42',
      'Hi Jesse, hope you are well. Please confirm payment of $420 by Friday afternoon.',
      2,
    );

    expect(res).toEqual({
      text: 'Final invoice of $420 is due Friday.',
      source: 'on-device-ai',
    });
    expect(summarizeSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly to extractive 1-line TL;DR when on-device AI is unavailable', async () => {
    const body = [
      'Hi Jesse, hope you are doing well this week!',
      'Please confirm the updated project deadline by Thursday at 2pm so we can lock in the contractor.',
      'Click here to unsubscribe or view our privacy policy.',
    ].join(' ');

    const res = await summarizeThread('th-ext-1', 'Project Deadline', body, 2);
    expect(res?.source).toBe('extractive');
    expect(res?.text).toContain('confirm the updated project deadline');
    expect(buildExtractiveTldr(body)).toContain('Thursday at 2pm');
  });
});

describe('Phase 4 — Studio & Gmail Filter Rule Helper', () => {
  afterEach(() => {
    closeRuleHelperModal();
  });

  it('builds exact-sender and domain-level Gmail filter queries and Workspace Studio prompts', () => {
    expect(buildGmailFilterQuery('news@substack.com', false)).toBe('from:news@substack.com');
    expect(buildGmailFilterQuery('news@substack.com', true)).toBe('from:@substack.com');

    const prompt = buildWorkspaceStudioPrompt('billing@aws.amazon.com', 'Financial', true);
    expect(prompt).toContain('@aws.amazon.com');
    expect(prompt).toContain('"Financial"');
  });

  it('opens and closes the Rule Helper modal via Escape', () => {
    openRuleHelperModal({
      senderName: 'Stratechery',
      senderEmail: 'update@stratechery.com',
      suggestedLabel: 'Newsletters',
    });

    expect(document.getElementById('ic-rule-helper-backdrop')).not.toBeNull();
    expect(document.querySelector('.ic-rule-preview')?.textContent).toContain('update@stratechery.com');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.getElementById('ic-rule-helper-backdrop')).toBeNull();
  });
});
