import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {PUBLISHER_NAMES} from '../src/lib/publisher-evidence';
test('README and llms.txt name the direct benchmark publishers', () => {
 for (const path of ['README.md', 'public/llms.txt']) {
  const line = readFileSync(path, 'utf8').split('\n').find(line => line.includes('LiveBench'));
  for (const name of Object.values(PUBLISHER_NAMES)) expect(line).toContain(name);
 }
});
