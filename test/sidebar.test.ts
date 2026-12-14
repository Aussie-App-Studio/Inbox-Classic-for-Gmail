import { beforeEach, describe, expect, it } from 'vitest';
import { syncSidebar } from '../src/content/sidebar';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('sidebar ordering, icons, and sections', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.location.hash = '#inbox';
  });

  it('orders Inbox -> Snoozed -> Done, tags native icons, and creates Bundled/Unbundled sections', () => {
    document.body.innerHTML = `
      <div role="navigation" class="aeN">
        <div class="wT">
          <div class="byl">
            <div class="TK">
              <div class="aim"><div class="TO"><div class="TN aHS-bnt"><div class="qj"></div><div class="nU"><a href="#inbox">Inbox</a></div></div></div></div>
              <div class="aim"><div class="TO"><div class="TN aHS-bu1"><div class="qj"></div><div class="nU"><a href="#snoozed">Snoozed</a></div></div></div></div>
              <div class="aim"><div class="TO"><div class="TN aHS-aHO"><div class="qj"></div><div class="nU"><a href="#all">All Mail</a></div></div></div></div>
            </div>
          </div>
          <div class="zw">
            <div class="TK">
              <div class="aim"><div class="TO" data-tooltip="Receipts"><div class="TN aHS-bnr"><div class="qj"></div><div class="nU"><a href="#label/Receipts">Receipts</a></div></div></div></div>
            </div>
          </div>
        </div>
      </div>
    `;

    syncSidebar(DEFAULT_OPTIONS);

    const inboxRow = document.querySelector<HTMLElement>('[data-ic-gmail-nav="inbox"]')!;
    const snoozedRow = document.querySelector<HTMLElement>('[data-ic-nav="snoozed"]')!;
    const doneRow = document.querySelector<HTMLElement>('[data-ic-nav="done"]')!;
    const travelRow = document.querySelector<HTMLElement>('[data-ic-nav="travel"]')!;
    const financeRow = document.querySelector<HTMLElement>('[data-ic-nav="finance"]')!;

    expect(Number(inboxRow.style.order)).toBeLessThan(Number(snoozedRow.style.order));
    expect(Number(snoozedRow.style.order)).toBeLessThan(Number(doneRow.style.order));
    expect(Number(doneRow.style.order)).toBeLessThan(Number(travelRow.style.order));
    expect(Number(travelRow.style.order)).toBeLessThan(Number(financeRow.style.order));

    expect(inboxRow.querySelector('.qj')?.getAttribute('data-ic-icon')).toBe('inbox');

    expect(document.querySelector('[data-ic-section-header="bundled"]')).not.toBeNull();
    expect(document.querySelector('[data-ic-section-header="unbundled"]')).not.toBeNull();
  });
});
