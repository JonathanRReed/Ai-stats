import { expect, mock, test } from 'bun:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Capture the drawer's listeners without mounting a browser DOM.
const effects: React.EffectCallback[] = [];
const useEffect = (effect: React.EffectCallback) => effects.push(effect);
mock.module('react', () => ({ ...React, default: { ...React, useEffect }, useEffect }));
const { default: ModelDrawer } = await import('./ModelDrawer');

test('the open drawer respects changes to Reduce Motion without remounting', () => {
  let reduce = false;
  const style = { overflow: '' };
  const page = Object.assign(new EventTarget(), {
    matchMedia: () => ({ matches: reduce }),
    setTimeout: mock(() => 1),
  });
  const frame = mock((run: FrameRequestCallback) => { run(0); return 1; });
  const globals = {
    window: page,
    document: Object.assign(new EventTarget(), { body: { style } }),
    HTMLElement: class {},
    requestAnimationFrame: frame,
    cancelAnimationFrame: () => {},
  };
  const before: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);

  renderToStaticMarkup(React.createElement(ModelDrawer));
  const cleanup = effects.map(effect => effect());
  try {
    page.dispatchEvent(new CustomEvent('open-model-drawer', { detail: { id: 'example' } }));
    expect(style.overflow).toBe('hidden');
    expect(frame).toHaveBeenCalled();
    frame.mockClear();
    reduce = true;
    page.dispatchEvent(new Event('close-model-drawer'));
    expect(style.overflow).toBe('');
    expect(page.setTimeout).not.toHaveBeenCalled();

    page.dispatchEvent(new CustomEvent('model-drawer-error', { detail: { id: 'example' } }));
    expect(style.overflow).toBe('hidden');
    expect(frame).not.toHaveBeenCalled();
    reduce = false;
    page.dispatchEvent(new Event('close-model-drawer'));
    expect(page.setTimeout).toHaveBeenCalledTimes(1);
  } finally {
    for (const dispose of cleanup) dispose?.();
    for (const key of Object.keys(globals)) {
      if (before[key]) Object.defineProperty(globalThis, key, before[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
