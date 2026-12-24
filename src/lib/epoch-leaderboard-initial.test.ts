import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {
 assertInitialEpochLeaderboardBudget,
 buildInitialEpochLeaderboardData,
 INITIAL_EPOCH_LEADERBOARD_BUDGET_BYTES,
 INITIAL_EPOCH_LEADERBOARD_LIMIT,
} from './epoch-leaderboard-initial';
import {resolveEpochLeaderboardRunNames} from './epoch-model-display-name';
import type {EpochBenchmark,EpochBenchmarkRun} from './supabase';

const benchmark=(slug:string,sourceKey:string|null='publisher-key'):EpochBenchmark=>({
 id:`benchmark:${slug}`,slug,name:`Name for ${slug}`,description:null,source:null,
 metadata:sourceKey?{source_key:sourceKey,benchmark:'publisher-benchmark',superseded_by:'new-name',unused:'discard me'}:{benchmark:'epoch-benchmark'},
});
const run=(id:string,model:string,score:number,slug='gpqa_diamond',sourceKey:string|undefined='publisher-key'):EpochBenchmarkRun=>({
 id,model_version:model,benchmark_id:`benchmark:${slug}`,benchmark_slug:slug,
 score,score_metric:'accuracy',score_unit:'percent',benchmark_version:'2026',
 higher_is_better:true,conditions:{shots:1},organization:'Provider',source_key:sourceKey,
 source_name:'Publisher',source_link:'https://publisher.example/results',release_date:null,
 country:null,stderr:null,evaluation_date:null,
});

test('serialized Epoch picker inputs retain only the initial top rows and required source fields',()=>{
 const payload=buildInitialEpochLeaderboardData(
  [benchmark('gpqa_diamond')],
  Array.from({length:30},(_,index)=>run(`run:${index}`,`model:${index}`,90-index)),
  {gpqa_diamond:'GPQA Diamond'},
  {'model:0':'Gemini 4 Argon (high)','model:1':'Claude Sonnet 5.5 (max)','model:29':'Tail'},
 );
 const serialized=JSON.stringify(payload);
 const decoded=JSON.parse(serialized);
 expect(decoded.runs).toHaveLength(INITIAL_EPOCH_LEADERBOARD_LIMIT);
 expect(decoded.totals['epoch_gpqa_diamond']).toBe(30);
 expect(decoded.runs.map((row:{model_version:string})=>row.model_version)).toEqual([
  'model:0','model:1','model:2','model:3','model:4',
 ]);
 expect(decoded.benchmarks[0].metadata).toEqual({source_key:'publisher-key',benchmark:'publisher-benchmark',superseded_by:'new-name'});
 expect(decoded.labels.gpqa_diamond).toBe('GPQA Diamond');
 expect(decoded.modelNames).toEqual({'model:0':'Gemini 4 Argon (high)','model:1':'Claude Sonnet 5.5 (max)'});
 expect(assertInitialEpochLeaderboardBudget(payload)).toBeLessThan(INITIAL_EPOCH_LEADERBOARD_BUDGET_BYTES);

 const dashboard=readFileSync('src/components/Dashboard.astro','utf8');
 const assets=readFileSync('src/lib/page-data-server.ts','utf8');
 const leaderboardData=readFileSync('src/lib/dashboard-leaderboard.ts','utf8');
 const leaderboardSection=readFileSync('src/components/dashboard/LeaderboardSection.astro','utf8');
 const leaderboardOpening=readFileSync('src/components/dashboard/LeaderboardOpening.astro','utf8');
 const client=readFileSync('src/components/dashboard/client/dashboard-client.ts','utf8');
 expect(assets).toContain('assertInitialEpochLeaderboardBudget(topRows)');
 expect(assets).toContain("pageDataAsset('leaderboard',");
 expect(dashboard).toContain('dataUrl={leaderboardAsset.url}');
 expect(dashboard).not.toContain('window.__epochInitialRuns');
 expect(leaderboardSection).toContain('data-leaderboard-url={dataUrl}');
 expect(leaderboardOpening).toContain('leaderboardRunCatalogRecord');
 expect(client).toContain('fetch(currentRoot.dataset.leaderboardUrl, lifecycle)');
 expect(client).toContain('leaderboardRunCatalogRecord');
 expect(leaderboardData).toContain('resolveEpochLeaderboardRunNames(cohort.runs, benchmarkModelNameRecord)');
 expect(client).toContain('resolveEpochLeaderboardRunNames(cohort.runs, epochModelNames)');
 expect(client).toContain('name: run.name,');
 expect(client).toContain('const liveEpoch = epochLiveSnapshotFrom(snapshot);');
});

test('Epoch names stay identical before expansion, after expansion, and after collapse',()=>{
 const runs=Array.from({length:7},(_,index)=>run(`run:${index}`,`model:${index}`,90-index));
 const names={'model:0':'Gemini 4 Argon (high)','model:1':'Claude Sonnet 5.5 (max)'};
 const expanded=resolveEpochLeaderboardRunNames(runs,names);
 expect(expanded[0]).toMatchObject({model_version:'model:0',name:'Gemini 4 Argon (high)'});
 expect(expanded[1]).toMatchObject({model_version:'model:1',name:'Claude Sonnet 5.5 (max)'});
 expect(expanded[2]).toMatchObject({model_version:'model:2',name:'model:2'});
});
