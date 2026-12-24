/**
 * A chart or game is on screen before its script runs, and a tap in between used to do nothing. This keeps the first
 * tap on each button and presses it again once the script is there. Links, menus and fields work without a script, so
 * they are left alone. So is the Max button: MAX_BOOT answers it at once, and a second press would undo that.
 * Two drawings stand in for a chart, with the same buttons: .max-still for a visitor who keeps Max on, and .first-press
 * after a press on an axis or a scale. The tap waits until the chart has taken over from them.
 */
export function keepEarlyTaps(): void {
  const kept = new Map<Element, Array<() => Element | undefined>>(), pressed = new WeakSet<Element>();
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button:not(.max-toggle),[role="button"]') : null;
    const still = button?.closest('.max-still,.first-press');
    const island = still ? still.parentElement!.querySelector('astro-island') : button?.closest('astro-island,[data-usage-live]');
    if (!button || !island?.hasAttribute('ssr')) return;
    const same = () => [...island.querySelectorAll(button.tagName)].find((other) => other.textContent === button.textContent
      && ['class', 'data-point'].every((name) => other.getAttribute(name) === button.getAttribute(name)));
    // A second impatient tap would undo the first, also when a ready drawing took the first one's place in between.
    const own = still ? same() ?? button : button;
    if (pressed.has(own)) return;
    pressed.add(own);
    const taps = kept.get(island) ?? [];
    taps.push(still ? same : () => button);
    if (!kept.has(island)) {
      kept.set(island, taps);
      island.addEventListener('astro:hydrate', () => {
        kept.delete(island);
        // One frame later the chart shows the visitor's own settings, so a switch turns from the right side.
        const press = () => {
          if (island.parentElement?.querySelector('.first-press') && frames++ < 60) return void requestAnimationFrame(press);
          for (const find of taps) find()?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        };
        let frames = 0;
        requestAnimationFrame(press);
      }, { once: true });
    }
  }, true);
}
