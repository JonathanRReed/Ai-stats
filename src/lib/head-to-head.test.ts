import {expect,test} from 'bun:test';
import type {ExplorerModel} from './compare-series';
import {
 assignFamilySlugs,buildH2HChart,buildH2HFamilies,compareHrefFor,createMatchupLookup,latestIndexVersion,
 benchmarkScore,keptMatchups,levelRows,matchupsFor,selectMatchups,sharedBenchmarks,strongestRecord,
} from './head-to-head';
import {compareHrefForFamilies} from './head-to-head-search';
import {parseCompareState} from './compare-state';

let n=0;
const rec=(family:string,provider:string,reasoning:string,intelligence:number|null,extra:Partial<ExplorerModel>={}):ExplorerModel=>({
 id:`id-${++n}`,name:reasoning==='unknown'?family:`${family} (${reasoning})`,family,provider,reasoning,source:'aa',sourceModelId:`id-${n}`,
 current:true,intelligence,indexVersion:'5',aaTaskCost:1,priceBlended:2,...extra,
});

test('families group current AA records and rank by their highest Index on the newest version', () => {
 const families=buildH2HFamilies([
  rec('Alpha','LabA','low',30),rec('Alpha','LabA','high',50),
  rec('Beta','LabB','high',55,{indexVersion:'4'}),rec('Beta','LabB','low',20),
  rec('Gamma','LabC','high',null),
  rec('Old','LabC','high',90,{current:false}),
  {...rec('Epoch','LabD','unknown',99),source:'epoch'},
 ]);
 expect(families.map(f=>[f.name,f.topIndex,f.rank])).toEqual([['Alpha',50,1],['Beta',20,2],['Gamma',null,null]]);
 expect(families[0].records.map(r=>r.reasoning)).toEqual(['low','high']);
 expect(latestIndexVersion([rec('A','L','x',1,{indexVersion:'10'}),rec('B','L','x',1,{indexVersion:'9'})])).toBe('10');
});

test('colliding family slugs are disambiguated deterministically', () => {
 const slugs=assignFamilySlugs([
  {key:'k1',name:'Nova',provider:'Lab One'},{key:'k2',name:'Nova',provider:'Lab Two'},
  {key:'k3',name:'Command A+',provider:'Cohere'},{key:'k4',name:'Command A',provider:'Cohere'},
  {key:'k5',name:'Solo',provider:'X'},
 ]);
 expect(slugs.get('k1')).toBe('nova-lab-one');
 expect(slugs.get('k2')).toBe('nova-lab-two');
 expect(slugs.get('k4')).toBe('command-a');
 expect(slugs.get('k3')).toBe('command-a-plus');
 expect(slugs.get('k5')).toBe('solo');
 // Same result whatever the input order.
 const reversed=assignFamilySlugs([
  {key:'k5',name:'Solo',provider:'X'},{key:'k4',name:'Command A',provider:'Cohere'},{key:'k3',name:'Command A+',provider:'Cohere'},
  {key:'k2',name:'Nova',provider:'Lab Two'},{key:'k1',name:'Nova',provider:'Lab One'},
 ]);
 expect([...reversed].sort()).toEqual([...slugs].sort());
 // Identical names in one lab fall back to numeric suffixes in key order.
 const twins=assignFamilySlugs([{key:'b',name:'Twin',provider:'L'},{key:'a',name:'Twin',provider:'L'}]);
 expect([twins.get('a'),twins.get('b')]).toEqual(['twin','twin-2']);
});

