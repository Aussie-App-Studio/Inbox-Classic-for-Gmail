import { beforeEach, describe, expect, it } from 'vitest';
import { syncHeader } from '../src/content/header';
import { runDiagnostics } from '../src/content/selectors';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('header and diagnostics', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-ic-view');
    document.body.innerHTML = `
      <header role="banner">
        <a aria-label="Gmail" href="#inbox"><img src="logo.png" /></a>
        <div class="bGJ"><button>Settings</button></div>
      </header>
      <div role="navigation"><div class="wT"><div class="byl"><div class="TN aHS-bu1"></div></div></div></div>
      <div role="main"><table><tbody>
        <tr class="zA">
          <td><div role="checkbox"></div></td>
          <td><span class="T-KT aXw" aria-label="Not starred"></span></td>
          <td class="xW xY"><span title="Sun, Dec 13, 2026, 3:00 PM">3:00 PM</span></td>
        </tr>
      </tbody></table></div>
      <div gh="cm">Compose</div>
      <a aria-label="Google Account: Test User (test@gmail.com)"></a>
    `;
    window.location.hash = '#snoozed';
  });

  it('updates view attribute, title attribute, and injects Pinned toggle', () => {
    syncHeader(DEFAULT_OPTIONS);

    expect(document.documentElement.dataset.icView).toBe('snoozed');
    const logo = document.querySelector('a[aria-label="Gmail"]')!;
    expect(logo.getAttribute('data-ic-title')).toBe('Snoozed');

    const toggle = document.querySelector<HTMLButtonElement>('.ic-pinned-toggle');
    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
  });

  it('reports passing diagnostics for matched Gmail landmarks', () => {
    const report = runDiagnostics();
    expect(report.viewId).toBe('snoozed');
    expect(report.failed).toBe(0);
    expect(report.passed).toBeGreaterThanOrEqual(10);
  });
});
