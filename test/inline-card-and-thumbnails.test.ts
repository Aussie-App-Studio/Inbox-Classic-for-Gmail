import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getExpandedBundles, syncBundles } from '../src/content/bundles';
import {
  collectExternalParticipants,
  parseSenderHeader,
  pickPrimaryParticipant,
  pickReplyTargetFromMessages,
} from '../src/content/dom';
import {
  bindInlineCardExpand,
  collapseInlineCard,
  isLikelyHumanEmail,
  syncEmailViewMode,
  toggleInlineCardForRow,
} from '../src/content/inline-card';
import { buildThreadHash } from '../src/content/routing';
import { parsePrintViewHtml } from '../src/content/thread-preview';
import {
  isGenuinePhotoDimensions,
  isLikelyJunkImageFilename,
  syncThumbnails,
} from '../src/content/thumbnails';
import { showUndoToast } from '../src/content/toast';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('inline card uncollapse & photo attachment thumbnails', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    collapseInlineCard();
    vi.restoreAllMocks();
  });

  it('parses view=pt HTML, sanitizes scripts/handlers, and filters out tiny icons', () => {
    const html = `
      <html><body>
        <table class="message">
          <tbody>
            <tr><td>Alice &lt;alice@example.com&gt;</td><td>Mon, Dec 14, 2026</td></tr>
            <tr><td>
              <p onclick="alert(1)">Hello world</p>
              <script>window.hacked = true;</script>
              <img src="https://ssl.gstatic.com/ui/v1/icons/mail/rfr/logo_gmail_server_1x_r2.png" width="143" height="59" />
              <img src="?ui=2&ik=abc&view=fimg&th=123&attid=0.1" width="22" height="22" />
              <img src="?ui=2&ik=abc&view=fimg&th=123&attid=0.2" width="600" height="400" />
            </td></tr>
          </tbody>
        </table>
      </body></html>
    `;

    const parsed = parsePrintViewHtml(html, '/mail/u/0');
    expect(parsed.messages).toHaveLength(1);
    expect(parsed.messages[0].sender).toContain('Alice');
    expect(parsed.messages[0].bodyHtml).not.toContain('<script');
    expect(parsed.messages[0].bodyHtml).not.toContain('onclick');
    expect(parsed.messages[0].bodyHtml).toContain('/mail/u/0/?ui=2');
    expect(parsed.imageUrls).toEqual(['/mail/u/0/?ui=2&ik=abc&view=fimg&th=123&attid=0.2']);
  });

  it('expands and collapses an inline preview card below the clicked row', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          '<table class="message"><tbody><tr><td>Bob</td><td>Today</td></tr><tr><td><p>Quick body</p></td></tr></tbody></table>',
      }),
    );

    document.body.innerHTML = `
      <div role="main">
        <table><tbody class="F cf zt">
          <tr class="zA" data-legacy-thread-id="thread-abc">
            <td class="yX"><span class="yP">Bob</span></td>
            <td class="a4W"><span class="y6">Test Subject</span></td>
          </tr>
        </tbody></table>
      </div>
    `;

    const row = document.querySelector<HTMLElement>('tr.zA')!;
    toggleInlineCardForRow(row);

    expect(row.classList.contains('ic-inline-expanded')).toBe(true);
    expect(document.querySelector('.ic-inline-card-row')).not.toBeNull();

    await new Promise((r) => setTimeout(r, 150));
    expect(document.querySelector('.ic-inline-msg-body')?.textContent).toContain('Quick body');

    collapseInlineCard();
    expect(row.classList.contains('ic-inline-expanded')).toBe(false);
    expect(document.querySelector('.ic-inline-card-row')).toBeNull();
  });

  it('upgrades genuine photo attachment chips into thumbnails while skipping PDFs and junk icons', async () => {
    class MockImage {
      naturalWidth = 800;
      naturalHeight = 600;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    document.body.innerHTML = `
      <div role="main">
        <table><tbody class="F cf zt">
          <tr class="zA" data-legacy-thread-id="thread-img">
            <td class="a4W">
              <div class="brc" title="photo.png"></div>
              <div class="brc" title="company-logo.png"></div>
              <div class="brc" title="doc.pdf"></div>
            </td>
          </tr>
        </tbody></table>
      </div>
    `;

    syncThumbnails(DEFAULT_OPTIONS);
    await new Promise((r) => setTimeout(r, 40));

    const imgChip = document.querySelector('.brc[title="photo.png"]');
    const logoChip = document.querySelector('.brc[title="company-logo.png"]');
    const pdfChip = document.querySelector('.brc[title="doc.pdf"]');
    const thumbStrip = document.querySelector('.ic-thumb-strip');
    const thumbBtn = thumbStrip?.querySelector('.ic-att-thumb-chip');
    expect(imgChip?.getAttribute('data-ic-thumb-hidden')).toBe('true');
    expect(thumbBtn).not.toBeNull();
    expect(thumbBtn?.querySelector('.ic-att-thumb-img')).not.toBeNull();
    expect(logoChip?.getAttribute('data-ic-thumb-hidden')).toBeNull();
    expect(pdfChip?.getAttribute('data-ic-thumb-hidden')).toBeNull();

    // Re-running syncThumbnails after Gmail resets .brc keeps the exact same thumbnail DOM node (zero flicker)
    imgChip?.removeAttribute('data-ic-thumb-hidden');
    syncThumbnails(DEFAULT_OPTIONS);
    expect(imgChip?.getAttribute('data-ic-thumb-hidden')).toBe('true');
    expect(document.querySelector('.ic-thumb-strip .ic-att-thumb-chip')).toBe(thumbBtn);

    expect(isLikelyJunkImageFilename('signature-icon.png')).toBe(true);
    expect(isLikelyJunkImageFilename('spacer.gif')).toBe(true);
    expect(isLikelyJunkImageFilename('IMG_4021.jpg')).toBe(false);

    expect(isGenuinePhotoDimensions(32, 32)).toBe(false);
    expect(isGenuinePhotoDimensions(180, 180)).toBe(false); // small square logo
    expect(isGenuinePhotoDimensions(600, 80)).toBe(false); // skinny email banner
    expect(isGenuinePhotoDimensions(800, 600)).toBe(true);
    expect(isGenuinePhotoDimensions(400, 520)).toBe(true);
  });

  it('keeps an inline-expanded card directly beneath its clicked row inside an expanded bundle', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => '<table class="message"><tbody><tr><td>Ali</td><td>Today</td></tr><tr><td><p>Item 1</p></td></tr></tbody></table>',
      }),
    );

    document.body.innerHTML = `
      <div role="main">
        <table><tbody class="F cf zt">
          <tr class="zA" id="b1" data-legacy-thread-id="t1"><td class="a4W"><div class="ar as"><div class="av">Updates</div></div><span class="y6">Msg 1</span></td></tr>
          <tr class="zA" id="b2" data-legacy-thread-id="t2"><td class="a4W"><div class="ar as"><div class="av">Updates</div></div><span class="y6">Msg 2</span></td></tr>
          <tr class="zA" id="b3" data-legacy-thread-id="t3"><td class="a4W"><div class="ar as"><div class="av">Updates</div></div><span class="y6">Msg 3</span></td></tr>
        </tbody></table>
      </div>
    `;

    getExpandedBundles();
    syncBundles(DEFAULT_OPTIONS, () => {});
    document.querySelector<HTMLElement>('.ic-bundle-row')?.click();
    syncBundles(DEFAULT_OPTIONS, () => {});

    const b1 = document.getElementById('b1')!;
    toggleInlineCardForRow(b1);
    syncBundles(DEFAULT_OPTIONS, () => {});

    expect(b1.nextElementSibling?.classList.contains('ic-inline-card-row')).toBe(true);
    expect(b1.nextElementSibling?.nextElementSibling?.id).toBe('b2');
  });

  it('picks external participant instead of "me" and isolates mousedown/click from Gmail table', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => `
          <table class="message"><tbody>
            <tr><td>Taylor Reed &lt;taylor@example.com&gt;</td><td>Dec 10</td></tr>
            <tr><td><p>My question</p></td></tr>
          </tbody></table>
          <table class="message"><tbody>
            <tr><td>Alex Rivera &lt;alex@example.org&gt;</td><td>Dec 10</td></tr>
            <tr><td><p>Here is the reply</p></td></tr>
          </tbody></table>
        `,
      }),
    );

    document.body.innerHTML = `
      <a aria-label="Google Account: Taylor Reed (taylor@example.com)"></a>
      <div role="main">
        <table><tbody class="F cf zt">
          <tr class="zA" data-legacy-thread-id="thread-alex">
            <td class="yX">
              <span class="yP" email="taylor@example.com">me</span>,
              <span class="yP" email="alex@example.org">Alex</span>
            </td>
            <td class="a4W"><span class="y6">Book of forms</span></td>
          </tr>
        </tbody></table>
      </div>
    `;

    const row = document.querySelector<HTMLElement>('tr.zA')!;
    const tbody = document.querySelector('tbody')!;
    const tbodyMouseDown = vi.fn();
    tbody.addEventListener('mousedown', tbodyMouseDown);

    expect(pickPrimaryParticipant(row, 'taylor@example.com')).toEqual({
      name: 'Alex',
      email: 'alex@example.org',
    });

    toggleInlineCardForRow(row, 'inline');
    const replyBtn = document.querySelector<HTMLButtonElement>('.ic-inline-reply-primary')!;
    expect(replyBtn.title).toContain('Reply to Alex');

    // Mousedown inside inline card must NOT bubble to Gmail's tbody
    replyBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(tbodyMouseDown).not.toHaveBeenCalled();

    await new Promise((r) => setTimeout(r, 150));
    expect(replyBtn.title).toContain('Reply to Alex Rivera');
    expect(document.querySelector('.ic-inline-subtitle')?.textContent).toBe(
      'Alex Rivera <alex@example.org>',
    );
  });

  it('parses sender headers and builds view-preserving thread hashes', () => {
    expect(parseSenderHeader('Alex Rivera <alex@example.org>')).toEqual({
      name: 'Alex Rivera',
      email: 'alex@example.org',
    });
    expect(
      pickReplyTargetFromMessages(
        [
          { sender: 'Alex Rivera <alex@example.org>' },
          { sender: 'Taylor Reed <taylor@example.com>' },
        ],
        'taylor@example.com',
      ),
    ).toEqual({
      name: 'Alex Rivera',
      email: 'alex@example.org',
    });
    expect(buildThreadHash('abc123', '#search/book+of+forms')).toBe('#search/book+of+forms/abc123');
    expect(buildThreadHash('abc123', '#label/CRCA/p2')).toBe('#label/CRCA/abc123');
    expect(buildThreadHash('abc123', '#inbox')).toBe('#inbox/abc123');
    expect(buildThreadHash('abc123', '#inbox/FMfcgzQjhSwZkrTVKbrFszdlxXjsQSGd')).toBe(
      '#inbox/abc123',
    );
    expect(buildThreadHash('abc123', '#label/CRCA/1a26dbeccc4acdea')).toBe('#label/CRCA/abc123');
  });

  it('recognizes Send-mail-as alias as self and shows Reply All vs Individual selector on group emails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => `
          <table class="message"><tbody>
            <tr><td>Sam Morgan &lt;sam@example.org&gt;</td><td>26 Nov</td></tr>
            <tr><td>To: Taylor Reed &lt;taylor@work.example.com&gt;, Jordan Lee &lt;jordan@example.org&gt;</td></tr>
            <tr><td><p>Looks really good.</p></td></tr>
          </tbody></table>
          <table class="message"><tbody>
            <tr><td>Taylor Reed &lt;taylor@work.example.com&gt;</td><td>26 Nov</td></tr>
            <tr><td>To: Sam Morgan &lt;sam@example.org&gt;, Jordan Lee &lt;jordan@example.org&gt;</td></tr>
            <tr><td><p>Heh heh.</p></td></tr>
          </tbody></table>
        `,
      }),
    );

    document.body.innerHTML = `
      <a aria-label="Google Account: Taylor Reed (taylor@gmail.example.com)"></a>
      <div role="main">
        <table><tbody class="F cf zt">
          <tr class="zA" data-legacy-thread-id="thread-group">
            <td class="yX">
              <span class="yP" email="taylor@work.example.com">me</span>,
              <span class="yP" email="sam@example.org">Sam</span>
            </td>
            <td class="a4W"><span class="y6">Links</span></td>
          </tr>
        </tbody></table>
      </div>
    `;

    const row = document.querySelector<HTMLElement>('tr.zA')!;
    toggleInlineCardForRow(row, 'inline');
    await new Promise((r) => setTimeout(r, 150));

    // Alias taylor@work.example.com is recognized as self, so Sam & Jordan are the 2 external participants
    const replyBtn = document.querySelector<HTMLButtonElement>('.ic-inline-reply-primary')!;
    const replyAllBtn = document.querySelector<HTMLButtonElement>('.ic-inline-reply-all')!;
    expect(replyBtn.textContent).toContain('Reply');
    expect(replyAllBtn.hidden).toBe(false);
    expect(replyAllBtn.textContent).toContain('Reply all');
    expect(replyAllBtn.title).toContain('Sam, Jordan');

    // Direct helper check
    const externals = collectExternalParticipants(row, [
      {
        sender: 'Sam Morgan <sam@example.org>',
        recipients: ['Taylor Reed <taylor@work.example.com>', 'Jordan Lee <jordan@example.org>'],
      },
    ]);
    expect(externals.map((p) => p.email)).toEqual(['sam@example.org', 'jordan@example.org']);
  });

  it('opens in right-side reading pane, swaps threads cleanly, and switches modes live', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) =>
        Promise.resolve({
          ok: true,
          text: async () =>
            `<table class="message"><tbody><tr><td>Sender</td><td>Today</td></tr><tr><td><p>Body for ${url}</p></td></tr></tbody></table>`,
        }),
      ),
    );

    document.body.innerHTML = `
      <div role="main">
        <table><tbody class="F cf zt">
          <tr class="zA" id="r1" data-legacy-thread-id="th-1">
            <td class="yX"><span class="yP">Alice</span></td>
            <td class="a4W"><span class="y6">First email</span></td>
          </tr>
          <tr class="zA" id="r2" data-legacy-thread-id="th-2">
            <td class="yX"><span class="yP">Bob</span></td>
            <td class="a4W"><span class="y6">Second email</span></td>
          </tr>
        </tbody></table>
      </div>
    `;

    const r1 = document.getElementById('r1')!;
    const r2 = document.getElementById('r2')!;

    toggleInlineCardForRow(r1, 'side');
    const pane = document.querySelector<HTMLElement>('aside.ic-side-pane');
    expect(pane).not.toBeNull();
    expect(pane?.getAttribute('data-ic-thread-id')).toBe('th-1');
    expect(r1.classList.contains('ic-side-active')).toBe(true);
    expect(document.querySelector('.ic-inline-card-row')).toBeNull();
    // 2-tier side pane header puts action toolbar above subject and includes whisper-quiet shortcut bar
    const sideHeader = pane?.querySelector('.ic-inline-card-header');
    expect(sideHeader?.firstElementChild?.classList.contains('ic-inline-actions')).toBe(true);
    expect(pane?.querySelector('.ic-side-shortcut-bar')).not.toBeNull();

    // Switching to another email reuses the same <aside> shell and swaps its content
    toggleInlineCardForRow(r2, 'side');
    expect(document.querySelectorAll('aside.ic-side-pane')).toHaveLength(1);
    expect(document.querySelector('aside.ic-side-pane')).toBe(pane);
    expect(pane?.getAttribute('data-ic-thread-id')).toBe('th-2');
    expect(r1.classList.contains('ic-side-active')).toBe(false);
    expect(r2.classList.contains('ic-side-active')).toBe(true);

    // Live-switching from side -> inline re-opens the same row inline
    syncEmailViewMode('inline');
    expect(document.querySelector('aside.ic-side-pane')).toBeNull();
    expect(document.querySelector('.ic-inline-card-row')).not.toBeNull();
    expect(r2.classList.contains('ic-inline-expanded')).toBe(true);

    // Live-switching to full collapses any open card
    syncEmailViewMode('full');
    await new Promise((r) => setTimeout(r, 220));
    expect(document.querySelector('.ic-inline-card-row')).toBeNull();
    expect(r2.classList.contains('ic-inline-expanded')).toBe(false);
  });

  it('auto-marks unread rows as read, collapses older messages, renders unsubscribe, attachments, body highlights, and Undo toast', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => `
          <table class="message"><tbody>
            <tr><td>Alice &lt;alice@example.com&gt;</td><td>Dec 10</td></tr>
            <tr><td><p>Earlier message body</p></td></tr>
          </tbody></table>
          <table class="message"><tbody>
            <tr><td>Newsletter &lt;news@example.com&gt;</td><td>Dec 14</td></tr>
            <tr><td>
              <p>Your verification code is 482910.</p>
              <a href="https://example.com/unsubscribe?id=1">Unsubscribe</a>
              <table class="att"><tbody><tr><td>
                <a href="?ui=2&view=att&th=th-rich&attid=0.1&disp=safe">invoice.pdf</a>
              </td></tr></tbody></table>
            </td></tr>
          </tbody></table>
        `,
      }),
    );

    document.body.innerHTML = `
      <div role="main">
        <table><tbody class="F cf zt">
          <tr class="zA zE" id="rich-row" data-legacy-thread-id="th-rich">
            <td class="yX"><span class="yP">Newsletter</span></td>
            <td class="a4W"><span class="y6">Security Notice</span></td>
          </tr>
        </tbody></table>
      </div>
    `;

    const row = document.getElementById('rich-row')!;
    expect(row.classList.contains('zE')).toBe(true);

    toggleInlineCardForRow(row, 'inline');
    // Unread row is automatically marked read
    expect(row.classList.contains('zE')).toBe(false);
    expect(row.classList.contains('yO')).toBe(true);
    expect(document.querySelector('.ic-inline-reply-primary')).not.toBeNull();
    expect(document.querySelector('.ic-inline-reply-open-gmail')).not.toBeNull();

    await new Promise((r) => setTimeout(r, 150));

    // Older message starts collapsed; latest message stays expanded
    const msgs = document.querySelectorAll('.ic-inline-msg');
    expect(msgs).toHaveLength(2);
    expect(msgs[0].classList.contains('is-collapsed')).toBe(true);
    expect(msgs[1].classList.contains('is-collapsed')).toBe(false);

    // Unsubscribe pill, body highlight chip (2FA code), and attachment chip are rendered
    expect(document.querySelector('.ic-inline-unsub-pill')).not.toBeNull();
    expect(document.querySelector('.ic-inline-smart-strip .ic-highlight-code')?.textContent).toBe(
      'Code: 482910',
    );
    expect(document.querySelector('.ic-inline-att-chip .ic-inline-att-name')?.textContent).toBe(
      'invoice.pdf',
    );

    // Undo toast invokes callback when clicked
    const onUndo = vi.fn();
    showUndoToast('Marked as done', onUndo);
    const undoBtn = document.querySelector<HTMLButtonElement>('.ic-toast-action');
    expect(undoBtn?.textContent).toBe('Undo');
    undoBtn?.click();
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('classifies human vs automated emails accurately for Smart (Auto) view mode', () => {
    document.body.innerHTML = `
      <table><tbody>
        <tr class="zA" id="human" data-legacy-thread-id="t1">
          <td class="yX"><span class="yP" email="alex@example.org">Alex</span></td>
          <td class="a4W"><span class="y6">Coffee on Thursday?</span></td>
        </tr>
        <tr class="zA" id="active-thread" data-legacy-thread-id="t2">
          <td class="yX">
            <span class="yP" email="support@vendor.com">Support</span>,
            <span class="yP" email="taylor@example.com">me</span>
          </td>
          <td class="a4W"><span class="y6">Re: Ticket #402</span></td>
        </tr>
        <tr class="zA" id="noreply" data-legacy-thread-id="t3">
          <td class="yX"><span class="yP" email="noreply@bank.com.au">Bank</span></td>
          <td class="a4W"><span class="y6">Your statement is ready</span></td>
        </tr>
        <tr class="zA" id="bundled" data-ic-bundle-label="Newsletters" data-legacy-thread-id="t4">
          <td class="yX"><span class="yP" email="alex@writer.io">Alex</span></td>
          <td class="a4W"><span class="y6">Issue #42</span></td>
        </tr>
        <tr class="zA" id="otp" data-legacy-thread-id="t5">
          <td class="yX"><span class="yP" email="auth@service.io">Service</span></td>
          <td class="a4W"><span class="y6">Your verification code is 123456</span></td>
        </tr>
      </tbody></table>
    `;

    expect(isLikelyHumanEmail(document.getElementById('human')!)).toBe(true);
    expect(isLikelyHumanEmail(document.getElementById('active-thread')!)).toBe(true);
    expect(isLikelyHumanEmail(document.getElementById('noreply')!)).toBe(false);
    expect(isLikelyHumanEmail(document.getElementById('bundled')!)).toBe(false);
    expect(isLikelyHumanEmail(document.getElementById('otp')!)).toBe(false);
  });

  it('preserves exact native tr.rowIndex under <div> headers and routes reordered bundle members by legacyThreadId', () => {
    window.location.hash = '#inbox/FMfcgzQjhSwZkrTVKbrFszdlxXjsQSGd';
    document.body.innerHTML = `
      <div role="main">
        <table><tbody class="F cf zt">
          <div class="ic-date-header" data-ic-owned="true"><div class="ic-row-cell">Today</div></div>
          <tr class="zA" id="top-email" data-legacy-thread-id="thread-top-exact">
            <td class="yX"><span class="yP" email="alex@example.org">Alex</span></td>
            <td class="a4W"><span class="y6">Top Email</span></td>
          </tr>
          <tr class="zA" id="retreat" data-ic-bundle-member-open="true" data-legacy-thread-id="thread-retreat-exact">
            <td class="yX">
              <span class="yP" email="anita@example.org">Anita</span>,
              <span class="yP" email="taylor@example.com">me</span>
            </td>
            <td class="a4W"><span class="y6">NSW Women's Retreat</span></td>
          </tr>
        </tbody></table>
      </div>
    `;

    // Because ic-date-header is a <div>, the top email keeps rowIndex === 0 (native Gmail click works!)
    const topEmail = document.querySelector<HTMLTableRowElement>('#top-email')!;
    expect(topEmail.rowIndex).toBe(0);

    const tbody = document.querySelector('tbody')!;
    const nativeGmailEventSpy = vi.fn();
    tbody.addEventListener('mousedown', nativeGmailEventSpy);
    tbody.addEventListener('mouseup', nativeGmailEventSpy);
    tbody.addEventListener('click', nativeGmailEventSpy);

    bindInlineCardExpand(() => ({ ...DEFAULT_OPTIONS, emailViewMode: 'smart' }));

    // Clicking a normal human email lets Gmail's native handler run with exact rowIndex === 0
    topEmail.querySelector<HTMLElement>('.y6')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
    );
    expect(nativeGmailEventSpy).toHaveBeenCalledTimes(1);

    nativeGmailEventSpy.mockClear();

    // Clicking a reordered expanded-bundle member blocks Gmail's rowIndex handler and routes by exact legacyId
    const retreatCell = document.querySelector<HTMLElement>('#retreat .y6')!;
    for (const type of ['mousedown', 'mouseup', 'click'] as const) {
      retreatCell.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
    }
    expect(nativeGmailEventSpy).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#inbox/thread-retreat-exact');
  });
});
