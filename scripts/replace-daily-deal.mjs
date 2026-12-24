// Deals one saved day at /play again, before it starts, when its puzzle is wrong. A person runs this, never a workflow:
//   bun scripts/replace-daily-deal.mjs 2026-12-30 "Kimi K3.2 was listed at a tenth of its price"
// The rule is at the top of src/lib/daily-deals.ts. Commit both files it writes, and have the site live before the day starts.
import {readFile,rename,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {openDay} from '../src/lib/daily-deals.ts';
import {printDeals,replaceDay,replaceRefusal} from '../src/lib/daily-deals-writer.ts';
import {utcDayIndex} from '../src/lib/daily-game.ts';
import {currentGameData,DEALS_PATH,readDeals} from './save-daily-deals.mjs';

/** Every replacement ever made. Nothing on the site reads it. */
export const LOG_PATH='docs/operations/daily-deal-replacements.json';
const REASON_MAX=200;
async function readLog(path){
 let text;
 try{text=await readFile(path,'utf8');}catch(error){if(error?.code==='ENOENT')return [];throw error;}
 const log=JSON.parse(text);
 if(!Array.isArray(log))throw new Error(`${path} is not a replacement log`);
 return log;
}
/** `saved` points at rows of the deals file, which are never removed, so an old deal's numbers can always be read back. */
const entryFor=(file,date)=>({saved:file.days[date],deal:openDay(file,utcDayIndex(new Date(date))).deal});

export async function replaceDailyDeal({deals=DEALS_PATH,log=LOG_PATH,date,reason,now=new Date(),env=process.env,load=currentGameData}){
 if(env.CI!==undefined||env.GITHUB_ACTIONS!==undefined)throw new Error('This command is run by a person. It refuses to run in CI.');
 const why=reason?.trim().replace(/\s+/g,' ');
 if(!date||!why)throw new Error('Give a date and a reason: bun scripts/replace-daily-deal.mjs YYYY-MM-DD "what was wrong"');
 if(why.length>REASON_MAX)throw new Error(`Keep the reason under ${REASON_MAX} characters.`);
 const before=await readDeals(deals),entries=await readLog(log);
 // Said before the data is fetched, so a date that can't be replaced answers at once.
 const refusal=replaceRefusal(before,date,now);
 if(refusal)throw new Error(refusal);
 const after=replaceDay(before,await load(),date,now);
 const entry={date,replacedAt:now.toISOString(),reason:why,old:entryFor(before,date),new:entryFor(after,date)};
 // Both files are written beside the real ones first, so a failed write leaves neither half done.
 await writeFile(`${deals}.new`,printDeals(after));
 await writeFile(`${log}.new`,JSON.stringify([...entries,entry],null,1)+'\n');
 await rename(`${log}.new`,log);
 await rename(`${deals}.new`,deals);
 return entry;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [date,...reason]=process.argv.slice(2);
 replaceDailyDeal({date,reason:reason.join(' ')}).then(entry=>{
  console.log(`Replaced ${entry.date}.\nOld: ${JSON.stringify(entry.old.saved)}\nNew: ${JSON.stringify(entry.new.saved)}\nLogged in ${LOG_PATH}. Commit it with ${DEALS_PATH}, and have the site live before ${entry.date} 00:00 UTC.`);
 }).catch(error=>{console.error(error instanceof Error?error.message:'Nothing was replaced');process.exitCode=1;});
}
