import {expect,test} from 'bun:test';
import {buildRangeRows,hasRange,reasoningInitial} from './range-rows';
import type {SeriesPoint} from './compare-series';

const point=(id:string,family:string,provider:string,reasoning:string,x:number,y=50):SeriesPoint=>({id,modelId:id,label:`${family} (${reasoning})`,family,reasoning,series:'main',
 source:'aa',provider,x,y,unit:'points',cohortKey:null,receipt:{} as SeriesPoint['receipt']});

test('levels group by lab and family, run in ascending effort, and the bar spans the cheapest to the dearest',()=>{
 const rows=buildRangeRows([point('a-max','Alpha','Lab','max',4),point('a-low','Alpha','Lab','low',0.4),point('a-high','Alpha','Lab','high',2.07)]);
 expect(rows).toHaveLength(1);
 expect(rows[0].levels.map(level=>level.id)).toEqual(['a-low','a-high','a-max']);
 expect(rows[0].levels.map(level=>level.initial)).toEqual(['L','H','Mx']);
 expect([rows[0].min,rows[0].max,rows[0].single]).toEqual([0.4,4,false]);
});
test('the bar follows cost even when a higher level costs less',()=>{
 const [row]=buildRangeRows([point('b-low','Beta','Lab','low',3),point('b-high','Beta','Lab','high',1)]);
 expect([row.min,row.max]).toEqual([1,3]);
 expect(row.levels.map(level=>level.id)).toEqual(['b-low','b-high']);
});
test('rows run cheapest first, and a family with one level is a single tick, not a zero-length bar',()=>{
 const rows=buildRangeRows([point('c-low','Cheap','Lab','low',0.1),point('c-high','Cheap','Lab','high',0.9),point('s','Solo','Other','unknown',0.05),point('a-low','Alpha','Lab','low',0.4),point('a-max','Alpha','Lab','max',4)]);
 expect(rows.map(row=>row.family)).toEqual(['Solo','Cheap','Alpha']);
 expect(rows[0]).toMatchObject({single:true,min:0.05,max:0.05});
 expect(hasRange(rows)).toBe(true);
 expect(hasRange(rows.filter(row=>row.single))).toBe(false);
});
test('a family name shared by two labs gets the lab added, and a level with no cost is left out',()=>{
 const rows=buildRangeRows([point('x1','Nova','Lab A','low',1),point('x2','Nova','Lab A','high',2),point('y1','Nova','Lab B','low',3),point('y2','Nova','Lab B','high',Number.NaN)]);
 expect(rows.map(row=>row.label).sort()).toEqual(['Nova · Lab A','Nova · Lab B']);
 expect(rows.find(row=>row.provider==='Lab B')?.levels.map(level=>level.id)).toEqual(['y1']);
});
test('reasoning initials carry the plan letters and an unrecorded level is marked, not guessed',()=>{
 expect(['none','low','medium','high','xhigh','max','unknown',undefined].map(reasoningInitial)).toEqual(['N','L','M','H','X','Mx','?','?']);
});

test('a family measured under two index versions gets one row per version, each named',()=>{
 const versioned=(id:string,reasoning:string,x:number,version:string):SeriesPoint=>({...point(id,'Alpha','Lab',reasoning,x),cohortKey:version+':v3',receipt:{indexVersion:version} as SeriesPoint['receipt']});
 const rows=buildRangeRows([versioned('old-high','high',1,'4.3'),versioned('new-high','high',4,'5'),versioned('new-low','low',2,'5')]);
 expect(rows.map(row=>[row.label,row.min,row.max,row.single])).toEqual([['Alpha · Index 4.3',1,1,true],['Alpha · Index 5',2,4,false]]);
});
