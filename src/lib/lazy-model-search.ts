import dialogStyles from '../styles/model-search-dialog.css?url';
import { opensModelSearchOnSlash } from './model-search-shortcut';

type SearchRequest = { query: string };
type SearchWindow = Window & {
  __aiStatsSearchRequest?: SearchRequest;
  __aiStatsSearchLazyBound?: boolean;
};

let loader: Promise<void> | null = null;
let mounted = false;

/** Astro links a lazily imported script's styles on every page, so the dialog's are fetched by address instead. */
let styles: Promise<void> | null = null;
function loadStyles(): Promise<void> {
  return styles ??= new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = dialogStyles;
    link.onload = () => resolve();
    link.onerror = () => {
      styles = null;
      link.remove();
      reject(new Error('Search styles unavailable'));
    };
    document.head.append(link);
  });
}

function preload() {
  return Promise.all([
    import('react'),
    import('react-dom/client'),
    import('../components/ModelSearchPalette'),
    loadStyles(),
  ]);
}

function mount(): Promise<void> {
  if (loader) return loader;
  loader = preload()
    .then(([React, ReactDOM, mod]) => {
      if (mounted) return;
      mounted = true;
      const host = document.createElement('div');
      host.dataset.modelSearchRoot = '1';
      document.body.append(host);
      ReactDOM.createRoot(host).render(React.createElement(mod.default));
    })
    .catch(() => {
      loader = null;
    });
  return loader;
}

/**
 * Keeps React, Radix Dialog, cmdk and their styles off initial page load. Hovering or focusing
 * the search trigger warms the bundle; clicking or pressing Cmd/Ctrl+K or `/` mounts it.
 */
export function bindLazyModelSearch(): void {
  const win = window as SearchWindow;
  if (win.__aiStatsSearchLazyBound) return;
  win.__aiStatsSearchLazyBound = true;

  const triggerOpen = (query = '') => {
    if (mounted) return;
    win.__aiStatsSearchRequest = { query };
    void mount();
  };

  const onOpen = (event: Event) => {
    if (mounted) return;
    const detail = (event as CustomEvent<SearchRequest>).detail;
    triggerOpen(detail?.query ?? '');
  };

  const onWarm = () => {
    if (mounted) return;
    void preload().catch(() => {});
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (mounted) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      triggerOpen('');
      return;
    }
    const dialogOpen = document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]') !== null;
    if (opensModelSearchOnSlash(event, dialogOpen)) {
      event.preventDefault();
      triggerOpen('');
    }
  };

  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('ai-stats:open-model-search', onOpen);
  window.addEventListener('ai-stats:warm-model-search', onWarm);

  if (win.__aiStatsSearchRequest) {
    void mount();
  }
}
