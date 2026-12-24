export type UsageRow={date:string;modelPermaslug:string;totalTokens:string};
export type UsageSnapshot={schemaVersion:number;asOf:string;startDate:string;endDate:string;period:string;
 filters:Record<string,unknown>;estimated:boolean;rows:UsageRow[];missingDays:string[];sourceUrl:string;licenseUrl:string};
export type UsagePart={key:string;tokens:string|null;value:number|null};
export type UsageDay={date:string;available:boolean;totalTokens:string|null;parts:UsagePart[]};
const DAY=86400000;
const share=(tokens:bigint,total:bigint)=>total===0n?null:Number(tokens*100000000n/total)/1000000;
export function usageModels(snapshot:UsageSnapshot){
 const totals=new Map<string,bigint>();
 for(const row of snapshot.rows)if(row.modelPermaslug!=='other')totals.set(row.modelPermaslug,(totals.get(row.modelPermaslug)??0n)+BigInt(row.totalTokens));
 return [...totals].sort((a,b)=>a[1]===b[1]?a[0].localeCompare(b[0]):a[1]>b[1]?-1:1).map(([key])=>key);
}
/** The window ends on the snapshot's last day and never starts before the snapshot does. */
function usageWindow(snapshot:UsageSnapshot,windowDays:number){
 const end=Date.parse(snapshot.endDate+'T00:00:00Z');
 const start=Math.max(Date.parse(snapshot.startDate+'T00:00:00Z'),end-(windowDays-1)*DAY);
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>end)throw new Error('Invalid usage window');
 return {start,end};
}
const isoDay=(ms:number)=>new Date(ms).toISOString().slice(0,10);
export function buildUsageSeries(snapshot:UsageSnapshot,windowDays:number,selectedModels:string[],mode:string,availableModels=usageModels(snapshot)){
 if(![7,30,90].includes(windowDays)||!['share','volume'].includes(mode))throw new Error('Unsupported usage view');
 const {start,end}=usageWindow(snapshot,windowDays);
 const known=new Set(availableModels);
 const selected=[...new Set(selectedModels)].filter(key=>known.has(key)).slice(0,8);
 const byDay=new Map<string,Map<string,bigint>>();
 for(const row of snapshot.rows){
  const day=byDay.get(row.date)??new Map<string,bigint>();
  if(day.has(row.modelPermaslug))throw new Error('Duplicate usage bucket');
  day.set(row.modelPermaslug,BigInt(row.totalTokens));byDay.set(row.date,day);
 }
 const days:UsageDay[]=[];
 for(let value=start;value<=end;value+=DAY){
  const date=isoDay(value),rows=byDay.get(date);
  if(!rows){days.push({date,available:false,totalTokens:null,parts:[]});continue;}
  const total=[...rows.values()].reduce((sum,tokens)=>sum+tokens,0n);
  const part=(key:string,tokens:bigint|null):UsagePart=>({key,tokens:tokens===null?null:tokens.toString(),
   value:tokens===null?null:mode==='share'?share(tokens,total):Number(tokens)});
  const parts=selected.map(key=>part(key,rows.get(key)??null));
  const unselected=[...rows].reduce((sum,[key,tokens])=>key!=='other'&&!selected.includes(key)?sum+tokens:sum,0n);
  parts.push(part('unselected',unselected),part('other',rows.get('other')??0n));
  days.push({date,available:true,totalTokens:total.toString(),parts});
 }
 return {days,selectedModels:selected,requestedDays:windowDays,availableDays:days.filter(day=>day.available).length,
  mode,denominator:'All reported OpenRouter traffic',asOf:snapshot.asOf,sourceUrl:snapshot.sourceUrl,licenseUrl:snapshot.licenseUrl,
  startDate:days[0]?.date??snapshot.startDate,endDate:snapshot.endDate};
}

export function usageKeyboardIndex(key:string,index:number,count:number):number|null{
 if(count<=0)return null;
 if(key==='Enter'||key===' ')return index;
 if(key==='Home')return 0;
 if(key==='End')return count-1;
 if(key==='ArrowLeft')return Math.max(0,index-1);
 if(key==='ArrowRight')return Math.min(count-1,index+1);
 return null;
}

export type UsageRankedRow={key:string;averageShare:number;daysRanked:number;firstShare:number|null;lastShare:number|null;
 /** Last day minus first day, in percentage points. Null when the model was outside the top 50 on either end day. */
 changePp:number|null;
 /** The end days (UTC dates) on which the model was outside the top 50. */
 notRankedOn:string[]};
export type UsageSummary={requestedDays:number;/** Calendar days in the window, which can be fewer than requested. */days:number;daysWithData:number;
 windowStart:string;windowEnd:string;firstDataDay:string|null;lastDataDay:string|null;snapshotStart:string;
 tokens:bigint;/** Share of the window's tokens in the Other bucket, or null with no traffic. */outsideShare:number|null;modelsSeen:number;rows:UsageRankedRow[]};
/**
 * Ranked averages for the window. Every ranked model is included whatever the model picker holds.
 * A model outside a day's top 50 has unknown traffic that day, so that day is left out, never counted as zero.
 */
