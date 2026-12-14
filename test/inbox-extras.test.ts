import { beforeEach, describe, expect, it } from 'vitest';
import { isInQuietHours } from '../src/content/bundles';
import { DATE_LABELS, syncDateGroups } from '../src/content/dates';
import {
  closeCollectionDrawer,
  getSavedLinks,
  getSomedayItems,
  openSavedDrawer,
  openSomedayDrawer,
  saveLinkItem,
  saveToSomeday,
} from '../src/content/someday-and-saved';
import { extractTripSummary } from '../src/content/trips';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('pinned header, quiet hours, someday/saved, and trips', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    closeCollectionDrawer();
  });

  it('checks Bundle Quiet Hours window (9 AM - 5 PM)', () => {
    expect(isInQuietHours(new Date('2026-12-14T10:30:00'))).toBe(true);
    expect(isInQuietHours(new Date('2026-12-14T19:00:00'))).toBe(false);
  });

  it('stores and renders Someday items and Saved links in drawers', async () => {
    await saveToSomeday({ id: 'th-1', subject: 'Read later', sender: 'Alice' });
    expect(getSomedayItems()[0]?.subject).toBe('Read later');

    openSomedayDrawer();
    expect(document.querySelector('.ic-drawer-panel')?.textContent).toContain('Read later');
    closeCollectionDrawer();

    await saveLinkItem('Material Guide', 'example.com/guide');
    expect(getSavedLinks()[0]?.url).toBe('https://example.com/guide');

    openSavedDrawer();
    expect(document.querySelector('.ic-drawer-panel')?.textContent).toContain('Material Guide');
    closeCollectionDrawer();
  });

  it('groups multiple travel confirmations into an Upcoming Trip summary', () => {
    document.body.innerHTML = `
      <div role="main"><table><tbody>
        <tr class="zA" data-legacy-thread-id="t1"><td class="a4W"><span class="y6">Flight QF 401 Confirmation</span></td></tr>
        <tr class="zA" data-legacy-thread-id="t2"><td class="a4W"><span class="y6">Hotel Check-in Melbourne</span></td></tr>
        <tr class="zA" data-legacy-thread-id="t3"><td class="a4W"><span class="y6">Weekly Newsletter</span></td></tr>
      </tbody></table></div>
    `;
    const rows = Array.from(document.querySelectorAll<HTMLElement>('tr.zA'));
    const summary = extractTripSummary(rows);
    expect(summary).not.toBeNull();
    expect(summary?.items).toHaveLength(2);
    expect(summary?.flights).toEqual(['QF 401']);
  });

  it('creates a dedicated Pinned date header for starred rows in syncDateGroups', () => {
    document.body.innerHTML = `
      <div role="main"><table><tbody class="F cf zt">
        <tr class="zA">
          <td><span class="T-KT T-KT-Jp" aria-label="Starred"></span></td>
          <td class="xW xY"><span title="Mon, Dec 14, 2026, 9:00 AM">9:00 AM</span></td>
        </tr>
        <tr class="zA">
          <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
          <td class="xW xY"><span title="Mon, Dec 14, 2026, 8:00 AM">8:00 AM</span></td>
        </tr>
      </tbody></table></div>
    `;

    syncDateGroups(DEFAULT_OPTIONS, new Date('2026-12-14T10:00:00'));

    const headers = Array.from(document.querySelectorAll('.ic-date-header')).map((el) =>
      el.getAttribute('data-ic-date-label'),
    );
    expect(headers).toEqual([DATE_LABELS.PINNED, DATE_LABELS.TODAY]);
  });
});
