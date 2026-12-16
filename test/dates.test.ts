import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDateLabel, DATE_LABELS, parseRowDate, syncDateGroups } from '../src/content/dates';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('date parsing & labels', () => {
  const now = new Date(2026, 11, 13, 16, 0, 0); // Sun, Dec 13, 2026

  it('parses Gmail tooltip date formats', () => {
    const d1 = parseRowDate('Sun, Dec 13, 2026, 4:15 PM');
    expect(d1?.getFullYear()).toBe(2026);
    expect(d1?.getMonth()).toBe(11);
    expect(d1?.getDate()).toBe(13);

    const d2 = parseRowDate('Dec 12, 2026 at 9:00 AM');
    expect(d2?.getDate()).toBe(12);
    expect(parseRowDate('')).toBeNull();
  });

  it('labels Today, Yesterday, This week, This month, month names, Last year, and older years', () => {
    const wed = new Date(2026, 11, 16, 12, 0, 0); // Wed, Dec 16, 2026 (getDay() = 3)
    expect(buildDateLabel(new Date(2026, 11, 16, 8, 0), wed)).toBe(DATE_LABELS.TODAY);
    expect(buildDateLabel(new Date(2026, 11, 15, 23, 59), wed)).toBe(DATE_LABELS.YESTERDAY);
    expect(buildDateLabel(new Date(2026, 11, 13, 10, 0), wed)).toBe(DATE_LABELS.THIS_WEEK);
    expect(buildDateLabel(new Date(2026, 11, 5, 10, 0), wed)).toBe(DATE_LABELS.THIS_MONTH);
    expect(buildDateLabel(new Date(2026, 9, 10, 10, 0), wed)).toBe('October');
    expect(buildDateLabel(new Date(2025, 5, 1, 10, 0), wed)).toBe(DATE_LABELS.LAST_YEAR);
    expect(buildDateLabel(new Date(2023, 1, 1, 10, 0), wed)).toBe('2023');

    // Cross-year boundary (Jan 1 -> Dec 31 is Yesterday, not Last year)
    const jan1 = new Date(2027, 0, 1, 10, 0);
    expect(buildDateLabel(new Date(2026, 11, 31, 22, 0), jan1)).toBe(DATE_LABELS.YESTERDAY);
    expect(buildDateLabel(new Date(2026, 11, 13, 9, 0), now)).toBe(DATE_LABELS.TODAY);
  });
});

describe('syncDateGroups DOM behavior', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('inserts valid <tr class="ic-date-header"> rows and ignores hidden Gmail panes', () => {
    const now = new Date(2026, 11, 13, 16, 0, 0);
    document.body.innerHTML = `
      <div role="main">
        <div class="visible-pane">
          <table>
            <tbody id="visible-list">
              <tr class="zA" id="r1">
                <td><div role="checkbox"></div></td>
                <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
                <td class="xW xY"><span title="Sun, Dec 13, 2026, 3:00 PM">3:00 PM</span></td>
              </tr>
              <tr class="zA" id="r2">
                <td><div role="checkbox"></div></td>
                <td><span class="T-KT T-KT-Jp" aria-label="Starred"></span></td>
                <td class="xW xY"><span title="Sun, Dec 13, 2026, 1:00 PM">1:00 PM</span></td>
              </tr>
              <tr class="zA" id="r3">
                <td><div role="checkbox"></div></td>
                <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
                <td class="xW xY"><span title="Sat, Dec 12, 2026, 10:00 AM">Dec 12</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="hidden-pane" style="display: none">
          <table>
            <tbody id="hidden-list">
              <tr class="zA" id="h1">
                <td class="xW xY"><span title="Sat, Dec 12, 2026, 9:00 AM">Dec 12</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    syncDateGroups(DEFAULT_OPTIONS, now);

    const visibleHeaders = document.querySelectorAll('#visible-list > .ic-date-header');
    expect(visibleHeaders).toHaveLength(2);
    expect(visibleHeaders[0].getAttribute('data-ic-date-label')).toBe('Today');
    expect(visibleHeaders[1].getAttribute('data-ic-date-label')).toBe('Yesterday');

    // Hidden Gmail view pane was NOT touched
    expect(document.querySelectorAll('#hidden-list > .ic-date-header')).toHaveLength(0);

    // Date headers must be <div>s so Gmail's tr.rowIndex is NEVER shifted
    const visibleRows = document.querySelectorAll<HTMLTableRowElement>('#visible-list > tr.zA');
    expect(visibleRows[0].rowIndex).toBe(0);
    expect(visibleRows[1].rowIndex).toBe(1);
  });

  it('sweep selects only unstarred rows in the date group and clicks Archive', () => {
    const now = new Date(2026, 11, 13, 16, 0, 0);
    document.body.innerHTML = `
      <div class="G-atb"><div id="archive-btn" act="7">Archive</div></div>
      <div role="main">
        <table>
          <tbody>
            <tr class="zA" id="unstarred-row">
              <td><div role="checkbox" id="cb1"></div></td>
              <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
              <td class="xW xY"><span title="Sun, Dec 13, 2026, 3:00 PM">3:00 PM</span></td>
            </tr>
            <tr class="zA" id="starred-row">
              <td><div role="checkbox" id="cb2"></div></td>
              <td><span class="T-KT T-KT-Jp" aria-label="Starred"></span></td>
              <td class="xW xY"><span title="Sun, Dec 13, 2026, 2:00 PM">2:00 PM</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    const archiveBtn = document.getElementById('archive-btn')!;
    // Make toolbar button appear visible in jsdom
    archiveBtn.getClientRects = () => [new DOMRect(0, 0, 24, 24)] as unknown as DOMRectList;
    const archiveSpy = vi.fn();
    archiveBtn.addEventListener('click', archiveSpy);

    const cb1Spy = vi.fn();
    const cb2Spy = vi.fn();
    document.getElementById('cb1')!.addEventListener('click', cb1Spy);
    document.getElementById('cb2')!.addEventListener('click', cb2Spy);

    syncDateGroups(DEFAULT_OPTIONS, now);

    const sweepBtn = document.querySelector<HTMLButtonElement>('.ic-sweep-btn')!;
    sweepBtn.click();

    expect(cb1Spy).toHaveBeenCalledTimes(1);
    expect(cb2Spy).not.toHaveBeenCalled(); // Pinned/starred stays!
    expect(archiveSpy).toHaveBeenCalledTimes(1);
  });
});
