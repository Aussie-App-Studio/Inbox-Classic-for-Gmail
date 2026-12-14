import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';
import { rowBreaksThroughDeliveryWindow } from '../src/content/bundles';
import { clearDismissedNowItems, extractNowShelfItems } from '../src/content/now-shelf';
import { getVipSenders, toggleVipSender } from '../src/content/sender-card';
import { parsePrintViewHtml } from '../src/content/thread-preview';
import { extractOrderStorySummary } from '../src/content/trips';

function makeRow(opts: {
  id: string;
  sender?: string;
  email?: string;
  subject: string;
  snippet?: string;
}): HTMLElement {
  const tr = document.createElement('tr');
  tr.className = 'zA';
  tr.setAttribute('data-legacy-thread-id', opts.id);
  tr.innerHTML = `
    <td class="yX"><span class="zF" email="${opts.email ?? 'sender@example.com'}">${opts.sender ?? 'Sender'}</span></td>
    <td><span class="y6">${opts.subject}</span><span class="y2">${opts.snippet ?? ''}</span></td>
  `;
  return tr;
}

describe('Phase 3 — Unsubscribe Detection', () => {
  it('detects one-click unsubscribe links from print-view HTML', () => {
    const html = `
      <table class="message">
        <tbody>
          <tr><td>Digest &lt;news@digest.io&gt;</td><td>Dec 14</td></tr>
          <tr>
            <td>
              <p>Weekly roundup of great links.</p>
              <a href="https://digest.io/prefs">Manage preferences</a>
              <a href="https://digest.io/unsub?id=42">Unsubscribe</a>
            </td>
          </tr>
        </tbody>
      </table>
    `;
    const parsed = parsePrintViewHtml(html);
    expect(parsed.unsubscribeUrl).toBe('https://digest.io/unsub?id=42');
  });
});

describe('Phase 3 — Live Now Shelf', () => {
  afterEach(() => {
    clearDismissedNowItems();
  });

  it('hoists 2FA codes, meetings, deliveries, flights, and bills up to 4 items', () => {
    const rows = [
      makeRow({
        id: 't1',
        sender: 'Bank',
        subject: 'Security alert',
        snippet: 'Your verification code is 849201',
      }),
      makeRow({
        id: 't2',
        sender: 'Calendar',
        subject: 'Standup',
        snippet: 'Join https://meet.google.com/abc-defg-hij',
      }),
      makeRow({
        id: 't3',
        sender: 'Amazon',
        subject: 'Out for delivery today',
        snippet: 'Your package is arriving today by 6pm',
      }),
      makeRow({
        id: 't4',
        sender: 'Electric Co',
        subject: 'Bill due tomorrow',
        snippet: 'Your monthly statement is ready',
      }),
      makeRow({
        id: 't5',
        sender: 'Qantas',
        subject: 'Flight QF12 check-in open',
        snippet: 'Boarding pass ready',
      }),
    ];

    const items = extractNowShelfItems(rows);
    expect(items).toHaveLength(4);
    expect(items.map((i) => i.kind)).toEqual(['code', 'meeting', 'delivery', 'bill']);
    expect(items[0].actionValue).toBe('849201');
  });
});

describe('Phase 3 — Smart Stories (Active Orders)', () => {
  it('groups 2+ order/shipping rows with extracted order refs', () => {
    const rows = [
      makeRow({
        id: 'o1',
        sender: 'Amazon',
        subject: 'Order #AMZ-998877 confirmed',
        snippet: 'We have received your order',
      }),
      makeRow({
        id: 'o2',
        sender: 'AusPost',
        subject: 'Your parcel has shipped',
        snippet: 'Tracking #AP-123456 on the way',
      }),
    ];

    const summary = extractOrderStorySummary(rows);
    expect(summary).not.toBeNull();
    expect(summary?.items).toHaveLength(2);
    expect(summary?.refs).toContain('AMZ-998877');
    expect(summary?.refs).toContain('AP-123456');
  });
});

describe('Phase 3 — Opt-in Delivery Windows (OFF by default)', () => {
  afterEach(async () => {
    for (const email of getVipSenders()) {
      await toggleVipSender(email);
    }
  });

  it('keeps Delivery Windows off by default and lets VIPs & 2FA codes break through', async () => {
    expect(DEFAULT_OPTIONS.bundleQuietHours).toBe(false);

    const promoRow = makeRow({
      id: 'p1',
      email: 'deals@shop.com',
      subject: '50% off weekend sale',
    });
    const codeRow = makeRow({
      id: 'c1',
      email: 'noreply@auth.com',
      subject: 'Login verification',
      snippet: 'Your login code is 123456',
    });
    const vipRow = makeRow({
      id: 'v1',
      email: 'ceo@work.com',
      subject: 'Quick check-in',
    });

    await toggleVipSender('ceo@work.com');

    expect(rowBreaksThroughDeliveryWindow(promoRow)).toBe(false);
    expect(rowBreaksThroughDeliveryWindow(codeRow)).toBe(true);
    expect(rowBreaksThroughDeliveryWindow(vipRow)).toBe(true);
  });
});
