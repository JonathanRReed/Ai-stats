const FAMILY_HUES:Array<[RegExp,number]>=[
 [/^Claude/i,1],[/^(GPT|o[1-9])/i,8],[/^(Gemini|Gemma)/i,0],[/^(Muse|Llama)/i,2],
 [/^Grok/i,3],[/^MiMo/i,4],[/^Qwen/i,5],[/^Kimi/i,6],[/^GLM/i,7],[/^DeepSeek/i,5],
];
/** The same hues, keyed on the lab, so a lab's other families share the hue its named family already has. */
const LAB_HUES:Array<[RegExp,number]>=[
 [/anthropic/i,1],[/open\s*ai/i,8],[/google|deepmind/i,0],[/^meta\b|meta ai/i,2],[/\bx\.?\s?ai\b|spacexai/i,3],
 [/xiaomi/i,4],[/alibaba|qwen/i,5],[/moonshot/i,6],[/zhipu|\bz\.?\s?ai\b/i,7],[/deepseek/i,5],
];
const hashOf=(text:string)=>{let hash=0;for(const letter of text)hash=(hash*31+letter.charCodeAt(0))>>>0;return hash;};
export function familyColor(family:string){
 const known=FAMILY_HUES.find(([pattern])=>pattern.test(family));
 return 'var(--compare-family-'+(known?.[1]??hashOf(family)%9)+')';
}
/**
 * One hue per lab. A named family keeps the hue it already had. Any other family of a known lab takes
 * the lab's hue, and an unlisted lab hashes on its own name so all its families agree.
 */
export function labFamilyColor(family:string,provider?:string|null){
 const named=FAMILY_HUES.find(([pattern])=>pattern.test(family));
 if(named)return 'var(--compare-family-'+named[1]+')';
 const lab=provider?.trim();
 if(!lab)return familyColor(family);
 const known=LAB_HUES.find(([pattern])=>pattern.test(lab));
 return 'var(--compare-family-'+(known?.[1]??hashOf(lab.toLowerCase())%9)+')';
}
