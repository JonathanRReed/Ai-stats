import {expect,test} from 'bun:test';
import type {ExplorerModel} from './compare-series';
import {leadingLines} from './leading-lines';
const row=(id:string,family:string,provider:string,intelligence:number,extra:Partial<ExplorerModel>={}):ExplorerModel=>
 ({id,name:family,family,provider,source:'aa',sourceModelId:id,current:true,indexVersion:'5.1',intelligence,aaTaskCost:1,priceBlended:1,...extra});
const cost=(model:ExplorerModel)=>model.aaTaskCost;

test('a strong model off the Pareto line still leads, and an older version of a line gives way to the newer one',()=>{
 const rows=[row('opus-old','Claude Opus 5.5','Anthropic',99,{releaseDate:'2026-09-22'}),row('opus','Claude Opus 5.6','Anthropic',65,{releaseDate:'2026-12-21'}),
  row('fable','Claude Fable 5.2','Anthropic',62,{aaTaskCost:33}),row('astra','GPT-6.3 Astra','OpenAI',61),row('nova','Nova Pro','Amazon',35)];
 expect(leadingLines(rows,cost,3)).toEqual(['opus','fable','astra']);
});
test('one record stands for a family, the best one, and a tie goes to the cheaper',()=>{
 const rows=[row('low','Claude Opus 5.6','Anthropic',59),row('max','Claude Opus 5.6','Anthropic',65,{aaTaskCost:11}),row('max-cheap','Claude Opus 5.6','Anthropic',65,{aaTaskCost:9})];
 expect(leadingLines(rows,cost)).toEqual(['max-cheap']);
});
test('one lab cannot take every place',()=>{
 const rows=['Ash','Birch','Cedar','Doum','Elm'].map((name,index)=>row(name,name,'Lab',90-index)).concat(row('other','Other','Second lab',10));
 expect(leadingLines(rows,cost)).toEqual(['Ash','Birch','Cedar','other']);
});
test('free, unmeasured, retired and older index records never lead',()=>{
 const rows=[row('free','Free','A',99,{priceBlended:0}),row('zero','Zero','B',98,{aaTaskCost:0}),row('gone','Gone','C',97,{current:false}),
  row('missing','Missing','D',96,{aaTaskCost:null}),row('old','Old','E',95,{indexVersion:'4.10'}),row('new','New','F',20,{indexVersion:'5.1'})];
 expect(leadingLines(rows,cost)).toEqual(['new']);
});
