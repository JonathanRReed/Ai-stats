/**
 * With reasoning levels of the visitor's own, or a kept view without a ready drawing, Home's chart opens on the default
 * until its script and catalog are there. The key under it can then gain or lose a row, and the menus one of theirs, so
 * a reload or Back moved the page away from where it was left. The heights of the key and of the whole chart are
 * remembered for as long as the tab is open, and held until the chart shows that choice (IntelligenceOverview.astro).
 */
const SAVED = 'aistats:height:chart';
/** The kept view. KEPT_VIEW, which runs first, has read the page's choices (kept-choice.ts). */
const VIEW = '(globalThis.keptChoices||{}).overview';
/** Heights only hold for the same width, levels and view. */
const SAME = `[innerWidth,document.documentElement.dataset.max,document.documentElement.dataset.off,${VIEW}].join()`;
/** What a visitor opened or picked on the chart. A reload does not bring it back, so the chart's height with it says nothing. */
const CHANGED = 'details[open],.point-dock,.observation-details,.overview-model-picker button:not([disabled])';
/** Inline as the first thing in the chart's element, so it is never drawn at another height first. */
export const HOLD_HEIGHT = `try{var k=(sessionStorage.getItem("${SAVED}")||"").split("|"),s=document.currentScript.parentElement.style;if(k[2]===${SAME})["key","chart"].forEach(function(n,i){if(k[i]>0&&k[i]<9000)s.setProperty("--"+n+"-height",+k[i]+"px")})}catch(e){}`;
export const KEEP_HEIGHT = `addEventListener("pagehide",function(){try{var d=document.documentElement.dataset,c=document.querySelector(".overview-chart-lead>astro-island"),k=c.querySelector(".chart-hold:not([data-wait]) .family-key");if((d.off||${VIEW})&&"chartLive" in d&&k&&!c.querySelector("${CHANGED}"))sessionStorage.setItem("${SAVED}",k.offsetHeight+"|"+c.offsetHeight+"|"+${SAME})}catch(e){}})`;
