import {expect,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {chmodSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const workflow=readFileSync(new URL('../.github/workflows/refresh-benchmarks.yml',import.meta.url),'utf8');
test('refresh pipeline publishes only after candidate verification and build',()=>{
  const build=workflow.indexOf('run: bun run build');
  expect(workflow.indexOf('bun scripts/publish-epoch-cache.mjs')).toBeGreaterThan(build);
  expect(workflow.indexOf('bun scripts/publish-aa-membership.mjs')).toBeGreaterThan(build);
  expect(workflow).toContain('--write-cache-snapshot .tmp/epoch-cache-candidate.json');
  expect(workflow).toContain("cron: '37 1,7,13,19 * * *'");
});
test('the refresh and the app data publisher take turns, and neither can drop a waiting run',()=>{
  const publisher=readFileSync(new URL('../.github/workflows/publish-app-data.yml',import.meta.url),'utf8');
  const turns=(source:string)=>source.match(/^concurrency:\n((?: {2}.+\n)+)/m)?.[1];
  expect(turns(workflow)).toBe('  group: production-data\n  queue: max\n');
  expect(turns(publisher)).toBe(turns(workflow));
});
test('a publisher run that waited behind a newer commit does no work',()=>{
  const publisher=readFileSync(new URL('../.github/workflows/publish-app-data.yml',import.meta.url),'utf8');
  const steps=publisher.split(/^ {6}- /m).slice(1);
  expect(steps[0]).toContain('id: newest');
  expect(steps.length).toBeGreaterThan(5);
  for(const step of steps.slice(1))expect(step).toMatch(/if: steps\.newest\.outputs\.commit( && .*)?$/m);
});
test('the publisher asks what main is now once its turn comes, not when it was queued',()=>{
  const publisher=readFileSync(new URL('../.github/workflows/publish-app-data.yml',import.meta.url),'utf8');
  // The whole run waits for its turn, so every step runs after it.
  expect(publisher).toMatch(/^concurrency:/m);
  const script=publisher.split('id: newest')[1].split('run: |\n')[1].split(/^ {6}- /m)[0].replace(/^ {10}/gm,'');
  const folder=mkdtempSync(join(tmpdir(),'newest-'));
  // A stand-in for gh that runs the step's own filter over a made-up answer.
  writeFileSync(join(folder,'gh'),'#!/bin/sh\nprintf "%s" "$2" > "$FOLDER/address"\n[ -s "$FOLDER/answer" ] || exit 1\njq -r "$4" "$FOLDER/answer"\n');chmodSync(join(folder,'gh'),0o755);
  const run=(commits:[string,string][]|null)=>{
    writeFileSync(join(folder,'answer'),commits?JSON.stringify({merge_base_commit:{sha:'queued'},commits:commits.map(([sha,login])=>({sha,author:{login}}))}):'');
    writeFileSync(join(folder,'output'),'');
    const {status}=spawnSync('bash',['-e','-c',script],{env:{PATH:folder+':'+process.env.PATH,FOLDER:folder,SHA:'queued',GITHUB_REPOSITORY:'owner/repo',GITHUB_OUTPUT:join(folder,'output'),GITHUB_STEP_SUMMARY:join(folder,'summary')}});
    return [status,readFileSync(join(folder,'output'),'utf8')];
  };
  const bot='github-actions[bot]';
  try{
    expect(run([])).toEqual([0,'commit=queued\n']);
    expect(readFileSync(join(folder,'address'),'utf8')).toBe('repos/owner/repo/compare/queued...main');
    expect(run([['pushed','someone']])).toEqual([0,'']);
    expect(readFileSync(join(folder,'summary'),'utf8')).toContain('Nothing was checked or sent');
    expect(run([['refresh-1',bot],['pushed','someone'],['refresh-2',bot]])).toEqual([0,'']);
    // The refresh starts no publish of its own, so its commit is published here rather than skipped.
    expect(run([['refresh-1',bot],['refresh-2',bot]])).toEqual([0,'commit=refresh-2\n']);
    expect(run(null)).toEqual([0,'commit=queued\n']);
  }finally{rmSync(folder,{recursive:true});}
});
