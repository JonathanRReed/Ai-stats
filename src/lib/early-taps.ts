/**
 * A chart or game is on screen before its script runs, and a tap in between used to do nothing. This keeps the first
 * tap on each button and presses it again once the script is there. Links, menus and fields work without a script, so
 * they are left alone. So is the Max button: MAX_BOOT answers it at once, and a second press would undo that.
 * A visitor who keeps Max on taps the still drawing (.max-still), which has the same buttons.
 */
export function keepEarlyTaps(): void {
  const kept = new Map<Element, Array<() => Element | undefined>>(), pressed = new WeakSet<Element>();
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button:not(.max-toggle),[role="button"]') : null;
    const still = button?.closest('.max-still');
    const island = still ? still.previousElementSibling : button?.closest('astro-island,[data-usage-live]');
    if (!button || !island?.hasAttribute('ssr')) return;
    const same = () => [...island.querySelectorAll(button.tagName)].find((other) => other.className === button.className && other.textContent === button.textContent);
    // A second impatient tap would undo the first.
    if (pressed.has(button)) return;
    pressed.add(button);
    const taps = kept.get(island) ?? [];
    taps.push(still ? same : () => button);
    if (!kept.has(island)) {
      kept.set(island, taps);
      island.addEventListener('astro:hydrate', () => {
        kept.delete(island);
        // One frame later the chart shows the visitor's own settings, so a switch turns from the right side.
        requestAnimationFrame(() => {
          for (const find of taps) find()?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        });
      }, { once: true });
    }
  }, true);
}
