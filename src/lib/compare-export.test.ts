import {expect,test} from 'bun:test';
import * as exporter from './compare-export';
test('CSV receipts include source, date and units and neutralize formula-like labels',()=>{
  const csv=exporter.seriesCsv?.([{label:'=WEBSERVICE("bad")',x:0,y:8,unit:'percent',
    reasoning:'unknown',receipt:{source:'Epoch AI',sourceUrl:'https://epoch.ai/benchmarks',observedAt:'2025-01-01',
    fetchedAt:'2026-10-02',indexVersion:null,conditions:{format:'diff'},snapshotId:'1'}}]);
  expect(csv).toContain('Source');
  expect(csv).toContain('2025-01-01');
  expect(csv).toContain('percent');
  expect(csv).toContain("'=WEBSERVICE");
});

test('bar exports omit plot positions and retain numeric negative values as numbers',()=>{
  const point={label:'A',x:0,y:-8,unit:'native',receipt:{source:'Epoch AI',sourceUrl:null,observedAt:null,fetchedAt:null,indexVersion:null,conditions:null,snapshotId:null}};
  const csv=exporter.seriesCsv([point],{includeX:false,xLabel:'Model',yLabel:'Score'});
  expect(csv.split('\r\n')[0]).not.toContain('"X"');
  expect(csv).toContain('"-8"');
  expect(csv).not.toContain("'"+'-8');
});

test('exports retain exact model, observation, series, and index identity',()=>{
  const receipt={source:'AA',sourceUrl:null,observedAt:null,fetchedAt:null,indexVersion:'v4',conditions:null,snapshotId:null};
  const csv=exporter.seriesCsv([
    {id:'a:input',modelId:'a',series:'input',label:'Same name',x:0,y:2,unit:'USD / 1M tokens',receipt},
    {id:'a:output',modelId:'a',series:'output',label:'Same name',x:0,y:2,unit:'USD / 1M tokens',receipt},
    {id:'b:input',modelId:'b',series:'input',label:'Same name',x:1,y:2,unit:'USD / 1M tokens',receipt},
  ],{includeX:false});
  expect(csv).toContain('"Model ID"');expect(csv).toContain('"Observation ID"');expect(csv).toContain('"Series"');
  expect(csv).toContain('"a:input"');expect(csv).toContain('"a:output"');expect(csv).toContain('"b:input"');expect(csv).toContain('"v4"');
});

test('exports identify the benchmark and distinguish retrieved dates from observation dates',()=>{
 const point={id:'run',modelId:'epoch:a',series:'observation',label:'A',x:0,y:8,unit:'percent',receipt:{source:'Epoch AI',sourceUrl:null,observedAt:null,fetchedAt:'2026-10-02T01:00:00Z',indexVersion:null,conditions:null,snapshotId:'1'}};
 const options={includeX:false,metricId:'epoch_aider',metricName:'Aider Polyglot'};
 const csv=exporter.seriesCsv([point],options);
 expect(csv).toContain('epoch_aider');expect(csv).toContain('Aider Polyglot');
 const caption=exporter.chartExportCaption?.([point],options.metricName);
 expect(caption).toContain('Aider Polyglot');expect(caption).toContain('retrieved 2026-10-02');expect(caption).not.toContain('observed 2026-10-02');
});

test('CSV and PNG caption state the axis scale and which records Log could not draw',()=>{
 const receipt={source:'AA',sourceUrl:null,observedAt:'2026-10-01',fetchedAt:null,indexVersion:'4.3',conditions:null,snapshotId:null};
 const points=[{id:'k2',modelId:'k2',label:'K2 Horizon 375B A23B',x:0,y:72,unit:'AA Index points',receipt},{id:'paid',modelId:'paid',label:'Paid',x:2,y:60,unit:'AA Index points',receipt}];
 const csv=exporter.seriesCsv(points,{includeX:true,xLabel:'USD / AA Index task',scale:'log',omittedIds:['k2']});
 const [header,k2,paid]=csv.trim().split('\r\n');
 expect(header).toContain('"Axis scale","Plotted on chart"');
 expect(k2).toContain('"log","No: zero or negative value cannot be drawn on Log"');
 expect(paid).toContain('"log","Yes"');
 const caption=exporter.chartExportCaption(points,'Cost per task',{scale:'log',axisLabel:'USD / AA Index task',omitted:[{id:'k2',modelId:'k2',label:'K2 Horizon 375B A23B',value:0,valueLabel:'0',sign:'zero'}]});
 expect(caption).toContain('Log scale (USD / AA Index task)');
 expect(caption).toContain('Not plotted on Log: K2 Horizon 375B A23B (0)');
 expect(exporter.chartExportCaption(points,'Cost per task',{scale:'linear',omitted:[]})).toContain('Linear scale');
});

