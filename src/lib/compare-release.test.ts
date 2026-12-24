import {expect,test} from 'bun:test';
import {readCompareRelease} from './compare-release';
import {fixture} from './compare-release.fixture';
import {compactCatalog} from './compare-delivery';
import {selectTokenPriceModels} from './compare-presets';
test('malformed compact metadata and absent default identities are rejected',()=>{
 const value=fixture();
 expect(()=>readCompareRelease({...value,schemaVersion:'unknown'})).toThrow();
 expect(()=>readCompareRelease({...value,defaultModelIds:['a','missing']})).toThrow();
 expect(()=>readCompareRelease({...value,delivery:{...value.delivery,catalog:{providers:['Lab'],rows:[['a']]}}})).toThrow();
 expect(()=>readCompareRelease({...value,models:[{...value.models[0],observedAt:42},value.models[1]]})).toThrow();
 expect(()=>readCompareRelease({...value,benchmarks:[{slug:'../secret',name:'Invalid'}]})).toThrow();
});
test('older releases remain readable without suggestions while v4 requires a complete frontier policy and map',()=>{
 const value=fixture();expect(readCompareRelease(value).delivery.suggestedModelIds?.['task-cost']).toEqual(['a','b']);
 const older={...value,schemaVersion:'ai-stats-compare-release.v2',delivery:{...value.delivery,suggestedModelIds:undefined}};
 expect(readCompareRelease(older).delivery.suggestedModelIds).toBeUndefined();
 const oldV3={...value,schemaVersion:'ai-stats-compare-release.v3',delivery:{...value.delivery,frontierPolicy:undefined,suggestionFrontierCounts:undefined}};
 expect(readCompareRelease(oldV3).schemaVersion).toBe('ai-stats-compare-release.v3');
 expect(()=>readCompareRelease({...value,delivery:{...value.delivery,frontierPolicy:undefined}})).toThrow(/compatible frontier policy/);
 expect(()=>readCompareRelease({...value,delivery:{...value.delivery,suggestedModelIds:undefined}})).toThrow(/require complete chart suggestion metadata/);
 expect(()=>readCompareRelease({...value,delivery:{...value.delivery,suggestedModelIds:{...value.delivery.suggestedModelIds,'speed-intelligence':undefined}}})).toThrow();
 expect(()=>readCompareRelease({...value,delivery:{...value.delivery,suggestedModelIds:{...value.delivery.suggestedModelIds,'cost-intelligence':['missing']}}})).toThrow();
 expect(()=>readCompareRelease({...value,models:[value.models[0]]})).toThrow(/Invalid release seed/);
});

test('v4 accepts a truthful single-record frontier seed',()=>{
 const value=fixture();
 expect(readCompareRelease({...value,models:[value.models[0]],defaultModelIds:['a']}).models).toHaveLength(1);
});
test('generated token-price suggestions round-trip without a retired cheap model',()=>{
 const value=fixture();
 const current=[
  {...value.models[0],priceInput:1,priceOutput:2},
  {...value.models[1],priceInput:2,priceOutput:2},
  {...value.models[0],id:'retired',sourceModelId:'retired',current:false,priceInput:0,priceOutput:0},
 ];
 const priceIds=selectTokenPriceModels(current);
 const release={...value,delivery:{...value.delivery,catalog:compactCatalog(current),suggestedModelIds:{...value.delivery.suggestedModelIds,price:priceIds}}};
 expect(priceIds).toEqual(['a','b']);
 expect(readCompareRelease(release).delivery.suggestedModelIds?.price).toEqual(['a','b']);
});

test('the choice without Max is checked like the full one, and may only hide Artificial Analysis records',()=>{
 const value=fixture(),{suggestedModelIds,leadingModelIds,suggestionFrontierCounts,aaBenchmarkSelections,presets}=value.delivery as typeof value.delivery&{leadingModelIds?:unknown;aaBenchmarkSelections?:unknown};
 const withoutMax={suggestedModelIds,leadingModelIds,suggestionFrontierCounts,aaBenchmarkSelections,presets,records:['a'],hidden:{'task-cost':[0]}};
 const read=(part:object)=>readCompareRelease({...value,delivery:{...value.delivery,withoutMax:{...withoutMax,...part}}});
 expect(read({}).delivery.withoutMax?.records).toEqual(['a']);
 expect(()=>read({records:['missing']})).toThrow(/Max records/);
 expect(()=>read({hidden:{'task-cost':[1]}})).toThrow(/Max records/);
 expect(()=>read({suggestedModelIds:{...suggestedModelIds,'task-cost':['missing']}})).toThrow();
 expect(()=>read({presets:[]})).not.toThrow();
});
