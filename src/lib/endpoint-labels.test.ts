import {expect,test} from 'bun:test';
import {endpointLabels} from './endpoint-labels';
const p=(id:string,group:string,cy:number,cx=500)=>({id,group,label:id,cx,cy});
test('invalid coordinates are excluded',()=>{
 expect(endpointLabels([p('bad','x',Number.NaN),p('ok','y',20)],{top:0,bottom:100}).map(row=>row.id)).toEqual(['ok']);
});
