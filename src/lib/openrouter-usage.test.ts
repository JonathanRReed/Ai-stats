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
test('a readable name needs one exact catalog match; every other id keeps its raw form',()=>{
 const catalog=[{openrouter_id:'deepseek/deepseek-v4.1-flash-1017',canonical_slug:'deepseek/deepseek-v4.1-flash-20261017',name:'DeepSeek: DeepSeek V4.1 Flash 1017'},
  {openrouter_id:'deepseek/deepseek-v4.1-flash-1017:free',canonical_slug:'deepseek/deepseek-v4.1-flash-20261017',name:'DeepSeek: DeepSeek V4.1 Flash 1017 (free)'},
  {openrouter_id:'lab/one',canonical_slug:'lab/twice',name:'Lab: One'},{openrouter_id:'lab/two',canonical_slug:'lab/twice',name:'Lab: Two'},
  {openrouter_id:'lab/known',canonical_slug:'lab/known-20261001',name:'Lab: Known Preview'}];
 const names=view.usageNames(['deepseek/deepseek-v4.1-flash-20261017','deepseek/deepseek-v4.1-flash-20261017:free','deepseek/deepseek-v4.1-flash','lab/twice','lab/known-20261001'],catalog,{'Known 1':'lab/known'});
 expect(names).toEqual({
  'deepseek/deepseek-v4.1-flash-20261017':{name:'DeepSeek V4.1 Flash 1017',lab:'DeepSeek'},
  'deepseek/deepseek-v4.1-flash-20261017:free':{name:'DeepSeek V4.1 Flash 1017 (free)',lab:'DeepSeek'},
  'lab/known-20261001':{name:'Known 1',lab:'Lab'},
 });
});
/** Fifty ranked models on both days, the smallest at 10 tokens of 10,000. `late` only makes the last day. */
const fullDay=(date:string,late:number)=>[
 ...Array.from({length:late?49:50},(_,index)=>({date,modelPermaslug:`lab/m${index}`,totalTokens:String(10+index)})),
 ...(late?[{date,modelPermaslug:'lab/late',totalTokens:String(late)}]:[]),
];
const pad=(rows:Array<{date:string;modelPermaslug:string;totalTokens:string}>)=>[...rows,{date:rows[0].date,modelPermaslug:'other',totalTokens:String(10_000-rows.reduce((sum,row)=>sum+Number(row.totalTokens),0))}];
test('a model that enters a full top 50 rose by at least the gap to that day\'s smallest share, never from zero',()=>{
 const rows=[...pad(fullDay('2026-10-01',0)),...pad(fullDay('2026-10-02',3300))];
 const summary=view.buildUsageSummary({...week,endDate:'2026-10-02',missingDays:[],rows},7,Infinity);
 const late=summary.rows.find(row=>row.key==='lab/late')!;
 expect(late.changePp).toBeNull();
 expect(late.changeAtLeastPp).toBeCloseTo(33-.1,4);
 const {rising}=view.usageMovers(summary.rows);
 expect(rising[0]).toMatchObject({key:'lab/late',atLeast:true});
});
test('a short day gives no bound, so the change stays unknown and the model is no mover',()=>{
 const summary=view.buildUsageSummary(week,30,Infinity);
 expect(summary.rows.find(row=>row.key==='lab/c')).toMatchObject({changePp:null,changeAtLeastPp:null,daily:[null,10,null,50]});
 expect(view.usageMovers(summary.rows)).toEqual({rising:[],falling:[{key:'lab/a',pp:-20,atLeast:false}]});
});
test('large token counts read in words',()=>{
 expect(view.tokenWords(1_132_700_000_000_000n)).toBe('1.13 quadrillion');
 expect(view.tokenWords(38_120_000_000_000n)).toBe('38.1 trillion');
 expect(view.tokenWords(539_700_000_000n)).toBe('540 billion');
 expect(view.tokenWords(950n)).toBe('950');
});
