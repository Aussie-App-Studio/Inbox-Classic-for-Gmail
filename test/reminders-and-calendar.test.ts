import { beforeEach, describe, expect, it } from 'vitest';
import { isCalendarInviteRow, parseCalendarEventDetails, syncCalendarCards } from '../src/content/calendar';
import {
  addLocalReminder,
  completeLocalReminder,
  getLocalReminders,
  isReminderRow,
  syncReminders,
} from '../src/content/reminders';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('hybrid reminders & calendar cards', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.location.hash = '#inbox';
  });

  it('detects self-email reminders according to reminderTreatment', () => {
    document.body.innerHTML = `
      <table><tbody>
        <tr class="zA" id="rem-row">
          <td><span email="me@gmail.com" name="me">me</span></td>
          <td><span class="y6">Reminder: Call dentist</span></td>
        </tr>
        <tr class="zA" id="self-note">
          <td><span email="me@gmail.com" name="me">me</span></td>
          <td><span class="y6">Grocery list</span></td>
        </tr>
        <tr class="zA" id="other-row">
          <td><span email="alice@gmail.com" name="Alice">Alice</span></td>
          <td><span class="y6">Reminder: Meeting</span></td>
        </tr>
      </tbody></table>
    `;

    const remRow = document.getElementById('rem-row')!;
    const selfNote = document.getElementById('self-note')!;
    const otherRow = document.getElementById('other-row')!;

    expect(isReminderRow(remRow, 'me@gmail.com', 'containing-word')).toBe(true);
    expect(isReminderRow(selfNote, 'me@gmail.com', 'containing-word')).toBe(false);
    expect(isReminderRow(selfNote, 'me@gmail.com', 'all')).toBe(true);
    expect(isReminderRow(otherRow, 'me@gmail.com', 'all')).toBe(false);
    expect(isReminderRow(remRow, 'me@gmail.com', 'none')).toBe(false);
  });

  it('adds, renders, and completes local quick reminders', async () => {
    document.body.innerHTML = `
      <div role="main">
        <table>
          <tbody id="inbox-tbody">
            <tr class="zA"><td>Email 1</td></tr>
          </tbody>
        </table>
      </div>
    `;

    const added = await addLocalReminder('Pay electricity bill');
    expect(added).not.toBeNull();
    expect(getLocalReminders().length).toBeGreaterThanOrEqual(1);

    syncReminders(DEFAULT_OPTIONS, () => {});
    const row = document.querySelector('tr.ic-local-reminder-row');
    expect(row).not.toBeNull();
    expect(row?.textContent).toContain('Pay electricity bill');

    await completeLocalReminder(added!.id);
    syncReminders(DEFAULT_OPTIONS, () => {});
    expect(document.querySelector(`[data-ic-reminder-id="${added!.id}"]`)).toBeNull();
  });

  it('parses calendar invite details and injects inline calendar cards', () => {
    expect(parseCalendarEventDetails('Invitation: Sprint Sync @ Mon Dec 14, 2026 10am')).toEqual({
      title: 'Sprint Sync',
      time: 'Mon Dec 14, 2026 10am',
    });

    document.body.innerHTML = `
      <div role="main">
        <table>
          <tbody>
            <tr class="zA" id="cal-row">
              <td class="a4W">
                <span class="bog">Invitation: Design Review @ Tue Dec 15, 2026 2pm</span>
                <span class="aKS"><span class="aJ6">RSVP</span></span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    const calRow = document.getElementById('cal-row')!;
    expect(isCalendarInviteRow(calRow)).toBe(true);
    syncCalendarCards();

    const card = calRow.querySelector('.ic-calendar-card');
    expect(card).not.toBeNull();
    expect(card?.querySelector('.ic-calendar-title')?.textContent).toBe('Design Review');
    expect(card?.querySelector('.ic-calendar-time')?.textContent).toBe('Tue Dec 15, 2026 2pm');
    expect(card?.querySelector('.aJ6')?.textContent).toBe('RSVP');
  });
});
