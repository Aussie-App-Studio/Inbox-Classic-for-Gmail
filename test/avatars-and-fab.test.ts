import { beforeEach, describe, expect, it } from 'vitest';
import { clearAvatars, sha256Hex, syncAvatars } from '../src/content/avatars';
import { syncFab } from '../src/content/fab';
import { DEFAULT_OPTIONS } from '../src/shared/defaults';

describe('avatars and floating compose FAB', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('injects colored initial avatars preferring non-self participants', () => {
    document.body.innerHTML = `
      <a aria-label="Google Account: Jesse (jesse@gmail.com)"></a>
      <div role="main">
        <table>
          <tbody>
            <tr class="zA">
              <td class="oZ-x3 xY"><div class="T-Jo" role="checkbox"></div></td>
              <td class="yX">
                <div class="yW">
                  <span email="jesse@gmail.com" name="me">me</span>
                  <span email="alice@gmail.com" name="Alice">Alice</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    syncAvatars(DEFAULT_OPTIONS);

    const avatar = document.querySelector<HTMLElement>('.ic-avatar');
    expect(avatar).not.toBeNull();
    expect(avatar?.textContent).toBe('A');
    expect(avatar?.getAttribute('title')).toBe('Alice');

    clearAvatars();
    expect(document.querySelector('.ic-avatar')).toBeNull();
  });

  it('mounts the floating Compose + Reminder FAB stack once', () => {
    syncFab(() => DEFAULT_OPTIONS);
    syncFab(() => DEFAULT_OPTIONS);

    expect(document.querySelectorAll('.ic-fab-stack')).toHaveLength(1);
    expect(document.querySelector('.ic-fab-compose')).not.toBeNull();
    expect(document.querySelector('.ic-fab-reminder')).not.toBeNull();
  });

  it('computes normalized SHA-256 hex digest for Gravatar lookups', async () => {
    const hash = await sha256Hex('  Test@Example.com ');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
