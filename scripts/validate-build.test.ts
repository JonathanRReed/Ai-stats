import { describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateComparisonBuild, validateDataFiles } from './validate-build.mjs';

const populated = () => ({
  validModels: [
    { id: 'a', name: 'Measured A', aa_intelligence_index: 0 },
    { id: 'b', name: 'Measured B', aa_intelligence_index: 72 },
  ],
  defaultModelIds: ['a', 'b'],
  availableBenchmarks: { simplebench: 'SimpleBench' },
});

describe('release data gate', () => {
  test('accepts measured data, including genuine zero scores', () => {
    expect(validateComparisonBuild(populated())).toEqual({ models: 2, defaults: 2, benchmarks: 1 });
  });
  test('blocks empty or malformed model builds', () => {
    for (const value of [null, {}, { validModels: [] }]) {
      expect(() => validateComparisonBuild(value)).toThrow('comparisons are empty');
    }
  });
  test('blocks broken identities and default selections', () => {
    const data = populated();
    expect(() => validateComparisonBuild({ ...data, defaultModelIds: ['a', 'missing'] })).toThrow('measured intelligence evidence');
    expect(() => validateComparisonBuild({ ...data, defaultModelIds: ['a', 'a'] })).toThrow('incomplete');
    expect(() => validateComparisonBuild({ ...data, validModels: [data.validModels[0], data.validModels[0]] })).toThrow('duplicate');
    expect(() => validateComparisonBuild({ ...data, validModels: [{ id: 'a', name: '' }, data.validModels[1]] })).toThrow('identity');
  });
  test('blocks missing or illustrative default evidence and empty benchmark lists', () => {
    const data = populated();
    expect(() => validateComparisonBuild({ ...data, validModels: [{ ...data.validModels[0], aa_intelligence_index: null }, data.validModels[1]] })).toThrow('measured intelligence evidence');
    expect(() => validateComparisonBuild({ ...data, validModels: [{ ...data.validModels[0], isIllustrativeFallback: true }, data.validModels[1]] })).toThrow('measured intelligence evidence');
    expect(() => validateComparisonBuild({ ...data, availableBenchmarks: [] })).toThrow('no named benchmark');
    expect(() => validateComparisonBuild({ ...data, availableBenchmarks: {} })).toThrow('no named benchmark');
    expect(() => validateComparisonBuild({ ...data, availableBenchmarks: { simplebench: '' } })).toThrow('no named benchmark');
  });
});

test('a measured intelligence default does not require an unrelated coding score',()=>{
 const data=populated();expect(()=>validateComparisonBuild({...data,validModels:data.validModels.map(model=>({...model,aa_coding_index:null}))})).not.toThrow();
});

test('blocks an error saved as a data file, a file that shrank and a folder that emptied', async () => {
  const site = await mkdtemp(join(tmpdir(), 'build-check-')), sizes = { 'api/models.json': 20 }, folders = { 'api/models': 2 };
  const check = () => validateDataFiles(site, sizes, folders);
  await mkdir(join(site, 'api/models'), { recursive: true });
  for (const name of ['a', 'b']) await writeFile(join(site, 'api/models', name + '.json'), '{"id":1}');
  await writeFile(join(site, 'api/models.json'), JSON.stringify([{ name: 'Measured A' }]));
  expect(await check()).toEqual({ dataFiles: 3, sizes: 1, folders: 1 });
  // What the live site served on December 24, 2026.
  await writeFile(join(site, 'api/models.json'), JSON.stringify({ error: 'Failed to fetch models' }));
  await expect(check()).rejects.toThrow('api/models.json holds an error');
  await writeFile(join(site, 'api/models.json'), '[]');
  await expect(check()).rejects.toThrow('is 2 bytes; at least 20');
  await writeFile(join(site, 'api/models.json'), JSON.stringify([{ name: 'Measured A' }]));
  await expect(validateDataFiles(site, sizes, { 'api/models': 3 })).rejects.toThrow('holds 2 files; at least 3');
});
