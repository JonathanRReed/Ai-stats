import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,beforeEach,expect,test} from 'bun:test';
import {dealFor,openDay,type DealsFile} from '../src/lib/daily-deals';
import {dayDate} from '../src/lib/daily-game';
import {LINEUP_RELEASES} from '../src/lib/lineup-releases.fixture';
import {realCandidates,realPoints} from '../src/lib/play-pool.fixture';
import {LOG_PATH,replaceDailyDeal} from './replace-daily-deal.mjs';
import {saveDailyDeals} from './save-daily-deals.mjs';

const data={axis:'task-cost' as const,indexVersion:'5',dataDate:null,points:realPoints,
 candidates:realCandidates.map(item=>({...item,pointId:realPoints.find(point=>point.family===item.key&&point.y===item.index&&point.x===item.cost)!.id})),
 placeable:realCandidates.filter(item=>item.release).map(item=>item.key),releases:LINEUP_RELEASES};
const TODAY=60,DAY=TODAY+3,DATE=dayDate(DAY),starts=Date.parse(`${DATE}T00:00:00Z`),HOUR=3_600_000;
/** The correction: the model the saved day asks about costs ten times what was recorded. */
const wrong=dealFor(data,DAY).name!;
const fixed={...data,candidates:data.candidates.map(item=>item.key===wrong?{...item,cost:item.cost*10}:item),points:data.points.map(item=>item.id===data.candidates.find(model=>model.key===wrong)!.pointId?{...item,x:item.x*10}:item)};

let directory='',deals='',log='';
beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'replace-'));deals=join(directory,'deals.json');log=join(directory,'log.json');await saveDailyDeals(deals,data,TODAY);});
afterEach(async()=>{await rm(directory,{recursive:true,force:true});});
const replace=(options:Record<string,unknown>={})=>replaceDailyDeal({deals,log,date:DATE,reason:'Its cost was a tenth of the real one',now:new Date(starts-30*HOUR),env:{},load:async()=>fixed,...options});
/** Refused, with both files as they were. */
async function refused(options:Record<string,unknown>,why:string){
 const before=await readFile(deals,'utf8');
 await expect(replace(options)).rejects.toThrow(why);
 expect(await readFile(deals,'utf8')).toBe(before);
 expect(existsSync(log)).toBe(false);
}

test('one day is dealt again from current data, and every other day and row keeps its bytes',async()=>{
 const text=await readFile(deals,'utf8'),before=JSON.parse(text) as DealsFile;
 await replace();
 const after=JSON.parse(await readFile(deals,'utf8')) as DealsFile;
 expect(openDay(after,DAY)!.deal).toEqual(dealFor(fixed,DAY));
 expect(openDay(after,DAY)!.candidates.find(item=>item.key===wrong)!.cost).toBe(fixed.candidates.find(item=>item.key===wrong)!.cost);
 expect(Object.keys(after.days)).toEqual(Object.keys(before.days));
 // Line for line: only that day's own line has gone. A line that was last gains a comma.
 const bare=(line:string)=>line.replace(/,$/,''),lines=new Set((await readFile(deals,'utf8')).split('\n').map(bare));
 expect(text.split('\n').map(bare).filter(line=>!lines.has(line))).toEqual([`"${DATE}": ${JSON.stringify(before.days[DATE])}`]);
});
test('it logs the date, when, why, and both deals, after the ones already logged',async()=>{
 const before=JSON.parse(await readFile(deals,'utf8')) as DealsFile;
 await replace();
 await replace({load:async()=>data,reason:' Put\n back '});
 const entries=JSON.parse(await readFile(log,'utf8'));
 expect(entries).toHaveLength(2);
 expect(entries[0]).toEqual({date:DATE,replacedAt:new Date(starts-30*HOUR).toISOString(),reason:'Its cost was a tenth of the real one',
  old:{saved:before.days[DATE],deal:dealFor(data,DAY)},new:{saved:expect.any(Object),deal:dealFor(fixed,DAY)}});
 expect(entries[1]).toMatchObject({reason:'Put back',old:entries[0].new,new:entries[0].old});
});
test('it refuses a day that has started, or is about to, and says why',async()=>{
 await refused({now:new Date(starts)},'has started');
 await refused({now:new Date(starts+400*HOUR)},'has started');
 await refused({now:new Date(starts-1)},'within 2 hours');
 await refused({now:new Date(starts-2*HOUR)},'within 2 hours');
 await replace({now:new Date(starts-2*HOUR-1)});
});
test('it refuses a date it cannot replace, a missing reason, and data too thin to deal from',async()=>{
 await refused({date:dayDate(TODAY+9)},'is not saved');
 for(const date of ['2026-13-01','2026-02-30','tomorrow'])await refused({date},'is not a date');
 await refused({date:undefined},'Give a date and a reason');
 await refused({reason:'  '},'Give a date and a reason');
 await refused({reason:'x'.repeat(201)},'under 200');
 await refused({load:async()=>({...fixed,releases:''})},'month, lineup');
 await refused({load:async()=>data},'exactly as it is saved');
});
test('it never runs in CI, and no workflow, package script or other script names it',async()=>{
 await refused({env:{CI:'true'}},'refuses to run in CI');
 await refused({env:{GITHUB_ACTIONS:'true'}},'refuses to run in CI');
 const files=[...(await readdir('.github',{recursive:true})).map(name=>join('.github',name)),...(await readdir('scripts')).map(name=>join('scripts',name)),'package.json']
  .filter(name=>/\.(ya?ml|json|mjs|js|ts|sh)$/.test(name)&&!name.startsWith('scripts/replace-daily-deal'));
 expect(files).toContain('.github/workflows/refresh-benchmarks.yml');
 for(const name of files)expect(`${name}: ${/replace-?daily-?deal|replaceDay\b/i.test(await readFile(name,'utf8'))}`).toBe(`${name}: false`);
});
test('the log is outside everything the site is built from',async()=>{
 expect(LOG_PATH.startsWith('docs/')).toBe(true);
 const sources=(await readdir('src',{recursive:true})).filter(name=>/\.(astro|tsx?|mjs|js|css)$/.test(name));
 for(const name of sources)expect(`${name}: ${(await readFile(join('src',name),'utf8')).includes('daily-deal-replacements')}`).toBe(`${name}: false`);
});
