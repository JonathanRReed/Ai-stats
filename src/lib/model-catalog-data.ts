import {getPublisherEvidence} from './publisher-evidence';
import {buildVerifiedBindings} from './catalog-bindings';
import {supabase,getModels,getCompareCatalogSources,getCanonicalModels,getModelAliases,getIntelligenceSources,normalizeAaModelsForDisplay} from './supabase';
import {getEpochEvidence} from './epoch-evidence';
import {EXPLORER_SOURCE_LABELS} from './compare-series';
import {buildExplorerCatalog} from './compare-catalog';
import {attachAaPages,getAaPages} from './aa-pages';
import {siteModelName,siteNames} from './source-model-names';
async function load(){
 const [aaRows,aaPages,epoch,catalogs,canonical,aliases,sources,recorded]=await Promise.all([
  getModels(true,true),getAaPages(),getEpochEvidence(),getCompareCatalogSources(),getCanonicalModels(),getModelAliases(),getIntelligenceSources(),getPublisherEvidence()
 ]);
 const aaModels=attachAaPages(aaRows,aaPages);
 // For reading only. The snapshots keep every publisher's own wording.
 const ours=siteNames(aaModels.flatMap(model=>model.name??[]));
 const publishers={...recorded,models:recorded.models.map(model=>{const family=siteModelName(model.family,ours,model.reasoning);return {...model,family,name:family+model.name.slice(model.family.length)};})};
 const records=[...buildExplorerCatalog(aaModels,epoch.epochModels,catalogs,{models:canonical,aliases,sources}),...publishers.models];
 const benchmarks={...epoch,epochBenchmarks:[...epoch.epochBenchmarks,...publishers.benchmarks],epochRuns:[...epoch.epochRuns,...publishers.runs]};
 const currentAaModels=normalizeAaModelsForDisplay(aaModels.filter(model=>model.current_source_member!==false));
 const bindings=buildVerifiedBindings(aaModels,aliases,sources);
 const unavailableSources=[
  ...catalogs.availability.filter(source=>!source.available).map(source=>EXPLORER_SOURCE_LABELS[source.sourceKey as keyof typeof EXPLORER_SOURCE_LABELS]),
  ...(supabase?[]:['Artificial Analysis','Database inventory']),...(epoch.fetchedAt?[]:['Epoch AI'])
 ];
 return {ours,aaModels,currentAaModels,aaPagesReadAt:aaPages?.fetchedAt??null,epoch,benchmarks,publishers,catalogs,canonical,aliases,sources,records,unavailableSources,bindings};
}
let cached:ReturnType<typeof load>|undefined;
/** One immutable source inventory per server/build process; no per-visitor upstream calls. */
export const getModelCatalogData=()=>cached??=load().then(data=>{
 if(supabase&&(data.catalogs.availability.some(source=>!source.available)||
    data.aaModels.some(model=>model.current_source_member===null)))cached=undefined;
 return data;
}).catch(error=>{cached=undefined;throw error;});