test('pair selection: all top pairs plus same-lab pairs in the wider pool, slugs sorted in the path', () => {
 const records=[
  rec('Zeta','LabA','high',90),rec('Alpha','LabB','high',80),rec('Mu','LabA','high',70),
  rec('Nu','LabC','high',60),rec('Xi','LabA','high',50),rec('Omicron','LabD','high',40),rec('NoIndex','LabA','high',null),
 ];
 const families=buildH2HFamilies(records);
 const matchups=selectMatchups(families,3,5);
 const paths=matchups.map(m=>m.path).sort();
 expect(paths).toEqual([
  '/compare/alpha-vs-mu','/compare/alpha-vs-zeta','/compare/mu-vs-xi','/compare/mu-vs-zeta','/compare/xi-vs-zeta',
 ]);
 const zetaMu=matchups.find(m=>m.path==='/compare/mu-vs-zeta')!;
 expect(zetaMu.a.slug).toBe('mu');expect(zetaMu.reason).toBe('top-and-lab');
 expect(matchups.find(m=>m.path==='/compare/xi-vs-zeta')!.reason).toBe('lab');
 expect(new Set(paths).size).toBe(paths.length);
 const lookup=createMatchupLookup(matchups);
 expect(lookup.has('zeta','mu')).toBe(true);
 expect(lookup.has('mu','zeta')).toBe(true);
 expect(lookup.has('nu','zeta')).toBe(false);
 expect(lookup.has('mu','mu')).toBe(false);
 expect(matchupsFor('zeta',matchups,families,'/compare/mu-vs-zeta').map(m=>m.opponent.slug)).toEqual(['alpha','xi']);
});

test('a published pair keeps its page after the ranking moves on, while both models are in the data', () => {
 const families=buildH2HFamilies([
  rec('New','LabA','high',90),rec('Zeta','LabB','high',80),rec('Alpha','LabC','high',70),rec('Unscored','LabD','high',null),
 ]);
 const selected=selectMatchups(families,2,2);
 expect(selected.map(m=>m.path)).toEqual(['/compare/new-vs-zeta']);
 const kept=keptMatchups([['alpha','zeta'],['alpha','gone'],['new','zeta'],['alpha','unscored']],families,selected);
 expect(kept).toEqual([
  {path:'/compare/alpha-vs-zeta',a:{slug:'alpha',name:'Alpha',provider:'LabC'},b:{slug:'zeta',name:'Zeta',provider:'LabB'},reason:'kept'},
  {path:'/compare/alpha-vs-unscored',a:{slug:'alpha',name:'Alpha',provider:'LabC'},b:{slug:'unscored',name:'Unscored',provider:'LabD'},reason:'kept'},
 ]);
});

test('levels list every record once, both families together at a shared level', () => {
 const a=[rec('A','L','low',10),rec('A','L','high',30),rec('A','L','max',40),rec('A','L','max',null,{name:'A (Special, max)'})];
 const b=[rec('B','M','high',35),rec('B','M','max',45),rec('B','M','none',5),rec('B','M','unknown',7)];
 const groups=levelRows(a,b);
 expect(groups.map(group=>[group.level,group.rows.map(row=>`${row.side}${row.record.intelligence}`)])).toEqual([
  ['none',['b5']],['low',['a10']],['high',['a30','b35']],['max',['a40','anull','b45']],['unknown',['b7']],
 ]);
 expect(groups.flatMap(group=>group.rows)).toHaveLength(a.length+b.length);
});

test('unrecorded levels never share a group', () => {
 expect(levelRows([rec('A','L','unknown',10)],[rec('B','M','unknown',12)]).map(group=>group.rows.length)).toEqual([1,1]);
});

test('of two levels that share the top Index, the one with a recorded cost is shown', () => {
 const max=rec('Astra','LabA','max',61,{aaTaskCost:null}),persistent=rec('Astra','LabA','persistent',61,{aaTaskCost:30});
 const [family,...rest]=buildH2HFamilies([persistent,max]);
 expect(rest).toEqual([]);
 expect(family.records).toEqual([max,persistent]);
 expect(strongestRecord([persistent,max])?.id).toBe(persistent.id);
 const unpriced=rec('Astra','LabA','persistent',61,{aaTaskCost:null});
 expect(strongestRecord([unpriced,max])?.id).toBe(max.id);
});

