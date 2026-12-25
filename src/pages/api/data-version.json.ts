import type {APIRoute} from 'astro';
import {getComparePageData} from '../../lib/page-data-server';
export const prerender=true;
/** What an open page asks every five minutes to hear of new data. public/_headers keeps it out of every cache. */
export const GET:APIRoute=async()=>{
 const {initial:{datasetRevision,generatedAt},levelAsset,taskAsset}=await getComparePageData();
 return new Response(JSON.stringify({schemaVersion:1,datasetRevision,generatedAt,levelsUrl:levelAsset.url,taskSourcesUrl:taskAsset.url}),{headers:{'Content-Type':'application/json; charset=utf-8'}});
};
