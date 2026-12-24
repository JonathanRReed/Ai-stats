import {expect,test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';
import ComparisonChart from './ComparisonChart';
import {buildCompareSeries,type ExplorerModel} from '../../lib/compare-series';
import {parseCompareState} from '../../lib/compare-state';

const level=(family:string,reasoning:string,aaTaskCost:number,intelligence:number):ExplorerModel=>({id:family+'-'+reasoning,name:family+' '+reasoning,family,reasoning,provider:'Lab '+family,
 source:'aa',sourceModelId:family+reasoning,current:true,intelligence,aaTaskCost,aaTaskSeconds:aaTaskCost*60,indexVersion:'5.1',performancePrompt:'v3'});
// "A high", "B low" and "B high" are on the line. "A low" and both levels of "C" are beaten.
const models=[level('B','low',1,40),level('A','low',2,30),level('A','high',3,50),level('B','high',9,60),level('C','low',4,20),level('C','high',10,55)];
const draw=(frontier:boolean,activeId:string|null=null,chart='task-cost')=>renderToStaticMarkup(<ComparisonChart labels endpointLane activeId={activeId} onPreview={()=>{}} onPin={()=>{}} svgRef={{current:null}}
 series={buildCompareSeries({models,observations:[]},{...parseCompareState(new URLSearchParams(`chart=${chart}&scale=log`),models),modelIds:models.map(model=>model.id),frontier})}/>);
const points=(html:string)=>Object.fromEntries([...html.matchAll(/data-point="([^"]+)"[^>]*data-emphasis="([^"]+)"/g)].map(([,id,emphasis])=>[id,emphasis]));
const others=(html:string,name:string)=>[...html.matchAll(new RegExp(`class="${name}"[^>]*data-emphasis="([^"]+)"`,'g'))].map(match=>match[1]);

test('the first drawing is already faded: points on the line lead, other marks step back, names do not',()=>{
 const html=draw(true);
 expect(points(html)).toEqual({'B-low':'lead','A-high':'lead','B-high':'lead','A-low':'back','C-low':'back','C-high':'back'});
 expect(others(html,'variant-link')).toEqual(['back','back','back']);
 expect(new Set(others(html,'family-endpoint'))).toEqual(new Set(['lead']));
 // One line through the three points and nothing else: no steps, no tail, no shaded area.
 const lines=[...html.matchAll(/class="frontier-line" points="([^"]+)"/g)].map(match=>match[1].split(' ').length);
 expect(lines).toEqual([3]);
 expect(html).not.toContain('<polygon');
});
test('a model being read comes forward with every level, and the rest stay as they were',()=>{
 const html=draw(true,'C-low');
 expect(points(html)).toEqual({'B-low':'lead','A-high':'lead','B-high':'lead','A-low':'back','C-low':'focus','C-high':'focus'});
 expect(others(html,'variant-link').sort()).toEqual(['back','back','focus']);
});
test('with the line off every mark keeps its full color',()=>{
 const html=draw(false);
 expect(new Set(Object.values(points(html)))).toEqual(new Set(['plain']));
 expect(html).not.toContain('frontier-line');
 expect(html).not.toContain('Pareto line');
});
test('the time chart draws the same line and says what it means in time',()=>{
 const html=draw(true,null,'task-time');
 expect(points(html)).toEqual(points(draw(true)));
 expect(html).toContain('no other model shown scores at least as high in less time, or higher in the same time');
});