test('PNG encoding rejects a failed browser encoder',async()=>{
 await expect(exporter.canvasPngBlob({toBlob:callback=>callback(null)})).rejects.toThrow('Image encoding failed');
});

test('the source line wraps to the chart width and the chart-only link keeps the comparison',async()=>{
 const {wrapCaption,chartOnlyUrl}=await import('./compare-export');
 const lines=wrapCaption('AI Stats · Cost per task · Log scale (USD / AA Index task) · Artificial Analysis · observed 2026-11-18',300);
 expect(lines.length).toBeGreaterThan(1);
 expect(lines.join(' ')).toBe('AI Stats · Cost per task · Log scale (USD / AA Index task) · Artificial Analysis · observed 2026-11-18');
 for(const line of lines)expect(line.length).toBeLessThanOrEqual(39);
 for(let width=200;width<900;width+=20)expect(wrapCaption('AI Stats · GPQA Diamond · Best score (across scorers) · percent · Linear scale (Score (%)) · Epoch AI · retrieved 2026-12-24',width).filter(part=>part.startsWith('·'))).toEqual([]);
 expect(chartOnlyUrl('https://aistats.example/explore?chart=task-cost&m=a%22b#x')).toBe('https://aistats.example/explore?chart=task-cost&m=a%22b&embed=1');
 expect(chartOnlyUrl('https://aistats.example/explore?embed=1&budget=2')).toBe('https://aistats.example/explore?embed=1&budget=2');
});

test('the CSV carries what the chart draws beside the score, in the last columns, and only when it is drawn',()=>{
 const receipt={source:'Epoch AI',sourceUrl:null,observedAt:null,fetchedAt:null,indexVersion:null,conditions:null,snapshotId:null};
 const points=[{id:'a',label:'A',x:0,y:70,unit:'percent',receipt,stderr:1.5,outputSpeed:90},{id:'b',label:'B',x:1,y:60,unit:'percent',receipt}];
 const [header,a,b]=exporter.seriesCsv(points,{sizedBySpeed:true}).split('\r\n');
 expect(header).toEndWith('"Snapshot","Standard error","Output tokens per second"');
 expect(a).toEndWith('"1.5","90"');expect(b).toEndWith('"",""');
 expect(exporter.seriesCsv([points[1]])).not.toContain('Standard error');
});

test('a level a source writes only in the name fills the Reasoning column, and an unstated one stays unknown',()=>{
 const receipt={source:'Epoch AI',sourceUrl:null,observedAt:null,fetchedAt:null,indexVersion:null,conditions:null,snapshotId:null};
 const reasoning=(label:string,stated?:string)=>exporter.seriesCsv([{label,x:0,y:1,unit:'percent',reasoning:stated,receipt}]).split('\r\n')[1].split(',')[7];
 expect([reasoning('GPT-6.2 Sol (max)','unknown'),reasoning('Gemini 4 Neon (extra high)'),reasoning('GPT-6.2 Sol'),reasoning('GPT-6.2 Sol (Max)','high')]).toEqual(['"max"','"xhigh"','"unknown"','"high"']);
});

test('a size Firefox leaves as calc() is worked out, so the lines a clip holds stay in the picture',()=>{
 expect(exporter.calcLength('calc(100% + 16px)',288)).toBe(304);
 expect(exporter.calcLength('calc(95.5% - 0.625px)',200)).toBeCloseTo(190.375);
 expect(exporter.calcLength('calc(min(97%, 100% + 44px) - 95%)',200)).toBeNull();
});

test('an error bar keeps its drawn place, since the frame around it is measured with its labels',()=>{
 const node=(clip:boolean)=>({closest:()=>clip?{}:null,ownerSVGElement:{getBoundingClientRect:()=>({width:226,height:300})},getBBox:()=>({x:138,y:0,width:0,height:0})}) as unknown as SVGGraphicsElement;
 expect(exporter.laidOut(node(false),'x','calc(79.7% - 0.625px)')).toBe(138);
 expect(exporter.laidOut(node(true),'height','calc(100% + 16px)')).toBe(316);
});

test('the key of a picture fits a phone in one column and keeps its parts apart',()=>{
 const rows=Array.from({length:7},()=>({score:'65',value:'6.7 min'})),heads={score:'Index',value:'Time'};
 const phone=exporter.keyLayout(rows,heads,358);
 expect([phone.columns,phone.perColumn]).toEqual([1,7]);
 expect(phone.value).toBe(358);
 expect(phone.value-phone.score).toBeGreaterThan(7*7.2);
 expect(phone.score-phone.level).toBeGreaterThan(5*7.2+17);
 expect(phone.nameWidth).toBeGreaterThan(200);
 const wide=exporter.keyLayout(rows,heads,1000);
 expect([wide.columns,wide.perColumn]).toEqual([3,3]);
 expect(wide.left(2)+wide.value).toBeCloseTo(1000);
});
