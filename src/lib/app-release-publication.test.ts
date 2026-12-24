import {expect,test} from 'bun:test';
import {publishAppRelease,readAppReleaseArtifacts} from '../../scripts/publish-app-release.mjs';
import {fixture} from './compare-release.fixture';
import {measurementBucket} from './compare-delivery';
import {prepareAppRelease} from '../../scripts/app-release.mjs';
const files=()=>{
 const manifest=fixture(),assets:Record<string,unknown>={};
 for(const row of manifest.models){const bucket=measurementBucket(row.id);assets['m_'+bucket]={schemaVersion:1,revision:manifest.delivery.revision,bucket,records:[row]};}
 return {manifest,assets};
};
test('artifact reader resolves only validated snapshot paths',async()=>{
 const {manifest,assets}=files(),paths:string[]=[];
 const release=await readAppReleaseArtifacts('/build',async path=>{
 paths.push(String(path));
 return JSON.stringify(String(path).endsWith('compare-manifest.json')?manifest:assets['m_'+String(path).split('/').at(-1)!.slice(0,2)]);
 });
 expect(release.revision).toMatch(/^[a-f0-9]{64}$/);
 expect(paths).toHaveLength(3);expect(paths.every(path=>path.startsWith('/build/api/'))).toBe(true);
});
test('publisher rejects other projects before using its credential',async()=>{
 const {manifest,assets}=files(),release=prepareAppRelease(manifest,assets);let calls=0;
 await expect(publishAppRelease({release,baseUrl:'https://other.supabase.co',serviceKey:'test-only',fetchImpl:async()=>{calls++;return Response.json(null);}})).rejects.toThrow();
 expect(calls).toBe(0);
});
test('publisher uses the service-only atomic RPC and verifies its receipt',async()=>{
 const {manifest,assets}=files(),release=prepareAppRelease(manifest,assets);
 const result=await publishAppRelease({release,baseUrl:'https://bgbqdzmgxkwstjihgeef.supabase.co',serviceKey:'test-only',fetchImpl:async(url,init)=>{
 if(String(url).includes('app_release_cache'))return Response.json([{revision:'0'.repeat(64)}]);
 expect(url).toBe('https://bgbqdzmgxkwstjihgeef.supabase.co/rest/v1/rpc/publish_app_release');
 const body=JSON.parse(String(init.body));expect(body.p_revision).toBe(release.revision);return Response.json(release.revision);
 }});
 expect(result.revision).toBe(release.revision);
});
test('publisher retries a gateway failure and stops on a rejected release',async()=>{
 const {manifest,assets}=files(),release=prepareAppRelease(manifest,assets),baseUrl='https://bgbqdzmgxkwstjihgeef.supabase.co';
 const attempt=async(statuses:number[])=>{
 let calls=0;const waits:number[]=[];
 const outcome=await publishAppRelease({release,baseUrl,serviceKey:'test-only',wait:async(ms:number)=>{waits.push(ms);},
  fetchImpl:async url=>{if(String(url).includes('app_release_cache'))return new Response('',{status:500});const status=statuses[calls++];return status===200?Response.json(release.revision):new Response('',{status});}}).then(()=>'published',(error:Error)=>error.message);
 return {outcome,calls,waits:waits.length};
 };
 expect(await attempt([520,200])).toEqual({outcome:'published',calls:2,waits:1});
 expect(await attempt([520,520,520])).toEqual({outcome:'App release publication failed (520)',calls:3,waits:2});
 expect(await attempt([400])).toEqual({outcome:'App release publication failed (400)',calls:1,waits:0});
});
test('publisher leaves a release that is already live alone',async()=>{
 const {manifest,assets}=files(),release=prepareAppRelease(manifest,assets),urls:string[]=[];
 const result=await publishAppRelease({release,baseUrl:'https://bgbqdzmgxkwstjihgeef.supabase.co',serviceKey:'test-only',
  fetchImpl:async url=>{urls.push(String(url));return Response.json([{revision:release.revision}]);}});
 expect(result).toMatchObject({revision:release.revision,unchanged:true});
 expect(urls).toEqual(['https://bgbqdzmgxkwstjihgeef.supabase.co/rest/v1/app_release_cache?active=is.true&select=revision']);
});
test('a publish tried again never replaces a release that went live in between',async()=>{
 const {manifest,assets}=files(),release=prepareAppRelease(manifest,assets),old='0'.repeat(64),newer='1'.repeat(64);
 const run=async(live:(string|null)[])=>{
 let publishes=0,reads=0;
 const outcome=await publishAppRelease({release,baseUrl:'https://bgbqdzmgxkwstjihgeef.supabase.co',serviceKey:'test-only',wait:async()=>{},
  fetchImpl:async url=>{
  if(!String(url).includes('app_release_cache')){publishes++;return publishes<3?new Response('',{status:520}):Response.json(release.revision);}
  const revision=live[Math.min(reads++,live.length-1)];return revision?Response.json([{revision}]):new Response('',{status:500});
  }}).then(()=>'published',(error:Error)=>error.message);
 return {outcome,publishes};
 };
 expect(await run([old,newer])).toEqual({outcome:'Another app release went live; this one was not published again',publishes:1});
 expect(await run([old,release.revision])).toEqual({outcome:'published',publishes:1});
 expect(await run([old,old])).toEqual({outcome:'published',publishes:3});
 expect(await run([null,old])).toEqual({outcome:'published',publishes:3});
 expect(await run([null,old,newer])).toEqual({outcome:'Another app release went live; this one was not published again',publishes:2});
 expect(await run([null,null])).toEqual({outcome:'published',publishes:3});
});
