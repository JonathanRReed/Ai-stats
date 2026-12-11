type PendingDrawerEvent = { type: 'open'; detail: unknown } | { type: 'error'; detail: unknown };
type DrawerWindow = Window & {
  __aiStatsDrawerPending?: PendingDrawerEvent;
  __aiStatsDrawerLazyBound?: boolean;
};

let loader: Promise<void> | null = null;
let mounted = false;

function mount(): Promise<void> {
  if (loader) return loader;
  loader = Promise.all([
    import('react'),
    import('react-dom/client'),
    import('../components/ModelDrawer'),
  ])
    .then(([React, ReactDOM, mod]) => {
      if (mounted) return;
      mounted = true;
      const host = document.createElement('div');
      host.dataset.modelDrawerRoot = '1';
      document.body.append(host);
      ReactDOM.createRoot(host).render(React.createElement(mod.default));
    })
    .catch(() => {
      loader = null;
    });
  return loader;
}

/**
 * Mounts ModelDrawer on demand when a user opens a model record on the Stats page,
 * avoiding React hydration work during initial load when the drawer is never opened.
 */
export function bindLazyModelDrawer(): void {
  const win = window as DrawerWindow;
  if (win.__aiStatsDrawerLazyBound) return;
  win.__aiStatsDrawerLazyBound = true;

  const queue = (type: 'open' | 'error') => (event: Event) => {
    if (mounted) return;
    win.__aiStatsDrawerPending = { type, detail: (event as CustomEvent).detail };
    void mount();
  };

  window.addEventListener('open-model-drawer', queue('open'));
  window.addEventListener('model-drawer-error', queue('error'));
}
