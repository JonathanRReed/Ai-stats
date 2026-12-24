import type { ComponentProps } from 'react';
import type OpenRouterUsage from '../components/OpenRouterUsage';

/** Far enough ahead that the controls usually work by the time the chart is on screen. */
const AHEAD = '600px';

/** Brings the drawn usage chart to life: its data, React and the component load together when it is near the screen. */
export function bindLiveUsage(): void {
  const host = document.querySelector<HTMLElement>('[data-usage-live]'), url = host?.dataset.usageLive;
  const failed = document.querySelector<HTMLElement>('[data-usage-failed]');
  if (!host || !url) return;
  const start = async () => {
    if (failed) failed.hidden = true;
    try {
      const [props, { createElement, useEffect }, { hydrateRoot }, { default: Usage }] = await Promise.all([
        fetch(url).then((response) => {
          if (!response.ok) throw new Error('Usage data unavailable');
          return response.json() as Promise<ComponentProps<typeof OpenRouterUsage>>;
        }),
        import('react'),
        import('react-dom/client'),
        import('../components/OpenRouterUsage'),
      ]);
      const Live = () => {
        useEffect(() => {
          host.removeAttribute('ssr');
          // Presses the buttons tapped before now (early-taps.ts), as an Astro island would.
          host.dispatchEvent(new CustomEvent('astro:hydrate'));
        }, []);
        return createElement(Usage, props);
      };
      hydrateRoot(host, createElement(Live));
    } catch {
      if (failed) failed.hidden = false;
    }
  };
  failed?.querySelector('button')?.addEventListener('click', () => void start());
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    void start();
  }, { rootMargin: AHEAD });
  seen.observe(host);
}
