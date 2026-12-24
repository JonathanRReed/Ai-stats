import {expect,test} from 'bun:test';
import {LEVEL_ROWS,levelList,levelPicks,type LevelRow} from './levels';
import {levelTags,withLevels} from './max-reasoning';
import {modelDisplayFacets} from './model-name';
import {recentModelReleases,releaseFamily,releaseOrder,type ReleaseCandidate} from './recent-models';

const row=(id:string,releaseDate:string|null,family=id,score:number|null=10,provider='Lab'):ReleaseCandidate=>({id,name:id,family,provider,releaseDate,current:true,score});

test('actual release dates order models and collapse reasoning variants by family',()=>{
 const result=recentModelReleases([row('older','2026-09-01'),row('new-low','2026-10-12','New',10),row('new-max','2026-10-12','New',20),row('middle','2026-10-07')],'2026-10-14');
 expect(result.map(model=>model.id)).toEqual(['new-max','middle','older']);
});

test('missing, invalid, future, unverified, and retired releases are excluded',()=>{
 expect(recentModelReleases([row('missing',null),row('invalid','2026-02-30'),row('future','2026-11-01'),{...row('unverified','2026-10-13'),current:null},{...row('retired','2026-10-13'),current:false}],'2026-10-14')).toEqual([]);
});

test('provider-scoped family identity keeps independent releases and measured zero scores',()=>{
 const model=row('a','2026-10-12','Model',0);
 expect(recentModelReleases([model,{...model,id:'b',provider:'Other'}],'2026-10-14').map(item=>item.score)).toEqual([0,0]);
});

test('the rows on the page show the cheaper of the tied levels still on, for every choice of levels',()=>{
 // Five models of one day whose levels often tie: the score has two values and the cost runs against the level.
 const names=['Non-reasoning','Low','Medium','High','Xhigh','Max','Persistent',''];
 const models=['A','B','C','D','E'].flatMap((family,at)=>names.filter((_,level)=>(level*3+at)%4).map((level,index):ReleaseCandidate=>({id:`${family}-${level}`,name:level?`${family} (${level})`:family,family,provider:'Lab',releaseDate:at<3?'2026-10-12':'2026-10-10',current:true,score:50+(index+at)%2,taskCost:index===3?null:9-index})));
 const read=(model:ReleaseCandidate)=>({model:model.family,level:modelDisplayFacets(model.name??'').reasoning??null});
 const tags=levelTags(models,read),tag=(model:ReleaseCandidate)=>tags.get(model)!,ordered=releaseOrder(models,'2026-10-14'),picks=levelPicks(ordered,tag,releaseFamily,3);
 for(let bits=0;bits<2**LEVEL_ROWS.length;bits++){
  const off=new Set<LevelRow>(LEVEL_ROWS.filter((_,index)=>bits&(1<<index)));
  expect(levelList(picks,tag,releaseFamily,3,off).map(({id})=>id)).toEqual(recentModelReleases(withLevels(models,read,off),'2026-10-14',3).map(({id})=>id));
 }
 const tied=[{...models[0],id:'dear',name:'Z (High)',family:'Z',score:60,taskCost:4},{...models[0],id:'cheap',name:'Z (Medium)',family:'Z',score:60,taskCost:2},{...models[0],id:'mid',name:'Z (Low)',family:'Z',score:60,taskCost:3}];
 const shown=(...off:LevelRow[])=>recentModelReleases(withLevels(tied,read,new Set(off)),'2026-10-14').map(({id})=>id);
 expect([shown(),shown('medium'),shown('medium','low')]).toEqual([['cheap'],['mid'],['dear']]);
});
