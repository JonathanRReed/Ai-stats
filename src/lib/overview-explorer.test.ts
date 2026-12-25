import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import OverviewExplorer from '../components/compare/OverviewExplorer';
import {buildOverviewInitial} from './overview-series';

test('overview chart renders family endpoint labels without requiring an active point', () => {
  const models = [
    { id:'a', name:'Model Alpha', family:'Alpha', provider:'Lab A', source:'aa' as const, sourceModelId:'a', current:true, intelligence:50, aaTaskCost:1, priceBlended:2, indexVersion:'4.3', performancePrompt:'long' },
    { id:'b', name:'Model Beta', family:'Beta', provider:'Lab B', source:'aa' as const, sourceModelId:'b', current:true, intelligence:80, aaTaskCost:3, priceBlended:4, indexVersion:'4.3', performancePrompt:'long' },
  ];
  const initial = buildOverviewInitial(models,'task-cost');
  initial.openings['task-cost'].selectedIds = ['a','b'];
  const html = renderToStaticMarkup(createElement(OverviewExplorer, {
    initial,
    catalogUrl:'/test.json',
  }));
  expect(html).toContain('aria-label="Alpha endpoint" role="button" tabindex="0"');
  expect(html).toContain('aria-label="Beta endpoint"');
});
