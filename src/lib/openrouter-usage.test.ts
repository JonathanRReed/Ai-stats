import {expect,test} from 'bun:test';
import * as view from './openrouter-usage';
const snapshot={schemaVersion:1,period:'day',estimated:false,filters:{},asOf:'2026-10-02T02:00:00Z',
 startDate:'2026-09-29',endDate:'2026-10-01',missingDays:['2026-09-30'],
 sourceUrl:'https://openrouter.ai/rankings',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
 rows:[{date:'2026-09-29',modelPermaslug:'lab/a',totalTokens:'60'},
 {date:'2026-09-29',modelPermaslug:'lab/b',totalTokens:'20'},
 {date:'2026-09-29',modelPermaslug:'other',totalTokens:'20'},
 {date:'2026-10-01',modelPermaslug:'lab/b',totalTokens:'0'}]};
test('usage share uses all source traffic including Other, never selected-only totals',()=>{
 const result=view.buildUsageSeries?.(snapshot,7,['lab/a'],'share');
 expect(result?.days[0]).toMatchObject({date:'2026-09-29',totalTokens:'100',available:true});
 expect(result?.days[0].parts.find(part=>part.key==='lab/a')).toMatchObject({tokens:'60',value:60});
 expect(result?.days[0].parts.find(part=>part.key==='other')).toMatchObject({tokens:'20',value:20});
 expect(result?.days[0].parts.find(part=>part.key==='unselected')).toMatchObject({tokens:'20',value:20});
 expect(result?.denominator).toBe('All reported OpenRouter traffic');
});
test('missing day and missing model stay unknown; zero traffic has no percentage',()=>{
 const result=view.buildUsageSeries?.(snapshot,7,['lab/a'],'share');
 expect(result?.days[1]).toMatchObject({date:'2026-09-30',available:false,totalTokens:null});
 expect(result?.days[2].parts.find(part=>part.key==='lab/a')).toMatchObject({tokens:null,value:null});
 expect(result?.days[2].parts.every(part=>part.value===null)).toBe(true);
});
test('exact totals survive large integers while chart coordinates remain finite',()=>{
 const huge={...snapshot,rows:[{date:'2026-09-29',modelPermaslug:'lab/a',totalTokens:'9007199254740993'},
 {date:'2026-09-29',modelPermaslug:'other',totalTokens:'7'}]};
 const result=view.buildUsageSeries?.(huge,30,['lab/a'],'volume');
 expect(result?.days[0].totalTokens).toBe('9007199254741000');
 expect(Number.isFinite(result?.days[0].parts[0].value)).toBe(true);
});
test('window choices disclose available history and carry source attribution',()=>{
 const result=view.buildUsageSeries?.(snapshot,90,[],'share');
 expect(result?.requestedDays).toBe(90);expect(result?.availableDays).toBe(2);
 expect(result?.asOf).toBe(snapshot.asOf);
 expect(result?.sourceUrl).toBe('https://openrouter.ai/rankings');
 expect(()=>view.buildUsageSeries?.(snapshot,14,[],'share')).toThrow();
});

test('day inspection supports native button activation and bounded keyboard navigation',()=>{
 for(const key of ['Enter',' '])expect(view.usageKeyboardIndex?.(key,2,7)).toBe(2);
 expect(view.usageKeyboardIndex?.('ArrowRight',6,7)).toBe(6);
 expect(view.usageKeyboardIndex?.('ArrowLeft',0,7)).toBe(0);
 expect(view.usageKeyboardIndex?.('Home',4,7)).toBe(0);
 expect(view.usageKeyboardIndex?.('End',2,7)).toBe(6);
 expect(view.usageKeyboardIndex?.('Tab',2,7)).toBeNull();
});

const week={...snapshot,startDate:'2026-10-01',endDate:'2026-10-04',missingDays:['2026-10-03'],rows:[
 {date:'2026-10-01',modelPermaslug:'lab/a',totalTokens:'50'},{date:'2026-10-01',modelPermaslug:'lab/b',totalTokens:'30'},{date:'2026-10-01',modelPermaslug:'other',totalTokens:'20'},
 {date:'2026-10-02',modelPermaslug:'lab/a',totalTokens:'40'},{date:'2026-10-02',modelPermaslug:'lab/b',totalTokens:'40'},{date:'2026-10-02',modelPermaslug:'lab/c',totalTokens:'10'},{date:'2026-10-02',modelPermaslug:'other',totalTokens:'10'},
 {date:'2026-10-04',modelPermaslug:'lab/a',totalTokens:'30'},{date:'2026-10-04',modelPermaslug:'lab/c',totalTokens:'50'},{date:'2026-10-04',modelPermaslug:'other',totalTokens:'20'}]};
