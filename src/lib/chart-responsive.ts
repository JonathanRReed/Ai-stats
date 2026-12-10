/**
 * Helpers for charts that are drawn once and hold at every width.
 *
 * A chart's frame takes its size from CSS. Its data sits in plot boxes whose coordinates are fractions
 * (SVG percentages, or container units inside CSS), with fixed px offsets for marks and text. Anything
 * that genuinely depends on the frame's width, such as which tick labels fit, is decided here by
 * sampling every whole pixel of width and written out as container-query rules. Nothing waits for
 * the browser to measure, so the server HTML is already the final drawing.
 */

/** A 0..1 fraction as an SVG or CSS percentage, rounded so server and browser markup match. */
export const pct=(fraction:number)=>`${round3(fraction*100)}%`;
export const round3=(value:number)=>Math.round(value*1000)/1000;
/** A 0..1 fraction of a container's width (`cqw`) or height (`cqh`) as a CSS length. */
export const cq=(fraction:number,axis:'w'|'h')=>`${round3(fraction*100)}cq${axis}`;

/** A class name unique to one chart, from React's useId, so its generated rules never reach another chart. */
export const scopeClass=(id:string)=>'chart-'+id.replace(/[^a-zA-Z0-9_-]/g,'');

export type Run<T>={from:number|null;to:number|null;value:T};

/**
 * Splits widths from `min` to `max` into runs where `decide` gives the same answer. The first run reaches
 * down to any width and the last up to any width, so every frame is covered.
 */
export function widthRuns<T>(min:number,max:number,decide:(width:number)=>T,key:(value:T)=>string=value=>JSON.stringify(value)):Run<T>[]{
  const runs:Run<T>[]=[];let last='';
  for(let width=min;width<=max;width++){
    const value=decide(width),id=key(value);
    if(runs.length&&id===last)continue;
    if(runs.length)runs[runs.length-1].to=width;
    runs.push({from:runs.length?width:null,to:null,value});last=id;
  }
  return runs;
}

/** The container condition for a run. `to` is exclusive. Returns '' for a run that covers every width. */
export function widthCondition(name:string,run:{from:number|null;to:number|null}):string{
  const parts=[run.from!==null?`(min-width:${run.from}px)`:'',run.to!==null?`(max-width:${round3(run.to-.02)}px)`:''].filter(Boolean);
  return parts.length?`@container ${name} ${parts.join(' and ')}`:'';
}

/** Wraps rules in a run's container query, or leaves them bare when the run covers every width. */
export function inRun(name:string,run:{from:number|null;to:number|null},rules:string):string{
  if(!rules)return '';
  const condition=widthCondition(name,run);
  return condition?`${condition}{${rules}}`:rules;
}

/**
 * The vertical position of label `index` in a stacked lane, as one CSS length that holds at any plot height.
 * It is the same two passes as `endpointLabels`: each label sits at its point (kept `top`..`bottom` from the
 * edges), pushed down to keep `gap` from the one above, then the run is pushed back up from the bottom edge.
 * `fractions` are the points' heights as 0..1 of the plot, sorted top to bottom.
 */
export function stackedLabelY(fractions:readonly number[],index:number,options:{gap:number;top:number;bottom:number}):string{
  const {gap,top,bottom}=options;
  const at=(fraction:number)=>`clamp(${top}px,${cq(fraction,'h')},calc(100cqh - ${bottom}px))`;
  const pushed=fractions.slice(0,index+1).map((fraction,from)=>index===from?at(fraction):`calc(${at(fraction)} + ${(index-from)*gap}px)`);
  const lowest=`calc(100cqh - ${bottom+(fractions.length-1-index)*gap}px)`;
  return `min(${pushed.length>1?`max(${pushed.join(',')})`:pushed[0]},${lowest})`;
}

/**
 * Picks `whenTrue` while `test` (a CSS length) is at least 0, else `whenFalse`. CSS has no if(), so this
 * scales the test far past both ends of a clamp(). `whenFalse` must be the smaller length.
 */
export const stepLength=(test:string,whenTrue:string,whenFalse:string)=>`clamp(${whenFalse},calc(${whenFalse} + (${test}) * 10000),${whenTrue})`;
