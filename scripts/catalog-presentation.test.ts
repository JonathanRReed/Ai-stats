import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {formatPrice} from '../src/lib/format-utils';
import {hasFiniteMetricValue} from '../src/lib/metric-values';
import {aaAdditionalMetricEntries} from '../src/lib/aa-metrics';
import {readDashboardSource} from '../src/lib/dashboard-source-files';

const card=readFileSync('src/components/ModelCard.astro','utf8');
// Browser-rendered catalog code moved from Dashboard.astro into the dashboard client modules.
const clientFormat=readDashboardSource('clientFormat');
const clientMarkup=readDashboardSource('clientModelMarkup');
const values=[null,undefined,0,1.25,Number.NaN,Infinity,-1];
const expected=['-','-','$0.000','$1.250','-','-','-'];

test('server catalog price expressions preserve missing values and explicit zero',()=>{
 const expressions=[...card.matchAll(/\{formatPrice\((.+), 3\)\}/g)].map(match=>match[1]).filter(expression=>expression.includes('model.price_1m_'));
 expect(expressions).toHaveLength(3);
 for(const expression of expressions){
  const argument=new Function('model','return '+expression);
  values.forEach((value,index)=>expect(formatPrice(argument({price_1m_input_tokens:value,price_1m_output_tokens:value,price_1m_blended_3_to_1:value}),3)).toBe(expected[index]));
 }
});

test('browser catalog price formatter agrees with server formatting',()=>{
 const source=clientFormat.slice(clientFormat.indexOf('const formatPrice ='),clientFormat.indexOf('export const formatCompactNumber ='));
 const format=new Function('formatCatalogPrice',source+';return formatPrice;')(formatPrice);
 values.forEach((value,index)=>expect(format(value,3)).toBe(expected[index]));
});

function recordedEntries(variable:string,model:Record<string,unknown>,source=card):unknown{
 const start=source.indexOf('const '+variable+' =');
 const end=source.indexOf(';',start);
 return new Function('model','hasFiniteMetricValue','aaAdditionalMetricEntries',source.slice(start,end+1)+'return '+variable)(model,hasFiniteMetricValue,aaAdditionalMetricEntries) as unknown;
}
test('catalog benchmark entries hide absent evidence while preserving real zero',()=>{
 const model={mmlu_pro:null,gpqa:undefined,hle:0,aime:Number.NaN,livecodebench:'',scicode:Infinity,math_500:0.8};
 expect(recordedEntries('allBenchmarks',{...model,ifbench:0.65,aime_25:null})).toEqual([['HLE',0],['Math 500',0.8]]);
 expect(recordedEntries('allBenchmarks',{})).toEqual([]);
});
test('catalog index entries hide absent evidence while preserving real zero',()=>{
 expect(recordedEntries('aaIndexes',{aa_intelligence_index:0,aa_coding_index:null,aa_math_index:undefined,aa_legal_index:56})).toEqual([['AA Index',0]]);
 expect(recordedEntries('aaIndexes',{})).toEqual([]);
});
test('cards count the extra Artificial Analysis scores instead of listing them',()=>{
 const model={aa_intelligence_index:50,aa_legal_index:56,aa_economics_index:null,ifbench:0.65,aime_25:0,lcr:Number.NaN};
 expect(recordedEntries('moreAaCount',model)).toBe(3);
 expect(recordedEntries('moreAaCount',model,clientMarkup)).toBe(3);
 expect(recordedEntries('moreAaCount',{})).toBe(0);
});
test('browser catalog entries use the same missing-evidence policy as server cards',()=>{
 const model={mmlu_pro:null,gpqa:undefined,hle:0,aime:Number.NaN,livecodebench:'',scicode:Infinity,math_500:0.8,aa_intelligence_index:0,aa_coding_index:null,aa_legal_index:56,ifbench:0.65};
 for(const variable of ['allBenchmarks','aaIndexes']){
  expect(recordedEntries(variable,model,clientMarkup)).toEqual(recordedEntries(variable,model));
  expect(recordedEntries(variable,{},clientMarkup)).toEqual([]);
 }
});
