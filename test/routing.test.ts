import { describe, expect, it } from 'vitest';
import {
  DONE_HASH,
  FINANCE_HASH,
  getPinnedHash,
  isDoneHash,
  isInboxListHash,
  isPinnedHash,
  parseGmailRoute,
  parseLabelFromHash,
} from '../src/content/routing';

describe('routing', () => {
  it('parses inbox and strips compose query strings', () => {
    expect(parseGmailRoute('#inbox?compose=new')).toMatchObject({
      viewId: 'inbox',
      title: 'Inbox',
      isInboxList: true,
      isSweepable: true,
    });
    expect(isInboxListHash('#inbox/p2?compose=123')).toBe(true);
  });

  it('recognizes pinned hashes across all reminder modes', () => {
    const h1 = getPinnedHash('containing-word');
    const h2 = getPinnedHash('all');
    const h3 = getPinnedHash('none');
    expect(isPinnedHash(h1)).toBe(true);
    expect(isPinnedHash(h2)).toBe(true);
    expect(isPinnedHash(h3)).toBe(true);
    expect(parseGmailRoute(h1)).toMatchObject({
      viewId: 'pinned',
      title: 'Pinned',
      isPinned: true,
      headerHref: '#inbox',
    });
  });

  it('recognizes Done, Travel, Finance, and category routes', () => {
    expect(isDoneHash(DONE_HASH)).toBe(true);
    expect(parseGmailRoute(DONE_HASH).viewId).toBe('done');
    expect(parseGmailRoute(FINANCE_HASH).viewId).toBe('finance');
    expect(parseGmailRoute('#category/travel').viewId).toBe('travel');
    expect(parseGmailRoute('#category/promotions').viewId).toBe('promotions');
    expect(parseGmailRoute('#snoozed').viewId).toBe('snoozed');
  });

  it('extracts nested label names and strips trailing page/message IDs', () => {
    const known = new Set(['Work/Projects', 'Receipts']);
    expect(parseLabelFromHash('#label/Work/Projects/FMfcgzGtwzAbCdEfGhIj', known)).toBe(
      'Work/Projects',
    );
    expect(parseLabelFromHash('#label/Receipts/p2', known)).toBe('Receipts');
    expect(parseGmailRoute('#label/Work/Projects/p3', known)).toMatchObject({
      viewId: 'label',
      title: 'Projects',
      labelName: 'Work/Projects',
    });
  });
});
