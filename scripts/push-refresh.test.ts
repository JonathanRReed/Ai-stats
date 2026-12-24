import {afterEach,expect,test} from 'bun:test';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const script=resolve(import.meta.dir,'push-refresh.sh');
const env={...process.env,GIT_AUTHOR_NAME:'t',GIT_AUTHOR_EMAIL:'t@example.com',GIT_COMMITTER_NAME:'t',GIT_COMMITTER_EMAIL:'t@example.com',GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'};
const folders:string[]=[];
afterEach(()=>{for(const folder of folders.splice(0))rmSync(folder,{recursive:true,force:true});});

const run=(cwd:string,...command:string[])=>{
 const done=Bun.spawnSync(command,{cwd,env,stdout:'pipe',stderr:'pipe'});
 return {code:done.exitCode,out:done.stdout.toString().trim()};
};
const git=(cwd:string,...args:string[])=>{const {code,out}=run(cwd,'git',...args);expect(code).toBe(0);return out;};
const save=(cwd:string,file:string,text:string,message:string)=>{writeFileSync(join(cwd,file),text);git(cwd,'add',file);git(cwd,'commit','-qm',message);};

/** A main branch, a refresh with one commit to push, and another person who can push first. */
function repositories(){
 const root=mkdtempSync(join(tmpdir(),'push-refresh-'));folders.push(root);
 const main=join(root,'main.git'),refresh=join(root,'refresh'),person=join(root,'person');
 git(root,'init','-q','--bare','-b','main',main);
 git(root,'clone','-q',main,person);git(person,'switch','-qc','main');
 for(const file of ['data.json','deals.json','code.ts'])writeFileSync(join(person,file),'old\n');
 git(person,'add','.');git(person,'commit','-qm','start');git(person,'push','-q','origin','main');
 git(root,'clone','-q',main,refresh);
 save(refresh,'data.json','refreshed\n','chore: refresh benchmark evidence');
 return {main,refresh,person};
}
const mainHas=(main:string,file:string)=>git(main,'show',`main:${file}`);

test('a refresh pushes its commit when main has not moved',()=>{
 const {main,refresh}=repositories();
 expect(run(refresh,'sh',script).code).toBe(0);
 expect(git(main,'rev-parse','main')).toBe(git(refresh,'rev-parse','HEAD'));
});

test('a merge during the refresh keeps both, even with other files changed in the working tree',()=>{
 const {main,refresh,person}=repositories();
 save(person,'code.ts','merged\n','a merge');git(person,'push','-q','origin','main');
 writeFileSync(join(refresh,'code.ts'),'left behind\n');
 expect(run(refresh,'sh',script).code).toBe(0);
 expect([mainHas(main,'data.json'),mainHas(main,'code.ts')]).toEqual(['refreshed','merged']);
 expect(git(main,'log','--format=%s','main').split('\n')).toEqual(['chore: refresh benchmark evidence','a merge','start']);
 expect(readFileSync(join(refresh,'code.ts'),'utf8')).toBe('left behind\n');
});

test('saved data that main changed too is never mixed or replaced',()=>{
 const {main,refresh,person}=repositories();
 save(person,'data.json','corrected\n','a correction');git(person,'push','-q','origin','main');
 const {code,out}=run(refresh,'sh',script);
 expect(code).toBe(1);
 expect(out).toContain('::error::main changed the same files during this refresh, so its results were not saved: data.json');
 expect(mainHas(main,'data.json')).toBe('corrected');
});

test('the refresh workflow pushes only through this script',()=>{
 const workflow=readFileSync(resolve(import.meta.dir,'../.github/workflows/refresh-benchmarks.yml'),'utf8');
 expect(workflow).toContain('sh scripts/push-refresh.sh');
 expect(workflow).not.toContain('git push');
});
