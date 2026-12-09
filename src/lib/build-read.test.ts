import { expect, test } from 'bun:test';
import { memoizeBuildRead } from './build-read';

test('build readers retry missing and failed loads, then share a pending read', async () => {
  const previous = process.env.PROD;
  process.env.PROD = 'true';
  try {
    let calls = 0;
    const read = memoizeBuildRead(async () => {
      calls += 1;
      if (calls === 1) return null;
      if (calls === 2) throw new Error('temporary failure');
      return ['recovered'];
    });

    expect(await read()).toBeNull();
    expect(await read().catch((error: Error) => error.message)).toBe('temporary failure');
    const pending = read();
    expect(read()).toBe(pending);
    expect(await pending).toEqual(['recovered']);
    expect(read()).toBe(pending);
    expect(calls).toBe(3);
  } finally {
    if (previous === undefined) delete process.env.PROD;
    else process.env.PROD = previous;
  }
});
