import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractHighlights, syncHighlights } from '../src/content/highlights';

describe('inline highlights & copy toast', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('extracts 2FA codes, order references, and flight numbers without false positives', () => {
    expect(extractHighlights('Your verification code is 482910 for login')).toEqual([
      { kind: 'code', label: 'Code: 482910', value: '482910' },
    ]);

    expect(extractHighlights('Order #AMZ-99412 has shipped')).toEqual([
      { kind: 'order', label: 'Ref: AMZ-99412', value: 'AMZ-99412' },
    ]);

    expect(extractHighlights('Check-in open for flight QF 401 to Melbourne')).toEqual([
      { kind: 'flight', label: 'Flight QF 401', value: 'QF 401' },
    ]);

    expect(extractHighlights('Join Google Meet: https://meet.google.com/abc-defg-hij')).toEqual([
      {
        kind: 'meeting',
        label: 'Join Meet',
        value: 'https://meet.google.com/abc-defg-hij',
        href: 'https://meet.google.com/abc-defg-hij',
      },
    ]);

    expect(extractHighlights('Zoom call https://us02web.zoom.us/j/1234567890')).toEqual([
      {
        kind: 'meeting',
        label: 'Join Zoom',
        value: 'https://us02web.zoom.us/j/1234567890',
        href: 'https://us02web.zoom.us/j/1234567890',
      },
    ]);

    expect(extractHighlights('Church Newsletter - Final Issue for 2026')).toEqual([]);
  });

  it('injects highlight chips and copies value with a toast on click', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    document.body.innerHTML = `
      <div role="main">
        <table>
          <tbody class="F cf zt">
            <tr class="zA">
              <td class="a4W">
                <div class="xT">
                  <span class="y6">Security verification code: 739104</span>
                  <span class="y2"> - Use this one-time code</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    syncHighlights();

    const chip = document.querySelector<HTMLButtonElement>('.ic-highlight-chip');
    expect(chip).not.toBeNull();
    expect(chip?.textContent).toBe('Code: 739104');

    chip?.click();
    expect(writeText).toHaveBeenCalledWith('739104');

    const toast = document.getElementById('ic-material-toast');
    expect(toast?.textContent).toBe('Copied 739104');
    expect(toast?.classList.contains('is-visible')).toBe(true);
  });
});
