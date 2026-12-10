import {expect,test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import OpenRouterUsage from '../src/components/OpenRouterUsage';
import {packUsageSnapshot} from '../src/lib/openrouter-usage';
const snapshot={schemaVersion:1,period:'day',estimated:false,filters:{},asOf:'2026-10-02T02:00:00Z',
 startDate:'2026-09-30',endDate:'2026-10-01',missingDays:['2026-09-30'],sourceUrl:'https://openrouter.ai/rankings',
 licenseUrl:'https://creativecommons.org/licenses/by/4.0/',rows:[{date:'2026-10-01',modelPermaslug:'lab/a',totalTokens:'9007199254740993'},
 {date:'2026-10-01',modelPermaslug:'other',totalTokens:'7'}]};
test('usage surface has real controls, exact static data, gaps and source attribution',()=>{
 const html=renderToStaticMarkup(createElement(OpenRouterUsage,{packed:packUsageSnapshot(snapshot)}));
 for(const text of ['OpenRouter traffic','7 days','30 days','90 days','Token volume','Share','Exact daily data','OpenRouter','CC BY 4.0','9007199254740993','No data','Providers count tokens differently'])expect(html).toContain(text);
 expect(html).toContain('https://openrouter.ai/rankings');
 expect(html).toContain('2026-10-02T02:00:00Z');
 expect(html).toContain('tabindex="0"');
});
test('missing usage source is honest and has no fabricated chart',()=>{
 const html=renderToStaticMarkup(createElement(OpenRouterUsage,{packed:null}));
 expect(html).toContain('Usage history is not available yet');expect(html).not.toContain('<svg');
});
const held={...snapshot,startDate:'2026-10-01',endDate:'2026-10-03',missingDays:[],rows:[
 {date:'2026-10-01',modelPermaslug:'lab/a',totalTokens:'60'},{date:'2026-10-01',modelPermaslug:'lab/b',totalTokens:'30'},{date:'2026-10-01',modelPermaslug:'other',totalTokens:'10'},
 {date:'2026-10-03',modelPermaslug:'lab/a',totalTokens:'40'},{date:'2026-10-03',modelPermaslug:'other',totalTokens:'60'}]};
test('usage window line tells the days the snapshot holds, and the ranked table states its rules',()=>{
 const html=renderToStaticMarkup(createElement(OpenRouterUsage,{packed:packUsageSnapshot(held)}));
 expect(html).toContain('Showing 3 of 30 days. The snapshot starts Oct 1. Times are UTC. 1 day has no data.');
 for(const text of ['Tokens in window','Days with data','2 of 3','Models seen','Outside daily top 50','Average share and change','Change, first to last day','Not ranked on Oct 3','-20.0 pp','Ranked usage, scrolls sideways'])expect(html).toContain(text);
 expect(html).toContain('A day outside the top 50 is unknown, not zero.');
 expect(html).not.toContain('90 days available');
 expect(html.indexOf('</aside>')).toBeLessThan(html.indexOf('Average share and change'));
});
test('an empty window shows no strip, no ranked table and no zeros',()=>{
 const html=renderToStaticMarkup(createElement(OpenRouterUsage,{packed:packUsageSnapshot({...held,rows:[]})}));
 expect(html).not.toContain('Average share and change');expect(html).not.toContain('Tokens in window');
});