test('summary averages only the days a model was ranked and never counts an unranked day as zero',()=>{
 const summary=view.buildUsageSummary(week,30);
 expect(summary).toMatchObject({days:4,daysWithData:3,windowStart:'2026-10-01',windowEnd:'2026-10-04',firstDataDay:'2026-10-01',lastDataDay:'2026-10-04',tokens:300n,modelsSeen:3});
 const row=(key:string)=>summary.rows.find(item=>item.key===key)!;
 expect(row('lab/a')).toMatchObject({daysRanked:3,firstShare:50,lastShare:30,changePp:-20});
 expect(row('lab/a').averageShare).toBeCloseTo((50+40+30)/3,4);
 expect(row('lab/b')).toMatchObject({daysRanked:2,changePp:null,notRankedOn:['2026-10-04']});
 expect(row('lab/b').averageShare).toBeCloseTo(35,4);
 expect(row('lab/c')).toMatchObject({daysRanked:2,changePp:null,notRankedOn:['2026-10-01']});
 expect(row('lab/c').averageShare).toBeCloseTo(30,4);
});
test('summary orders by share summed over the window, counts Other as outside the top 50, and keeps ten rows at most',()=>{
 const summary=view.buildUsageSummary(week,30,2);
 expect(summary.rows.map(item=>item.key)).toEqual(['lab/a','lab/b']);
 expect(summary.outsideShare).toBeCloseTo(50/300*100,4);
 const oneDay={...week,rows:[...week.rows.filter(row=>row.date!=='2026-10-04'||row.modelPermaslug!=='lab/c'),
  {date:'2026-10-04',modelPermaslug:'lab/d',totalTokens:'50'}]};
 // lab/d averages 50% on its one ranked day, above lab/a's 40% over three days.
 expect(view.buildUsageSummary(oneDay,30).rows.map(item=>item.key)).toEqual(['lab/a','lab/b','lab/d','lab/c']);
});
test('summary follows the window and states the days the snapshot really holds',()=>{
 const short=view.buildUsageSummary(week,7);
 expect(short).toMatchObject({requestedDays:7,days:4,snapshotStart:'2026-10-01'});
 const wide=view.buildUsageSummary({...week,startDate:'2026-09-01'},7);
 expect(wide).toMatchObject({days:7,windowStart:'2026-09-28',daysWithData:3});
 expect(()=>view.buildUsageSummary(week,14)).toThrow();
});
test('an empty window has no rows and no shares',()=>{
 const none=view.buildUsageSummary({...week,rows:[]},30);
 expect(none).toMatchObject({daysWithData:0,tokens:0n,outsideShare:null,modelsSeen:0,rows:[]});
});
test('a single day of data has no first-to-last change',()=>{
 const one=view.buildUsageSummary({...week,rows:week.rows.filter(row=>row.date==='2026-10-02')},30);
 expect(one.rows.every(item=>item.changePp===null&&item.notRankedOn.length===0)).toBe(true);
});
test('packed snapshot round-trips rows in order, including huge totals',()=>{
 const huge={...snapshot,rows:[...snapshot.rows,{date:'2026-10-01',modelPermaslug:'lab/a',totalTokens:'9007199254740993'}]};
 expect(view.unpackUsageSnapshot(view.packUsageSnapshot(huge))).toEqual(huge);
 const empty={...snapshot,rows:[]};
 expect(view.unpackUsageSnapshot(view.packUsageSnapshot(empty))).toEqual(empty);
});

test('deferred history preserves the default view and restores the 90-day view',()=>{
 const full={...snapshot,startDate:'2026-08-01',rows:[
  {date:'2026-08-01',modelPermaslug:'lab/old',totalTokens:'9007199254740993'},
  ...snapshot.rows,
 ]};
 const {recent,history}=view.splitUsageHistory(full);
 const models=view.usageModels(full);
 const selected=models.slice(0,4);
 expect(recent.rows).toEqual(snapshot.rows);
 expect(history).toHaveLength(1);
 expect(view.buildUsageSummary(recent,30)).toEqual(view.buildUsageSummary(full,30));
 expect(view.buildUsageSeries(recent,30,selected,'share',models)).toEqual(view.buildUsageSeries(full,30,selected,'share'));
 const restored={...recent,rows:[...history,...recent.rows]};
 expect(view.buildUsageSeries(restored,90,selected,'volume')).toEqual(view.buildUsageSeries(full,90,selected,'volume'));
});
test('an OpenRouter id reads as lab, name and build, and an id with no build date keeps its whole name',()=>{
 expect(view.usageModelName('deepseek/deepseek-v4.1-flash-20261017','2026')).toEqual({lab:'deepseek',name:'deepseek-v4.1-flash',build:'Oct 17'});
 expect(view.usageModelName('meta/muse-ember-1.1-20251208:free','2026')).toEqual({lab:'meta',name:'muse-ember-1.1:free',build:'Dec 8, 2025'});
 expect(view.usageModelName('openai/gpt-6-luna','2026')).toEqual({lab:'openai',name:'gpt-6-luna',build:null});
 // Eight digits that are no calendar day stay in the name.
 expect(view.usageModelName('lab/a-20261399','2026')).toEqual({lab:'lab',name:'a-20261399',build:null});
 expect(view.usageModelName('plain','2026')).toEqual({lab:'',name:'plain',build:null});
});
