const FAMILY_HUES:Array<[RegExp,number]>=[
 [/^(Claude|Opus|Sonnet|Haiku|Fable)\b/i,1],[/^(GPT|o[1-9])/i,8],[/^(Gemini|Gemma)/i,0],[/^(Muse|Llama)/i,2],
 [/^Grok/i,3],[/^MiMo/i,4],[/^Qwen/i,5],[/^Kimi/i,6],[/^GLM/i,7],[/^DeepSeek/i,5],
];
/** The same hues, keyed on the lab, so a lab's other families share the hue its named family already has. */
const LAB_HUES:Array<[RegExp,number]>=[
 [/anthropic/i,1],[/open\s*ai/i,8],[/google|deepmind/i,0],[/^meta\b|meta ai/i,2],[/\bx\.?\s?ai\b|spacexai/i,3],
 [/xiaomi/i,4],[/alibaba|qwen/i,5],[/moonshot/i,6],[/zhipu|\bz\.?\s?ai\b/i,7],[/deepseek/i,5],
];
const hashOf=(text:string)=>{let hash=0;for(const letter of text)hash=(hash*31+letter.charCodeAt(0))>>>0;return hash;};
/**
 * Lines whose shade is fixed, as [name, shade, parity]. Shade 1 stands out most from the page, then 0, 2 and 3.
 * Parity says which versions get the full shade: 1 for GPT-6.1 Terra or GPT-6.3 Astra, 0 for Claude Opus 5.6.
 */
const LINE_SHADES:Array<[RegExp,number,number]>=[
 [/\bOpus\b/i,0,0],[/\bSonnet\b/i,1,0],[/\bFable\b/i,2,0],[/\bHaiku\b/i,3,1],
 [/\bAstra\b/i,1,1],[/\bSol\b/i,0,0],[/\bTerra\b/i,2,1],[/\bLuna\b/i,3,0],
 [/\bNeon\b/i,1,0],[/\bHelium\b/i,0,0],[/\bCarbon\b/i,2,0],[/\bHydrogen\b/i,3,0],
 [/\bEmber\b/i,0,1],[/\bWonder\b/i,1,0],[/\bSpark\b/i,2,0],[/\bGlimmer\b/i,3,1],
];
/** A model name without its version numbers: every Claude Opus is one line. */
export const modelLine=(family:string)=>family.replace(/\d+(?:\.\d+)*/g,'').replace(/[\s-]+/g,' ').trim().toLowerCase();
/** One of eight shades, read from the name alone, so a model has the same one on every page and in every selection. */
function shadeOf(family:string){
 const digit=Number(family.match(/\d(?=\D*$)/)?.[0]??0)%2;
 const known=LINE_SHADES.find(([pattern])=>pattern.test(family));
 const [shade,parity]=known?[known[1],known[2]]:[hashOf(modelLine(family))%4,0];
 return shade*2+(digit===parity?0:1);
}
const hueOf=(family:string,lab?:string)=>FAMILY_HUES.find(([pattern])=>pattern.test(family))?.[1]
 ??(lab?LAB_HUES.find(([pattern])=>pattern.test(lab))?.[1]??hashOf(lab.toLowerCase())%9:hashOf(family)%9);
/**
 * One hue per lab, one shade per model. A named family keeps its hue, any other family of a known lab takes
 * the lab's, and an unlisted lab hashes on its own name so all its families agree. With no family it is the
 * lab's own colour.
 */
export function labFamilyColor(family:string,provider?:string|null){
 const hue=hueOf(family,provider?.trim());
 return 'var(--compare-family-'+hue+(family?'-'+shadeOf(family):'')+')';
}
export const familyColor=(family:string)=>labFamilyColor(family);
