const LEVEL=/\b(xhigh|high|medium|low|minimal|max|persistent)\b/i;
const EFFORT=new RegExp(`\\breasoning\\b|${LEVEL.source}`,'i');
/** The comma-separated parts of a name's trailing parenthesis, e.g. ["Max", "Default Fallback"]. */
export const qualifierParts=(name:string):string[]=>
  (name.match(/\(([^)]*)\)\s*$/)?.[1]??'').split(',').map((part)=>part.trim()).filter(Boolean);
/** Qualifiers every record in a family carries, other than the reasoning level, so a page can say them once. */
export function sharedQualifiers(names:string[]):string[] {
  if(names.length<2)return[];
  const lists=names.map(qualifierParts);
  return lists[0].filter((part)=>!EFFORT.test(part)&&lists.every((list)=>list.includes(part)));
}

/** Display facets preserve the recorded name. They never establish an evaluation-condition join. */
export function modelDisplayFacets(name:string):{family:string;reasoning:string} {
  const suffix=name.match(/\(([^)]*)\)\s*$/)?.[1]??'';
  const qualifier=EFFORT.test(suffix);
  const effort=suffix.match(LEVEL)?.[1]?.toLowerCase();
  return {family:qualifier?name.replace(/\s*\([^)]*\)\s*$/,'').trim():name,
    reasoning:/non-reasoning/i.test(suffix)?'none':effort??'unknown'};
}

const REASONING_ORDER=['none','minimal','low','medium','high','xhigh','max','persistent'];
/** 0 for reasoning off up to 6 for Max and anything above it. Null when no level is recorded. */
export const levelStep=(reasoning:string|undefined):number|null=>{
  const index=REASONING_ORDER.indexOf(reasoning??'unknown');
  return index<0?null:Math.min(index,REASONING_ORDER.indexOf('max'));
};
/** Reasoning levels in ascending effort; unrecorded levels sort last. */
export const reasoningRank=(reasoning:string|undefined)=>{
  const index=REASONING_ORDER.indexOf(reasoning??'unknown');
  return index<0?REASONING_ORDER.length:index;
};
