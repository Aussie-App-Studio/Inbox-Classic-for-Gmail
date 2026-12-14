import { afterEach, describe, expect, it } from 'vitest';
import {
  closeAttachmentLightbox,
  isAttachmentLightboxOpen,
  openAttachmentLightbox,
} from '../src/content/lightbox';
import {
  addFollowUpReminder,
  addTimedReminder,
  completeLocalReminder,
  getDueReminders,
  getLocalReminders,
} from '../src/content/reminders';
import {
  buildGoogleCalendarUrl,
  computeReminderTime,
  extractSmartDates,
} from '../src/content/smart-dates';
import { parsePrintViewHtml } from '../src/content/thread-preview';

describe('Phase 1 — Smart Date/Time Chips', () => {
  // Monday, Dec 14, 2026 at 10:00 AM local time
  const refNow = new Date(2026, 11, 14, 10, 0, 0, 0);

  it('extracts relative weekday + time and explicit calendar dates', () => {
    const body =
      'Hey team, let us sync Thursday at 2pm to review the roadmap. Final sign-off is Dec 18 at 10:30 AM.';
    const matches = extractSmartDates(body, 'Q1 Roadmap Review', refNow, 'https://mail.google.com/mail/u/0/#inbox/abc');

    expect(matches.length).toBe(2);
    expect(matches[0].label).toBe('Thu Dec 17 · 2 PM');
    expect(matches[0].hasTime).toBe(true);
    expect(matches[0].calendarUrl).toContain('https://calendar.google.com/calendar/render?');
    expect(matches[0].calendarUrl).toContain('action=TEMPLATE');
    expect(matches[0].calendarUrl).toContain('text=Q1+Roadmap+Review');
    expect(matches[0].calendarUrl).toContain('dates=20261217T140000%2F20261217T150000');

    expect(matches[1].label).toBe('Fri Dec 18 · 10:30 AM');
  });

  it('ignores noisy prose like bare today or bare weekday without time or modifier', () => {
    const body = 'Thanks for reaching out today! I really love Friday vibes.';
    const matches = extractSmartDates(body, 'Hello', refNow);
    expect(matches).toEqual([]);
  });

  it('builds all-day Google Calendar URLs and computes 9 AM reminder times', () => {
    const target = new Date(2026, 11, 20, 9, 0, 0, 0);
    const url = buildGoogleCalendarUrl('Dentist', target, false);
    expect(url).toContain('dates=20261220%2F20261221');

    const remindMs = computeReminderTime(target, false, refNow);
    const remindDate = new Date(remindMs);
    expect(remindDate.getFullYear()).toBe(2026);
    expect(remindDate.getMonth()).toBe(11);
    expect(remindDate.getDate()).toBe(20);
    expect(remindDate.getHours()).toBe(9);
  });

  it('computes 30 minutes before for timed events', () => {
    const meeting = new Date(2026, 11, 15, 14, 0, 0, 0);
    const remindMs = computeReminderTime(meeting, true, refNow);
    expect(remindMs).toBe(new Date(2026, 11, 15, 13, 30, 0, 0).getTime());
  });
});

describe('Phase 1 — Print-view attachment extraction & Lightbox', () => {
  afterEach(() => {
    closeAttachmentLightbox();
  });

  it('extracts PDF and image attachments with disp=inline preview URLs', () => {
    const html = `
      <table class="message">
        <tbody>
          <tr><td>Alice &lt;alice@example.com&gt;</td><td>Dec 14</td></tr>
          <tr>
            <td>
              <p>See attached invoice and photo.</p>
              <a href="?ui=2&amp;ik=abc&amp;view=att&amp;th=123&amp;attid=0.1&amp;disp=attd">invoice-2026.pdf</a>
              <a href="?ui=2&amp;ik=abc&amp;view=att&amp;th=123&amp;attid=0.2&amp;disp=attd">receipt.jpg</a>
            </td>
          </tr>
        </tbody>
      </table>
    `;
    const parsed = parsePrintViewHtml(html, '/mail/u/0');
    expect(parsed.attachments).toHaveLength(2);
    expect(parsed.attachments[0]).toMatchObject({
      name: 'invoice-2026.pdf',
      kind: 'pdf',
    });
    expect(parsed.attachments[0].inlineUrl).toContain('disp=inline');
    expect(parsed.attachments[1]).toMatchObject({
      name: 'receipt.jpg',
      kind: 'image',
    });
  });

  it('opens, navigates, and closes attachment lightbox via Escape', () => {
    openAttachmentLightbox([
      { name: 'photo.jpg', url: '/photo.jpg', inlineUrl: '/photo.jpg', kind: 'image' },
      { name: 'doc.pdf', url: '/doc.pdf', inlineUrl: '/doc.pdf?disp=inline', kind: 'pdf' },
    ]);

    expect(isAttachmentLightboxOpen()).toBe(true);
    expect(document.querySelector('.ic-lightbox-img')).not.toBeNull();
    expect(document.querySelector('.ic-lightbox-counter')?.textContent).toBe('1 / 2');

    // Navigate to PDF via ArrowRight
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.querySelector('.ic-lightbox-pdf')).not.toBeNull();
    expect(document.querySelector('.ic-lightbox-counter')?.textContent).toBe('2 / 2');

    // Close via Escape
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isAttachmentLightboxOpen()).toBe(false);
  });
});

describe('Phase 1 — Follow-Up Boomerang & Timed Reminders', () => {
  afterEach(async () => {
    for (const item of [...getLocalReminders()]) {
      await completeLocalReminder(item.id);
    }
  });

  it('keeps future follow-up boomerangs dormant until dueAt and deduplicates by threadId', async () => {
    const first = await addFollowUpReminder({
      threadId: 'thread-42',
      subject: 'Contract review',
      recipient: 'Sam',
      days: 3,
      baselineMessageCount: 2,
    });
    expect(first).not.toBeNull();
    expect(getDueReminders(Date.now())).toHaveLength(0);

    // Replacing boomerang for the same thread should not create duplicates
    const updated = await addFollowUpReminder({
      threadId: 'thread-42',
      subject: 'Contract review',
      recipient: 'Sam',
      days: 2,
      baselineMessageCount: 2,
    });
    expect(getLocalReminders().filter((r) => r.threadId === 'thread-42')).toHaveLength(1);
    expect(updated?.kind).toBe('followup');

    // Surfaces once dueAt has elapsed
    const threeDaysLater = Date.now() + 3 * 86_400_000;
    expect(getDueReminders(threeDaysLater)).toHaveLength(1);
  });

  it('supports timed reminders from Smart Date chips', async () => {
    const future = Date.now() + 3600_000;
    const item = await addTimedReminder('Dentist (Thu Dec 17 · 2 PM)', future, 'thread-99');
    expect(item?.dueAt).toBe(future);
    expect(getDueReminders(Date.now())).toHaveLength(0);
    expect(getDueReminders(future + 1000)).toHaveLength(1);
  });
});
