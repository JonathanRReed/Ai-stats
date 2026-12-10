import {expect,test} from 'bun:test';
import {setLeaderboardCompareAction} from './leaderboard-panels';

test('leaderboard compare action disables on empty results and restores the exact URL when results return',()=>{
 const attrs=new Map<string,string>();
 const link={setAttribute:(name:string,value:string)=>attrs.set(name,value),removeAttribute:(name:string)=>attrs.delete(name)};
 setLeaderboardCompareAction(link,'/explore?metric=mmlu_pro&m=opus-low');
 expect(attrs.get('href')).toBe('/explore?metric=mmlu_pro&m=opus-low');
 expect(attrs.get('rel')).toBe('nofollow');
 expect(attrs.has('aria-disabled')).toBe(false);
 setLeaderboardCompareAction(link,null);
 expect(attrs.has('href')).toBe(false);expect(attrs.get('aria-disabled')).toBe('true');expect(attrs.get('tabindex')).toBe('-1');
 setLeaderboardCompareAction(link,'/explore?metric=mmlu_pro&m=opus-low');
 expect(attrs.get('href')).toBe('/explore?metric=mmlu_pro&m=opus-low');expect(attrs.has('tabindex')).toBe(false);
 setLeaderboardCompareAction(link,'/explore');
 expect(attrs.has('rel')).toBe(false);
});