test('strongest record is the highest Index, ties going to the lower task cost', () => {
 const x=rec('A','L','high',50,{aaTaskCost:5}),y=rec('A','L','max',50,{aaTaskCost:3}),z=rec('A','L','low',null),twin=rec('A','L','high',50,{aaTaskCost:4});
 expect(strongestRecord([x,y,z])?.id).toBe(y.id);
 expect(strongestRecord([x,z,twin])?.id).toBe(twin.id);
 expect(strongestRecord([z])).toBeNull();
});

test('chart uses blended price for both when one family has only that, and leaves out what has no place', () => {
 const a={name:'A',records:[rec('A','L','high',50,{aaTaskCost:2}),rec('A','L','low',30,{aaTaskCost:null}),rec('A','L','none',null)]};
 const b={name:'B',records:[rec('B','M','high',40,{aaTaskCost:0})]};
 const blended=buildH2HChart(a,b);
 expect(blended.axis).toBe('blended-price');
 expect(blended.points).toHaveLength(3);
 const c={name:'C',records:[rec('C','M','high',45,{aaTaskCost:4}),rec('C','M','low',20,{aaTaskCost:0})]};
 const task=buildH2HChart(a,c);
 expect(task.axis).toBe('task-cost');
 expect(task.points.map(p=>[p.side,p.x])).toEqual([['a',2],['b',4]]);
 expect(task.levels).toEqual([]);
});

test('a family with no cost and no price is a level line, and the other keeps cost per task', () => {
 const a={name:'A',records:[rec('A','L','high',50),rec('A','L','low',30)]};
 const bare={name:'B',records:[rec('B','M','max',46,{aaTaskCost:null,priceBlended:null}),rec('B','M','low',20,{aaTaskCost:null,priceBlended:null})]};
 const chart=buildH2HChart(a,bare);
 expect(chart.axis).toBe('task-cost');
 expect(chart.points.every(point=>point.side==='a')).toBe(true);
 expect(chart.levels).toEqual([{side:'b',y:46}]);
 const unscored={name:'C',records:[rec('C','M','max',null,{aaTaskCost:null,priceBlended:null})]};
 expect(buildH2HChart(a,unscored).levels).toEqual([]);
});

test('benchmarks appear only when both families have a score, each on its own scale', () => {
 const a=rec('A','L','high',50,{metrics:{aa_intelligence_index:50,gpqa:0.81,hle:0.2,aa_coding_index:40}});
 const b=rec('B','M','high',48,{metrics:{aa_intelligence_index:48,gpqa:0.78,hle:null,aa_coding_index:44.5}});
 const rows=sharedBenchmarks([a,rec('A','L','low',null)],[b]);
 expect(rows.map(r=>[r.key,r.scale])).toEqual([['aa_coding_index','points'],['gpqa','percent']]);
 expect(rows.map(row=>[benchmarkScore(a,row),benchmarkScore(b,row)])).toEqual([[40,44.5],[81,78]]);
 expect(benchmarkScore(rec('A','L','low',null),rows[1])).toBeNull();
});

test('compare links select both families and round-trip through the compare state parser', () => {
 const href=compareHrefFor(['x','y','z']);
 const params=new URLSearchParams(href.split('?')[1]);
 expect(params.get('chart')).toBe('task-cost');
 expect(params.getAll('m')).toEqual(['x','y','z']);
 const state=parseCompareState(params,[{id:'x'},{id:'y'},{id:'z'}]);
 expect(state.modelIds).toEqual(['x','y','z']);
 expect(state.scale).toBe('log');
 // The palette's import-free builder produces the same link.
 expect(compareHrefForFamilies({s:'a',n:'A',p:'L',r:1,ids:['x','y']},{s:'b',n:'B',p:'M',r:2,ids:['z']})).toBe(href);
});
