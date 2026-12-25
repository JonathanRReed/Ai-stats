import type {GetStaticPaths} from 'astro';
import {getCompareReleaseManifest} from '../../../../lib/compare-release-server';
import {getStaticPaths as benchmarkPaths} from '../[slug].json';
export {GET} from '../[slug].json';
export const prerender=true;
/** The same files under the fingerprint of their data, for Explore. After a newer deploy the address is gone, so an open page never mixes two data sets. */
export const getStaticPaths:GetStaticPaths=async options=>{
 const [{datasetRevision:revision},paths]=await Promise.all([getCompareReleaseManifest(),benchmarkPaths(options)]);
 return [paths].flat(2).map(path=>({...path,params:{...path.params,revision}}));
};
