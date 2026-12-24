import { EXPLORE_PATH } from './site-routes';

/**
 * Every query parameter the chart explorer reads. The explorer lived at /compare before Compare
 * became the page for picking two models, so a saved /compare link carrying one of these still
 * belongs to the explorer. `q`, Compare's own search, must never be listed here.
 */
export const EXPLORE_PARAMS = [
  // Selection and view (compare-state.ts, compare-navigation.ts).
  'chart', 'm', 'models', 'model', 'source', 'record', 'inventory', 'missing', 'history', 'reason',
  'metric', 'score_metric', 'condition', 'scale', 'labels', 'frontier', 'auto',
  // Display layers (compare-view-options.ts) and the chart-only view.
  'view', 'budget', 'lines', 'size', 'asof', 'win', 'wout', 'weights', 'embed',
  // Per task by source (compare-view-options.ts).
  'measure', 'sources', 'merged', 'all', 'order',
];

const CARRIES_A_VIEW = `${JSON.stringify(EXPLORE_PARAMS)}.some(function(k){return p.has(k)})`, READ = 'var p=new URLSearchParams(location.search);';

/** Pre-paint snippet for /compare: sends an old explorer link on to /explore with its state. */
export const EXPLORE_FORWARD = `try{${READ}if(${CARRIES_A_VIEW}){document.documentElement.style.visibility="hidden";location.replace("${EXPLORE_PATH}"+location.search+location.hash)}}catch{}`;

/**
 * Pre-paint snippet for /explore. The server draws the default view, and the explorer applies a
 * link's own view once the catalog arrives, so the chart area is held until then rather than
 * showing one chart and swapping it, and comes back on its own if that never happens. A visitor who
 * keeps Max reasoning on waits two seconds at most: the default view is right but for Max.
 * `data-shared-view` stays, and gives the chart area a height that every view fits in, so the
 * swap moves nothing below it (compare-explorer.css).
 */
export const EXPLORE_HOLD = `try{${READ}var d=document.documentElement;var v=${CARRIES_A_VIEW};if(v||d.dataset.max){d.dataset.sharedView=d.dataset.viewPending="1";setTimeout(function(){delete d.dataset.viewPending},v?8000:2000)}}catch{}`;
