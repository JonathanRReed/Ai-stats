import type {APIRoute,GetStaticPaths} from 'astro';
import {getComparePageData,getDashboardPageData,getUsagePageData} from '../../../lib/page-data-server';

export const prerender=true;
export const getStaticPaths:GetStaticPaths=async()=>{
 const [compare,dashboard,usage]=await Promise.all([getComparePageData(),getDashboardPageData(),getUsagePageData()]);
 const assets=[compare.catalogAsset,compare.taskAsset,compare.levelAsset,dashboard.overviewAsset,dashboard.leaderboardAsset,dashboard.taskModelsAsset,...[usage.asset,usage.history].filter(asset=>asset!==null)];
 return assets.map(({asset,body})=>({params:{asset},props:{body}}));
};

export const GET:APIRoute=({props})=>new Response(props.body,{
 headers:{'Content-Type':'application/json; charset=utf-8'},
});
