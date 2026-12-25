import {expect,test} from 'bun:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import * as component from '../src/components/compare/CompareExplorer';
test('explorer server renders a real chart and exact-data fallback without browser globals',()=>{
  expect(component.default).toBeDefined();
  if(!component.default)return;
  const html=renderToStaticMarkup(createElement(component.default,{dataRevision:'r',models:[{id:'a',name:'Measured model',family:'Measured',source:'aa',
    sourceModelId:'a',current:true,intelligence:70,priceBlended:2,indexVersion:'4.2',performancePrompt:'long'}],
    benchmarks:[],defaultModelIds:['a']}));
  expect(html).toContain('<h1>Explore</h1>');
  expect(html).toContain('<svg');
  expect(html).toContain('aria-label="Measured endpoint"');
  expect(html).toContain('aria-label="Model families"');
  expect(html).toContain('Exact chart data');
  expect(html).toContain('Measured model');
  expect(html).toContain('70');
});

test('price plots label input and output series in the chart and inspection',async()=>{
 const {default:Chart}=await import('../src/components/compare/ComparisonChart');
 const {buildCompareSeries}=await import('../src/lib/compare-series');
 const {parseCompareState}=await import('../src/lib/compare-state');
 const models=[{id:'a',name:'A',family:'A',source:'aa' as const,sourceModelId:'a',current:true,priceInput:1,priceOutput:2}];
 const series=buildCompareSeries({models,observations:[]},parseCompareState(new URLSearchParams('chart=price&m=a'),models));
 const html=renderToStaticMarkup(createElement(Chart,{series,labels:false,activeId:null,onPreview:()=>{},onPin:()=>{},svgRef:{current:null}}));
 expect(html.match(/class="hbars-hit"[^>]*height="50%"/g)).toHaveLength(2);
 expect(html).toContain('Input tokens');expect(html).toContain('Output tokens');
 expect(html).toContain('A · Input tokens:');expect(html).toContain('A · Output tokens:');
});

test('unknown AA membership is visibly disclosed',async()=>{
 const html=renderToStaticMarkup(createElement(component.default,{dataRevision:'r',models:[{id:'unknown',name:'A',family:'A',source:'aa',sourceModelId:'unknown',current:null,intelligence:20,priceBlended:1}],benchmarks:[],defaultModelIds:['unknown']}));
 expect(html).toContain('Membership unverified');
 expect(html).toContain('AA membership could not be verified');
});

test('range bars divide a shared cost between levels and scatter inspection stays inside the zoom',async()=>{
 const {buildOverviewSeries}=await import('../src/lib/overview-series');
 const {default:RangeBars}=await import('../src/components/compare/RangeBars');
 const {default:Chart}=await import('../src/components/compare/ComparisonChart');
 const models=['low','medium','high'].map((reasoning,index)=>({
  id:reasoning,name:reasoning,family:'A',source:'aa' as const,sourceModelId:reasoning,current:true,
  reasoning,intelligence:50+index,aaTaskCost:index===1?4:1,indexVersion:'4.3',performancePrompt:'long',
 }));
 const series=buildOverviewSeries(models,'task-cost','4.3');
 const props={series,activeId:series.points[0].id,onPreview:()=>{},onPin:()=>{},svgRef:{current:null}};
 const bars=renderToStaticMarkup(createElement(RangeBars,{...props,scale:'log'}));
 expect(bars).toContain('class="range-hit" y="-22" height="22"');
 expect(bars).toContain('class="range-hit" y="0" height="22"');
 expect(bars).toContain('class="range-hit" y="-22" height="44"');
 const chart=renderToStaticMarkup(createElement(Chart,{...props,labels:true}));
 expect(chart).toContain('class="inspection-ring"');
 const zoomed=renderToStaticMarkup(createElement(Chart,{...props,labels:true,overlays:{zoom:{x:[2,5]}}}));
 expect(zoomed).not.toContain('class="inspection-ring"');
 expect(zoomed).not.toContain('class="point-tip"');
});
