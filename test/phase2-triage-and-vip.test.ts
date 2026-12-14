import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collapseInlineCard } from '../src/content/inline-card';
import { toggleRowPin, triggerRowDone } from '../src/content/row-actions';
import {
  getVipSenders,
  hideSenderMiniCard,
  isVipSender,
  syncVipRowBadges,
  toggleVipSender,
} from '../src/content/sender-card';
import {
  bindTriageFlow,
  isTriageFlowActive,
  startTriageFlow,
  stopTriageFlow,
} from '../src/content/triage-flow';

function mountMockInbox(rowsHtml: string): void {
  document.body.innerHTML = `
    <div role="main">
      <div class="Cp">
        <table><tbody>${rowsHtml}</tbody></table>
      </div>
    </div>
  `;
  // jsdom doesn't compute layout boxes; stub getClientRects so isVisible() returns true
  for (const el of document.querySelectorAll('div[role="main"] tr.zA, div[role="main"] tbody')) {
    Object.defineProperty(el, 'getClientRects', {
      configurable: true,
      value: () => [{ width: 600, height: 48 }],
    });
  }
}

describe('Phase 2 — VIP Senders & Row Actions', () => {
  beforeEach(() => {
    window.location.hash = '#inbox';
  });

  afterEach(async () => {
    hideSenderMiniCard();
    for (const email of getVipSenders()) {
      await toggleVipSender(email);
    }
    document.body.innerHTML = '';
  });

  it('toggles VIP sender state and stamps data-ic-vip on matching rows', async () => {
    mountMockInbox(`
      <tr class="zA" data-legacy-thread-id="t1">
        <td class="oZ-x3"></td>
        <td class="yX"><span class="zF" email="boss@company.com">Alex Boss</span></td>
        <td><span class="y6">Q4 Priorities</span></td>
      </tr>
      <tr class="zA" data-legacy-thread-id="t2">
        <td class="oZ-x3"></td>
        <td class="yX"><span class="zF" email="promo@store.com">Store</span></td>
        <td><span class="y6">Sale</span></td>
      </tr>
    `);

    expect(isVipSender('boss@company.com')).toBe(false);
    const nowVip = await toggleVipSender('boss@company.com');
    expect(nowVip).toBe(true);
    expect(isVipSender('BOSS@company.com')).toBe(true);

    syncVipRowBadges();
    const rows = document.querySelectorAll('tr.zA');
    expect(rows[0].getAttribute('data-ic-vip')).toBe('true');
    expect(rows[1].hasAttribute('data-ic-vip')).toBe(false);
  });

  it('triggers Done and Pin actions cleanly on a row', () => {
    mountMockInbox(`
      <tr class="zA" data-legacy-thread-id="t1">
        <td class="apU"><span class="T-KT aXw"></span></td>
        <td><ul class="bqY"><li class="bqX brq"></li></ul></td>
      </tr>
    `);
    const row = document.querySelector<HTMLElement>('tr.zA')!;
    const doneBtn = row.querySelector<HTMLElement>('.bqX.brq')!;
    const doneSpy = vi.fn();
    doneBtn.addEventListener('click', doneSpy);

    const pinned = toggleRowPin(row);
    expect(pinned).toBe(true);

    const archived = triggerRowDone(row);
    expect(archived).toBe(true);
    expect(doneSpy).toHaveBeenCalledTimes(1);
    expect(row.classList.contains('ic-row-clearing')).toBe(true);
  });
});

describe('Phase 2 — Focus Triage Sprint Mode', () => {
  beforeEach(() => {
    window.location.hash = '#inbox';
    bindTriageFlow();
  });

  afterEach(() => {
    stopTriageFlow();
    collapseInlineCard(false);
    document.body.innerHTML = '';
  });

  it('starts Focus Triage, renders HUD, advances on E (Done), and exits on Escape', () => {
    mountMockInbox(`
      <tr class="zA" data-legacy-thread-id="t10">
        <td class="yX"><span class="zF" email="a@example.com">Alice</span></td>
        <td><span class="y6">First email</span><ul class="bqY"><li class="bqX brq"></li></ul></td>
      </tr>
      <tr class="zA" data-legacy-thread-id="t11">
        <td class="yX"><span class="zF" email="b@example.com">Bob</span></td>
        <td><span class="y6">Second email</span><ul class="bqY"><li class="bqX brq"></li></ul></td>
      </tr>
    `);

    expect(startTriageFlow()).toBe(true);
    expect(isTriageFlowActive()).toBe(true);
    expect(document.documentElement.classList.contains('ic-triage-active')).toBe(true);
    expect(document.querySelector('.ic-triage-hud')).not.toBeNull();
    expect(document.querySelector('.ic-triage-counter')?.textContent).toContain('1 of 2');

    // Press E to mark first row Done and advance to second row
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    expect(document.querySelector('.ic-triage-counter')?.textContent).toContain('1 of 1 · 1 cleared');

    // Press Escape to exit Focus Triage
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isTriageFlowActive()).toBe(false);
    expect(document.querySelector('.ic-triage-hud')).toBeNull();
  });
});
