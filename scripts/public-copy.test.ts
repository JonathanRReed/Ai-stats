import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {PUBLISHER_NAMES} from '../src/lib/publisher-evidence';
test('public comparison copy omits editorial disclaimers and repeated narration',()=>{
 const files=['src/components/compare/CompareExplorer.tsx','src/components/IntelligenceOverview.astro','src/pages/models/index.astro','src/pages/index.astro'];
 for(const path of files){
 const text=readFileSync(path,'utf8');
 for(const phrase of ['not a recommendation','Nothing here is a ranking','No single winner score','Source-native count, not a cross-source percentage'])expect(text).not.toContain(phrase);
 }
});
test('concise calculation notes keep the price formula and source conditions',()=>{
 const text=readFileSync('src/components/compare/CompareExplorer.tsx','utf8');
 expect(text).toContain('three input tokens for each output token');
 expect(text).toContain('same AA index version and timing');
 expect(text).toContain('Historical AA');
 expect(text).toContain('sourceUrl');
});

test('the README describes both runtime requests and links to the public PoliBench receipt', () => {
 const readme = readFileSync('README.md', 'utf8');
 expect(readme).toContain('/api/intelligence.json');
 expect(readme).toContain('source_snapshot_cache');
 expect(readme).toContain('/api/releases/current.json');
 expect(readme).toContain('https://aistats.jonathanrreed.com/data/polibench-snapshot.json');
});

test('README and llms.txt name the direct benchmark publishers', () => {
 for (const path of ['README.md', 'public/llms.txt']) {
  const line = readFileSync(path, 'utf8').split('\n').find(line => line.includes('LiveBench'));
  for (const name of Object.values(PUBLISHER_NAMES)) expect(line).toContain(name);
 }
});
