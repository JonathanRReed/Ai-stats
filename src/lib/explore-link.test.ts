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
      modelIds: ['a'], missingModelIds: ['b'], reasoningEfforts: ['high'], scoreMetricKey: '["a","b"]',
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
    const hold = (search: string, max?: string) => {
      const document = { documentElement: { dataset: { max } as { max?: string; viewPending?: string; sharedView?: string } } };
      let release = () => {};
      new Function('location', 'document', 'setTimeout', EXPLORE_HOLD)({ search }, document, (run: () => void) => { release = run; });
      const held = document.documentElement.dataset.viewPending === '1';
      release();
      return [held, document.documentElement.dataset.viewPending, document.documentElement.dataset.sharedView];
    };
    expect(hold('?view=bars')).toEqual([true, undefined, '1']);
    expect(hold('?utm_source=x')).toEqual([false, undefined, undefined]);
    // The server draws the chart without Max, so a visitor who keeps it on waits for their own.
    expect(hold('', '1')).toEqual([true, undefined, '1']);
  });

  test('the old Matchups address redirects to Compare', () => {
    expect(readFileSync('public/_redirects', 'utf8')).toContain('/matchups /compare 301');
  });
});
