import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
test('failed app cache publication still saves verified snapshots and reports failure',()=>{
 const source=readFileSync('.github/workflows/refresh-benchmarks.yml','utf8');
 const publish=source.split('- name: Publish validated app data independently of deployment')[1].split('- name: Publish only the verified public snapshots')[0];
 expect(publish).toContain('id: app_release');
 expect(publish).toContain('continue-on-error: true');
 expect(source).toContain("always() && steps.app_release.outcome == 'failure'");
 expect(source.indexOf('- name: Report app release failure')).toBeGreaterThan(source.indexOf('git push origin HEAD:main'));
});
test('a dependency advisory warns during a data refresh and blocks only the Verify workflow',()=>{
 const refresh=readFileSync('.github/workflows/refresh-benchmarks.yml','utf8');
 const audit=refresh.split('- name: Audit dependencies')[1].split('- name: Report a dependency advisory')[0];
 expect(audit).toContain('continue-on-error: true');
 expect(refresh.split('bun run audit')).toHaveLength(2);
 const verify=readFileSync('.github/workflows/verify.yml','utf8').split('- name: Audit dependencies')[1];
 expect(verify).toContain('bun run audit');
 expect(verify).not.toContain('continue-on-error');
});
