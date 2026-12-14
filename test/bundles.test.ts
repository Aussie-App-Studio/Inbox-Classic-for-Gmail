import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearExpandedBundles,
  closeBundleMenu,
  pickBundleLabel,
  syncBundles,
} from '../src/content/bundles';
import { setLabelBundled } from '../src/content/label-sections';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('bundles & inline expansion', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.location.hash = '#inbox';
    clearExpandedBundles();
  });

  it('prioritizes user bundled labels over categories and follows classic category order', async () => {
    await setLabelBundled('Receipts', true);
    expect(pickBundleLabel(['Updates', 'Promotions'], DEFAULT_OPTIONS)).toBe('Updates');
    expect(pickBundleLabel(['Promotions', 'Travel'], DEFAULT_OPTIONS)).toBe('Travel');
    expect(pickBundleLabel(['Travel', 'Receipts'], DEFAULT_OPTIONS)).toBe('Receipts');
    expect(pickBundleLabel(['Unbundled/Later', 'Updates'], DEFAULT_OPTIONS)).toBeNull();
  });

  it('counts only visible non-starred rows and supports inline expand/collapse', async () => {
    document.body.innerHTML = `
      <div class="G-atb"><div id="archive-btn" class="T-I" act="7" aria-label="Archive">Archive</div></div>
      <div role="main">
        <table>
          <tbody id="inbox-list">
            <tr class="zA zE" id="p1">
              <td><div role="checkbox" id="cb1"></div></td>
              <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
              <td class="yX"><div class="yW"><span email="a@shop.com" name="Shop">Shop</span></div></td>
              <td><div class="ar"><span class="at" title="Promotions">Promotions</span></div></td>
            </tr>
            <tr class="zA" id="p2">
              <td><div role="checkbox" id="cb2"></div></td>
              <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
              <td class="yX"><div class="yW"><span email="b@deals.com" name="Deals">Deals</span></div></td>
              <td><div class="ar"><span class="at" title="Promotions">Promotions</span></div></td>
            </tr>
            <tr class="zA" id="p-starred">
              <td><div role="checkbox" id="cb3"></div></td>
              <td><span class="T-KT T-KT-Jp" aria-label="Starred"></span></td>
              <td class="yX"><div class="yW"><span email="vip@deals.com" name="VIP">VIP</span></div></td>
              <td><div class="ar"><span class="at" title="Promotions">Promotions</span></div></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    const rerun = (): void => syncBundles(DEFAULT_OPTIONS, rerun);
    rerun();

    const bundleRow = document.querySelector<HTMLElement>('tr.ic-bundle-row')!;
    expect(bundleRow).not.toBeNull();
    expect(bundleRow.getAttribute('data-ic-bundle-label')).toBe('Promotions');
    expect(bundleRow.querySelector('.ic-bundle-count')?.textContent).toBe('(2)');
    expect(bundleRow.querySelector('.ic-bundle-title')?.classList.contains('is-unread')).toBe(true);

    // Members hidden by default, starred row stays unbundled
    expect(document.getElementById('p1')?.getAttribute('data-ic-bundled')).toBe('true');
    expect(document.getElementById('p2')?.getAttribute('data-ic-bundled')).toBe('true');
    expect(document.getElementById('p-starred')?.hasAttribute('data-ic-bundled')).toBe(false);

    // Click to expand inline
    bundleRow.click();
    const expandedHeader = document.querySelector<HTMLElement>('tr.ic-bundle-row')!;
    expect(expandedHeader.getAttribute('data-ic-bundle-expanded')).toBe('true');
    expect(document.getElementById('p1')?.getAttribute('data-ic-bundle-member-open')).toBe('true');
    expect(document.getElementById('p2')?.getAttribute('data-ic-bundle-member-open')).toBe('true');

    // Escape collapses inline bundle
    expandedHeader.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.getElementById('p1')?.getAttribute('data-ic-bundled')).toBe('true');

    // Bundle sweep archives only that bundle's unstarred rows
    const archiveBtn = document.getElementById('archive-btn')!;
    archiveBtn.getClientRects = () => [new DOMRect(0, 0, 24, 24)] as unknown as DOMRectList;
    const archiveSpy = vi.fn();
    archiveBtn.addEventListener('click', archiveSpy);
    const cb1Spy = vi.fn();
    const cb3Spy = vi.fn();
    document.getElementById('cb1')!.addEventListener('click', cb1Spy);
    document.getElementById('cb3')!.addEventListener('click', cb3Spy);

    document.querySelector<HTMLButtonElement>('.ic-bundle-sweep')!.click();
    expect(cb1Spy).toHaveBeenCalledTimes(1);
    expect(cb3Spy).not.toHaveBeenCalled();
    expect(archiveSpy).toHaveBeenCalledTimes(1);

    // Bundle ⋮ menu opens with "Open full view" + bulk toolbar actions and closes cleanly
    const moreBtn = document.querySelector<HTMLButtonElement>('.ic-bundle-open-full')!;
    moreBtn.click();
    await Promise.resolve();
    const menu = document.querySelector('.ic-bundle-menu');
    expect(menu).not.toBeNull();
    expect(menu?.textContent).toContain('Open full view');
    expect(menu?.textContent).toContain('Archive');
    closeBundleMenu(true);
    expect(document.querySelector('.ic-bundle-menu')).toBeNull();
  });

  it('places bundles at the top of Today when bundleInToday is enabled', () => {
    document.body.innerHTML = `
      <div role="main">
        <table>
          <tbody>
            <tr class="ic-date-header" data-ic-date-label="Today"><td>Today</td></tr>
            <tr class="zA" id="loose-row">
              <td><div role="checkbox"></div></td>
              <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
            </tr>
            <tr class="zA" id="promo-row">
              <td><div role="checkbox"></div></td>
              <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
              <td><div class="ar"><span class="at" title="Promotions">Promotions</span></div></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    syncBundles({ ...DEFAULT_OPTIONS, bundleInToday: true }, () => {});
    const rows = Array.from(document.querySelectorAll('tbody > tr'));
    expect(rows[0].classList.contains('ic-date-header')).toBe(true);
    expect(rows[1].classList.contains('ic-bundle-row')).toBe(true);
    expect(rows[2].id).toBe('loose-row');
  });
});
