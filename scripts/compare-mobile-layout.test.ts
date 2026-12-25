import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
// Explore loads these two, in this order.
const css=['compare-explorer','explore-page'].map(name=>readFileSync(`src/styles/${name}.css`,'utf8')).join('\n');
const component=readFileSync('src/components/compare/CompareExplorer.tsx','utf8');
test('mobile explorer uses a native modal filter drawer and returns focus',()=>{
  expect(component).toContain('<dialog');
  expect(component).toContain('.showModal()');
  expect(component).toContain('onCancel');
  expect(component).toContain('filterButton.current?.focus()');
  expect(component).toContain("querySelector<HTMLInputElement>('input[type=\"search\"]')?.focus()");
  expect(component).toContain('onClose={()=>{setFiltersOpen(false);filterButton.current?.focus();}}');
  const selector=readFileSync('src/components/compare/ModelSelector.tsx','utf8');
  expect(selector).toContain('role="checkbox"');
  expect(selector).toContain('Search models');
  expect(selector).toContain('family-pagination');
  // The levels have one place, the menu beside the chart.
  expect(selector).not.toContain('Reasoning levels');
  expect(readFileSync('src/components/LevelsMenu.tsx','utf8')).toContain('aria-label="Reasoning levels"');
  expect(component).toContain('className="desktop-family-rail"');
  expect(component).toContain('aria-labelledby={pickerTitle}');
  expect(css).toContain('@media (max-width: 900px)');
  expect(css).toContain('.explorer-workspace{grid-template-columns: 1fr}');
  expect(css).toContain('.add-models-button');
  expect(css).toContain('height:calc(100dvh - 16px)');
  expect(css).toContain('270px');
  expect(css).toContain('@media (max-width: 900px) and (max-height: 480px)');
  expect(css.replace(/\s+/g,'')).toContain('overflow-y:auto;overscroll-behavior:contain');
  expect(css.replace(/\s+/g,'')).toContain('.model-filter-dialog>.model-selector{height:auto;min-height:0;overflow:visible;}');
  expect(css).toContain('.model-filter-dialog .family-rail-footer { position:static;');
  expect(css).toContain('max-height:none; overflow:visible;');
});
test('chart tabs and tables stay scrollable while reduced motion is respected',()=>{
  expect(css).toContain('overflow-x: auto');
  expect(css).toContain('prefers-reduced-motion');
  expect(css).toContain('font-family: var(--font-mono)');
});
