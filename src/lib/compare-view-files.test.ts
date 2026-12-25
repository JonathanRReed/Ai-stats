import {expect,test} from 'bun:test';
import {loadView} from './compare-view-files';
import {fixture} from './compare-release.fixture';
import {measurementBucket} from './compare-delivery';
import type {ReleaseCandidate} from './compare-release-client';
import {DEFAULT_OFF} from './levels';

const at='2026-10-02T12:00:00.000Z';
const run={id:'run',modelVersion:'a',benchmarkSlug:'test',metricKey:null,unit:'percent',value:42,conditions:null,evaluationDate:at,sourceUrl:'https://epoch.ai/',fetchedAt:at,snapshotId:null};
/** New data whose manifest holds model a. Model b and the benchmark are files of their own. */
function site(gone=''){
 const manifest=fixture(),asked:string[]=[],[a,b]=manifest.models;manifest.models=[a!];
 (manifest as {benchmarks:unknown[]}).benchmarks=[{slug:'test',name:'Test'}];
 const files:Record<string,unknown>={
  [`/api/compare-measurements/${manifest.delivery.revision}/${measurementBucket('b')}.json`]:{schemaVersion:1,revision:manifest.delivery.revision,bucket:measurementBucket('b'),records:[b]},
  [`/api/compare-benchmarks/${manifest.datasetRevision}/test.json`]:{schemaVersion:1,slug:'test',name:'Test',fetchedAt:at,observations:[run]}};
 const read=async(url:string)=>{asked.push(url);return url in files&&!(gone&&url.includes(gone))?Response.json(files[url]):new Response('',{status:404});};
 return {release:{revision:manifest.datasetRevision,manifest,read} as unknown as ReleaseCandidate,files:Object.keys(files),asked};
}
const NUMBERS='?chart=task-cost&m=a,b',BENCHMARK='?chart=benchmark&metric=epoch_test&m=a';
test('asks for each file the view needs, at the address of this data',async()=>{
 for(const [view,file] of [[NUMBERS,0],[BENCHMARK,1]] as const){
  const {release,files,asked}=site();await loadView(release,view,DEFAULT_OFF);
  expect(asked).toContain(files[file]!);
 }
});
test('the levels and task files come through the same reader, so a press asks for nothing again',async()=>{
 const {release,asked}=site(),taskSourcesUrl='/api/page-data/task-sources-1.json',levelsUrl='/api/page-data/levels-1.json';
 await expect(loadView({...release,taskSourcesUrl},'?chart=task-sources',DEFAULT_OFF)).rejects.toThrow();
 await expect(loadView({...release,levelsUrl},NUMBERS,new Set(['high'] as const))).rejects.toThrow();
 expect(asked).toEqual([taskSourcesUrl,levelsUrl]);
});
test('one missing file and the view is not ready',async()=>{
 await expect(loadView(site('measurements').release,NUMBERS,DEFAULT_OFF)).rejects.toThrow();
 await expect(loadView(site('benchmarks').release,BENCHMARK,DEFAULT_OFF)).rejects.toThrow();
});
