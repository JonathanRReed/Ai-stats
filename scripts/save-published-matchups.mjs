// Adds the pair pages of today's data to the list of pages that stay up. Append-only: see keptMatchups in src/lib/head-to-head.ts.
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export const PUBLISHED_PATH='src/data/published-matchups.json';
export async function savePublishedMatchups(path,matchups){
 const before=JSON.parse(await readFile(path,'utf8'));
 if(!Array.isArray(before)||!before.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(slug=>typeof slug==='string'&&slug)))throw new Error(`${path} is not a list of pairs`);
 const held=new Set(before.map(String)),added=matchups.map(({a,b})=>[a.slug,b.slug]).filter(pair=>!held.has(String(pair)));
 if(added.length)await writeFile(path,`[\n${[...before,...added].sort().map(pair=>JSON.stringify(pair)).join(',\n')}\n]\n`);
 return added;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const run=async()=>{
  const {getMatchups}=await import('../src/lib/head-to-head-data.ts');
  const matchups=await getMatchups();
  if(!matchups.length)throw new Error('No pairs could be read');
  console.log(`${(await savePublishedMatchups(PUBLISHED_PATH,matchups)).length} pairs added`);
 };
 run().catch(error=>{console.error(error instanceof Error?error.message:'The pair list was not saved');process.exitCode=1;});
}