export function buildUsageSummary(snapshot:UsageSnapshot,windowDays:number,limit=10):UsageSummary{
 if(![7,30,90].includes(windowDays))throw new Error('Unsupported usage view');
 const {start,end}=usageWindow(snapshot,windowDays);
 const byDay=new Map<string,Map<string,bigint>>();
 for(const row of snapshot.rows){
  const day=byDay.get(row.date)??new Map<string,bigint>();
  if(day.has(row.modelPermaslug))throw new Error('Duplicate usage bucket');
  day.set(row.modelPermaslug,BigInt(row.totalTokens));byDay.set(row.date,day);
 }
 const dataDays:string[]=[];
 let days=0,tokens=0n,other=0n;
 const perModel=new Map<string,Map<string,number|null>>();
 for(let value=start;value<=end;value+=DAY){
  days++;
  const date=isoDay(value),rows=byDay.get(date);
  if(!rows)continue;
  dataDays.push(date);
  const total=[...rows.values()].reduce((sum,amount)=>sum+amount,0n);
  tokens+=total;other+=rows.get('other')??0n;
  for(const [key,amount] of rows){
   if(key==='other')continue;
   const shares=perModel.get(key)??new Map<string,number|null>();
   shares.set(date,share(amount,total));perModel.set(key,shares);
  }
 }
 const firstDataDay=dataDays[0]??null,lastDataDay=dataDays.at(-1)??null;
 const rows:UsageRankedRow[]=[...perModel].map(([key,shares])=>{
  const values=[...shares.values()].filter((value):value is number=>value!==null);
  const firstShare=firstDataDay===null?null:shares.get(firstDataDay)??null;
  const lastShare=lastDataDay===null?null:shares.get(lastDataDay)??null;
  const ends=firstDataDay!==null&&lastDataDay!==null&&firstDataDay!==lastDataDay;
  const notRankedOn=ends?[firstShare===null?firstDataDay:null,lastShare===null?lastDataDay:null].filter((day):day is string=>day!==null):[];
  return {key,averageShare:values.reduce((sum,value)=>sum+value,0)/Math.max(1,values.length),daysRanked:values.length,firstShare,lastShare,
   changePp:ends&&firstShare!==null&&lastShare!==null?lastShare-firstShare:null,notRankedOn};
 // Share summed over the window sets the order, so one strong day cannot outrank a model ranked every day.
 }).sort((a,b)=>b.averageShare*b.daysRanked-a.averageShare*a.daysRanked||a.key.localeCompare(b.key)).slice(0,limit);
 return {requestedDays:windowDays,days,daysWithData:dataDays.length,windowStart:isoDay(start),windowEnd:isoDay(end),firstDataDay,lastDataDay,
  snapshotStart:snapshot.startDate,tokens,outsideShare:tokens===0n?null:share(other,tokens),modelsSeen:perModel.size,rows};
}

/** Keep thirty days for the default render and retain the full snapshot dates. */
export function splitUsageHistory(snapshot:UsageSnapshot){
 const cutoff=isoDay(usageWindow(snapshot,30).start);
 return {
  recent:{...snapshot,rows:snapshot.rows.filter(row=>row.date>=cutoff)},
  history:snapshot.rows.filter(row=>row.date<cutoff),
 };
}

/**
 * Island props are serialized with a type tag around every value, which made the home page carry
 * about 590 KB of usage rows. Packing the rows into one string (dates and slugs as lookup tables,
 * then "date.slug.tokens" per row in the original order) cuts that to under a fifth.
 */
export function packUsageSnapshot(snapshot:UsageSnapshot):string{
 const dates:string[]=[],slugs:string[]=[],dateIndex=new Map<string,number>(),slugIndex=new Map<string,number>();
 const at=(map:Map<string,number>,list:string[],value:string)=>{let index=map.get(value);if(index===undefined){index=list.length;list.push(value);map.set(value,index);}return index;};
 const cells=snapshot.rows.map(row=>`${at(dateIndex,dates,row.date).toString(36)}.${at(slugIndex,slugs,row.modelPermaslug).toString(36)}.${row.totalTokens}`).join(' ');
 return JSON.stringify({...snapshot,rows:undefined,dates,slugs,cells});
}
export function unpackUsageSnapshot(packed:string):UsageSnapshot{
 const {dates,slugs,cells,...meta}=JSON.parse(packed) as Omit<UsageSnapshot,'rows'>&{dates:string[];slugs:string[];cells:string};
 const rows=cells?cells.split(' ').map(cell=>{const [d,s,tokens]=cell.split('.');return {date:dates[parseInt(d,36)],modelPermaslug:slugs[parseInt(s,36)],totalTokens:tokens};}):[];
 return {...meta,rows};
}

const buildDay=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
/**
 * OpenRouter's id in readable parts: "deepseek/deepseek-v4.1-flash-20261017" is deepseek-v4.1-flash, build Oct 17.
 * The build says its year only when that isn't `year`.
 */
export function usageModelName(key:string,year:string):{lab:string;name:string;build:string|null}{
 const [,lab='',rest=key]=/^([^/]+)\/(.+)$/.exec(key)??[];
 const match=/^(.+?)-(\d{4})(\d{2})(\d{2})(:.+)?$/.exec(rest),iso=match?`${match[2]}-${match[3]}-${match[4]}`:'';
 const date=new Date(iso+'T00:00:00Z');
 if(!match||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==iso)return {lab,name:rest,build:null};
 return {lab,name:match[1]+(match[5]??''),build:buildDay.format(date)+(match[2]===year?'':', '+match[2])};
}
