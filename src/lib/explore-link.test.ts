import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { comparisonParams } from './compare-navigation';
import { parseCompareState, type CompareState } from './compare-state';
import { writeViewOptions } from './compare-view-options';
import { EXPLORE_FORWARD, EXPLORE_HOLD, EXPLORE_PARAMS } from './explore-link';
import { SEARCH_PARAM } from './search-field';

const forward = (search: string, hash = '') => {
  let replaced: string | null = null;
  const location = { search, hash, replace: (url: string) => { replaced = url; } };
  const document = { documentElement: { style: {} as { visibility?: string } } };
  new Function('location', 'document', EXPLORE_FORWARD)(location, document);
  return { replaced: replaced as string | null, hidden: document.documentElement.style.visibility === 'hidden' };
};

describe('old /compare explorer links', () => {
  test('every parameter the explorer writes is forwarded', () => {
    const state: CompareState = {
      ...parseCompareState(new URLSearchParams(), []),
      modelIds: ['a'], missingModelIds: ['b'], scoreMetricKey: '["a","b"]',
      conditionKey: 'unknown', frontier: false, includeHistory: true,
    };
    const params = writeViewOptions(comparisonParams(state, true), {
      view: 'table', budget: 2, valueLines: true, sizeBySpeed: true, asOf: '2026-01-01',
      workload: { inputTokensPerDay: 1, outputTokensPerDay: 1 }, weights: { intelligence: 1, coding: 1, speed: 1 },
      task: { metric: 'seconds', sources: ['deepswe'], merged: true, allModels: true, order: '-deepswe' },
    });
    expect([...params.keys()].filter((key) => !EXPLORE_PARAMS.includes(key))).toEqual([]);
  });

  test('forwards a shared link with its query and hash, hiding the page first', () => {
    expect(forward('?models=a,b&chart=price', '#x')).toEqual({ replaced: '/explore?models=a,b&chart=price#x', hidden: true });
    expect(forward('?embed=1').replaced).toBe('/explore?embed=1');
  });

  test('leaves the Compare page and its search alone', () => {
    expect(EXPLORE_PARAMS).not.toContain(SEARCH_PARAM);
    expect(forward('')).toEqual({ replaced: null, hidden: false });
    expect(forward('?q=gpt&utm_source=x')).toEqual({ replaced: null, hidden: false });
  });

  test('a link with its own view holds the chart area, and lets go if the view never arrives', () => {
    let drawn = false, late: string | undefined;
    const hold = (search: string, max?: string, off?: string) => {
      const document = { documentElement: { dataset: { max, off } as { max?: string; off?: string; viewPending?: string; viewLate?: string; sharedView?: string } } };
      let release = () => {}, wait = 0;
      new Function('location', 'document', 'setTimeout', EXPLORE_HOLD)({ search }, document, (run: () => void, after: number) => { release = run; wait = after; });
      const held = document.documentElement.dataset.viewPending === '1';
      if (drawn) delete document.documentElement.dataset.viewPending;
      release();
      late = document.documentElement.dataset.viewLate;
      return [held, wait, document.documentElement.dataset.viewPending, document.documentElement.dataset.sharedView];
    };
    expect(hold('?view=bars')).toEqual([true, 8000, undefined, '1']);
    // The default chart then stands in for the link's own, and the page says so.
    expect(late).toBe('1');
    drawn = true;
    expect(hold('?view=bars')).toEqual([true, 8000, undefined, '1']);
    expect(late).toBeUndefined();
    drawn = false;
    expect(hold('?view=bars', '1')).toEqual([true, 8000, undefined, '1']);
    expect(hold('?utm_source=x')).toEqual([false, 0, undefined, undefined]);
    // The page has a drawing with Max, so a visitor who keeps it on waits for nothing.
    expect(hold('', '1')).toEqual([false, 0, undefined, undefined]);
    // Any other levels draw their chart after the page, so it gets the room every view fits in and nothing below moves.
    expect(hold('', undefined, 'low')).toEqual([false, 0, undefined, '1']);
  });

  test('the old Matchups address redirects to Compare', () => {
    expect(readFileSync('public/_redirects', 'utf8')).toContain('/matchups /compare 301');
  });
});
