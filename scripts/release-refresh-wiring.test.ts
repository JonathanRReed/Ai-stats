import {expect,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('a press draws the new data out of sight first',()=>{
 const source=readFileSync('src/components/compare/CompareLive.tsx','utf8');
 expect(source).toContain('const refresh=async()');
 expect(source).not.toContain('setActive(pending)');
});
test('nothing sends the release to the database unless somebody starts it by hand',()=>{
 const steps=['refresh-benchmarks','publish-app-data'].flatMap(name=>readFileSync(`.github/workflows/${name}.yml`,'utf8').split(/\n {6}- /)).filter(step=>step.includes('publish-app-release.mjs'));
 expect(steps.map(step=>/--publish\b/.test(step))).toEqual([false,true]);
 expect(steps[0]).toContain('--dry-run');expect(steps[0]).not.toContain('SERVICE_ROLE');
 expect(steps[1]).toContain("github.event_name == 'workflow_dispatch'");
});
test('a run says whether it sent the release, and a check never reads as a sent one',()=>{
 const publisher=readFileSync('.github/workflows/publish-app-data.yml','utf8'),refresh=readFileSync('.github/workflows/refresh-benchmarks.yml','utf8');
 expect(publisher).toContain("run-name: ${{ github.event_name == 'workflow_dispatch' && 'Send app data to the database' || 'Check app data (sends nothing)' }}");
 expect(publisher).toContain('id: send');expect(publisher).toContain('SEND: ${{ steps.send.outcome }}');
 // The step's own lines. BUN stands in for the release check.
 const folder=mkdtempSync(join(tmpdir(),'said-')),summary=join(folder,'summary');
 const run=(source:string,name:string,env:Record<string,string>)=>{
  const lines=source.split('- name: '+name)[1].split(/^ {6}- /m)[0].split('run: |\n')[1].replace(/^ {10}/gm,'');
  writeFileSync(summary,'');
  const {status,stdout}=spawnSync('bash',['-e','-c',lines.replace(/^bun /m,'"$BUN" ')],{encoding:'utf8',env:{PATH:process.env.PATH,BUN:'true',GITHUB_STEP_SUMMARY:summary,...env}});
  return [status,stdout,readFileSync(summary,'utf8')];
 };
 const said=(text:string)=>[0,`::notice::${text}\n`,text+'\n'],last='Say whether anything was sent',check='Check the app release without publishing it';
 for(const SEND of ['skipped',''])expect(run(publisher,last,{SEND,COMMIT:'abc'})).toEqual(said('Checked only. Nothing was sent to the database.'));
 expect(run(publisher,last,{SEND:'success',COMMIT:'abc'})).toEqual(said('Sent by hand. The database now holds the app release of commit abc.'));
 expect(run(refresh,check,{})).toEqual(said('App release: checked only. It was not sent to the database.'));
 expect(run(refresh,check,{BUN:'false'})).toEqual([1,'','']);
 rmSync(folder,{recursive:true});
});
test('publication is restricted to verified main pushes and keeps secrets out of builds',()=>{
 const source=readFileSync('.github/workflows/publish-app-data.yml','utf8');
 expect(source).toContain("github.event.workflow_run.event == 'push'");
 expect(source).toContain('github.event.workflow_run.head_repository.full_name == github.repository');
 expect(source).toContain("github.event.workflow_run.conclusion == 'success'");
 const build=source.split('- name: Build and validate public release artifacts')[1].split('- name: Publish validated app data')[0];
 expect(build).not.toContain('SERVICE_ROLE');
 expect(source).toContain('persist-credentials: false');
});
