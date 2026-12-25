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
test('a one-color lab mark is recolored by a filter in the same SVG, since WebKit skips CSS filter functions there',()=>{
 const rows=[level('Claude Opus','low',1,40),level('Claude Opus','high',3,50)].map(model=>({...model,provider:'Anthropic'}));
 const html=renderToStaticMarkup(<ComparisonChart labels endpointLane activeId={null} onPreview={()=>{}} onPin={()=>{}} svgRef={{current:null}}
  series={buildCompareSeries({models:rows,observations:[]},{...parseCompareState(new URLSearchParams('chart=task-cost'),rows),modelIds:rows.map(model=>model.id)})}/>);
 const lane=html.slice(html.indexOf('class="plot-lane '),html.indexOf('</svg>',html.lastIndexOf('<image')));
 const marks=[...lane.matchAll(/<image[^>]*>/g)].map(match=>match[0]);
 expect(marks.length).toBeGreaterThan(0);
 for(const mark of marks){expect(mark).not.toContain('is-mono');expect(lane).toContain(`<filter id="${mark.match(/filter="url\(#([^)]+)\)"/)![1]}"`);}
});
test('on a tied score the cheaper level stands for the model on the time chart too, even when it is the slower one',()=>{
 const tied=[{...level('A','high',3,50),aaTaskSeconds:900},{...level('A','xhigh',5,50),aaTaskSeconds:300}];
 const html=renderToStaticMarkup(<ComparisonChart labels endpointLane activeId={null} onPreview={()=>{}} onPin={()=>{}} svgRef={{current:null}}
  series={buildCompareSeries({models:tied,observations:[]},{...parseCompareState(new URLSearchParams('chart=task-time'),tied),modelIds:tied.map(model=>model.id)})}/>);
 expect([...html.matchAll(/aria-label="([^"]+) endpoint"/g)].map(match=>match[1])).toEqual(expect.arrayContaining(['A, High']));
 expect(html).not.toContain('A, Extra high endpoint');
});
test('the key under the plot holds what a picture of the chart draws from it: both heads, and a name, score, level and value for every model',()=>{
 const html=draw(false),key=html.slice(html.indexOf('class="family-key"'));
 expect(key).toMatch(/data-score="[^"]+" data-value="[^"]+"/);
 const rows=[...key.matchAll(/<i style="background:[^"]+"><\/i><span>([^<]+)<\/span><b>([^<]+)<svg class="level-bars".*?<small>([^<]+)<\/small>/g)].map(match=>match.slice(1));
 expect(rows).toEqual([['B','60','$9.00'],['C','55','$10.00'],['A','50','$3.00']]);
});
