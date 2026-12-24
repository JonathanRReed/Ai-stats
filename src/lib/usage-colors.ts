import {labFamilyColor} from './family-color';
import {labFromOpenRouterSlug} from './provider-icons';
export const USAGE_MODEL_COLORS=['#d88662','#79a9c6','#b4aa78','#a895ba','#75b6a9','#c18e9c','#9daa75','#a4b2c4'] as const;

export function usageColors(modelKeys:readonly string[]):Map<string,string>{
 const result=new Map<string,string>([['other','#636c78'],['unselected','#90979e']]);
 const used=new Set<number>();
 for(const key of [...new Set(modelKeys)].filter(key=>key!=='other'&&key!=='unselected').sort().slice(0,8)){
  let hash=0;for(const char of key)hash=(hash*31+char.charCodeAt(0))>>>0;
  let index=hash%USAGE_MODEL_COLORS.length;
  while(used.has(index))index=(index+1)%USAGE_MODEL_COLORS.length;
  used.add(index);result.set(key,USAGE_MODEL_COLORS[index]);
 }
 return result;
}

/** Step n mixes the lab hue toward the surface, then toward the ink, so two models of one lab differ by lightness only. */
const LIGHTNESS_STEPS:Array<['surface'|'ink',number]|null>=[null,['surface',30],['ink',30],['surface',50],['ink',50],['surface',66],['ink',66],['ink',80]];
const NO_LAB='var(--ink-3)';

/**
 * One hue per lab, with a lightness step between models that share a lab.
 * Steps follow sorted key order, so a model keeps its shade when the selection is reordered.
 */
export function usageLabColors(modelKeys:readonly string[]):Map<string,string>{
 const result=new Map<string,string>([['other','var(--usage-outside)'],['unselected','var(--usage-rest)']]);
 const seen=new Map<string,number>();
 for(const key of [...new Set(modelKeys)].filter(key=>key!=='other'&&key!=='unselected').sort().slice(0,8)){
  const lab=labFromOpenRouterSlug(key);
  if(lab===null){result.set(key,NO_LAB);continue;}
  const step=seen.get(lab)??0;seen.set(lab,step+1);
  const base=labFamilyColor('',lab),mix=LIGHTNESS_STEPS[step];
  result.set(key,mix===null||mix===undefined?base:`color-mix(in srgb, ${base} ${100-mix[1]}%, var(--${mix[0]==='ink'?'ink-0':'surface-0'}))`);
 }
 return result;
}
