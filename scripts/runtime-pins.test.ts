import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const rootFile = (name: string) => readFile(new URL('../' + name, import.meta.url), 'utf8');

test('every Bun workflow uses the package pin and the shared Node version file', async () => {
  const bun = pkg.packageManager.replace(/^bun@/, '');
  expect(pkg.packageManager).toMatch(/^bun@\d+\.\d+\.\d+$/);
  expect(pkg.engines.bun).toBe(`>=${bun}`);
  for (const name of ['verify', 'refresh-benchmarks', 'publish-app-data']) {
    const workflow = await rootFile(`.github/workflows/${name}.yml`);
    expect(workflow).toContain(`bun-version: '${bun}'`);
    expect(workflow).toContain('node-version-file: .node-version');
    expect(workflow).toMatch(/uses: actions\/setup-node@[a-f0-9]{40}/);
  }
});
