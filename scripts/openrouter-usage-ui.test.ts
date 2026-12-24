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
 expect(html).toContain('200 tokens, 3 of 30 days, from Oct 1 (UTC), 1 day has no data');
 for(const text of ['Falling, in points since Oct 1','−20.0','Average when ranked','Points since Oct 1','Not ranked'])expect(html).toContain(text);
 expect(html).toContain('A model&#x27;s share is unknown on days outside the top 50.');
 expect(html).not.toContain('Rising');
 expect(html).not.toMatch(/\bpp\b/);
 expect(html.indexOf('</aside>')).toBeLessThan(html.indexOf('Average when ranked'));
});
test('an empty window shows no movers, no ranked table and no zeros',()=>{
 const html=renderToStaticMarkup(createElement(OpenRouterUsage,{packed:packUsageSnapshot({...held,rows:[]})}));
 for(const text of ['Average when ranked','Rising','Falling','0 tokens'])expect(html).not.toContain(text);
});
test('the chart starts with the eight most used models, so most traffic has a name',()=>{
 const rows=Array.from({length:12},(_,index)=>({date:'2026-10-01',modelPermaslug:`lab/m${index}`,totalTokens:String(100-index)}));
 const html=renderToStaticMarkup(createElement(OpenRouterUsage,{packed:packUsageSnapshot({...held,endDate:'2026-10-01',rows}),names:{'lab/m0':{name:'Model Zero',lab:'Lab'}}}));
 const inspector=html.slice(html.indexOf('<aside'),html.indexOf('</aside>'));
 expect(html).toContain('Choose models (8 of 8)');
 for(let index=0;index<8;index++)expect(inspector).toContain(`title="lab/m${index}"`);
 expect(inspector).not.toContain('title="lab/m8"');
 // The readable name shows and the raw id stays findable in the picker and the exact table.
 expect(inspector).toContain('Model Zero');
 expect(html).toContain('<small>lab/m0</small>');
 // An id with no certain match is printed as it is.
 expect(inspector).toContain('>lab/m1<');
});
