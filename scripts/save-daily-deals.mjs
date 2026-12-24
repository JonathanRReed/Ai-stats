// Saves the daily games' deals at /play for the days the page can show. Append-only: see src/lib/daily-deals.ts.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {emptyDeals} from '../src/lib/daily-deals.ts';
import {printDeals,saveMissing} from '../src/lib/daily-deals-writer.ts';

export const DEALS_PATH='src/data/daily-deals.json';
/** A missing file starts a new one. A file that is there but unreadable is an error, never a fresh start. */
export async function readDeals(path){
 let text;
 try{text=await readFile(path,'utf8');}catch(error){if(error?.code==='ENOENT')return emptyDeals();throw error;}
 const file=JSON.parse(text);
 if(file?.version!==1||!file.days)throw new Error(`${path} is not a deals file`);
 return file;
}
export async function saveDailyDeals(path,data,today){
 const before=await readDeals(path),after=saveMissing(before,data,today);
 const added=Object.keys(after.days).filter(date=>!before.days[date]);
 if(added.length){await mkdir(dirname(path),{recursive:true});await writeFile(path,printDeals(after));}
 return added;
}
/** Today's data for the games. A deal is kept for good, so it is never made while a source it reads is missing. */
export async function currentGameData(){
 const {loadGameData}=await import('../src/lib/daily-game-source.ts');
 const {getModelCatalogData}=await import('../src/lib/model-catalog-data.ts');
 const missing=(await getModelCatalogData()).unavailableSources.filter(source=>source==='Artificial Analysis'||source==='Epoch AI');
 if(missing.length)throw new Error(`No deals saved: ${missing.join(' and ')} could not be read`);
 return loadGameData();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const run=async()=>{
 const {utcDayIndex}=await import('../src/lib/daily-game.ts');
 const added=await saveDailyDeals(DEALS_PATH,await currentGameData(),utcDayIndex(new Date()));
 console.log(added.length?`Saved ${added.join(', ')}`:'Every day is already saved');
 };
 run().catch(error=>{console.error(error instanceof Error?error.message:'Daily deals were not saved');process.exitCode=1;});
}
