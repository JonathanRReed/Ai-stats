import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {labFamilyColor,modelLine} from './family-color';
import {modelNameParts} from './model-name-parts';

const css=readFileSync('src/styles/ecosystem.css','utf8');
const split=css.lastIndexOf('/*',css.indexOf('--compare-family-0: #2d7159'));
const read=(text:string)=>Object.fromEntries([...text.matchAll(/--compare-family-(\d-\d): (#[0-9a-f]{6})/g)].map(match=>[match[1],match[2]]));
const themes={dark:{shades:read(css.slice(0,split)),page:['#090b0d','#101417']},light:{shades:read(css.slice(split)),page:['#efede8','#f7f5f0']}};

type Triple=[number,number,number];
const linear=(hex:string)=>[1,3,5].map(at=>{const value=parseInt(hex.slice(at,at+2),16)/255;return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;}) as Triple;
const luminance=(color:Triple)=>.2126*color[0]+.7152*color[1]+.0722*color[2];
const contrast=(a:string,b:string)=>{const [x,y]=[luminance(linear(a)),luminance(linear(b))];return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const oklab=([r,g,b]:Triple):Triple=>{
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
};
/** Machado and others (2009), full severity. */
const SIGHT:Record<string,Triple[]>={
 full:[[1,0,0],[0,1,0],[0,0,1]],
 protan:[[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]],
 deutan:[[.367322,.860646,-.227968],[.280085,.672501,.047413],[-.01182,.04294,.968881]],
 tritan:[[1.255528,-.076749,-.178779],[-.078411,.930809,.147602],[.004733,.691367,.3039]],
};
const seen=(hex:string,sight:string)=>{const color=linear(hex);return oklab(SIGHT[sight].map(row=>Math.min(1,Math.max(0,row[0]*color[0]+row[1]*color[1]+row[2]*color[2]))) as Triple);};
const distance=(a:string,b:string,sight:string)=>{const x=seen(a,sight),y=seen(b,sight);return 100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]);};

test('every shade stands off the page in both themes',()=>{
 for(const {shades,page} of Object.values(themes)){
  expect(Object.keys(shades)).toHaveLength(72);
  for(const shade of Object.values(shades))for(const surface of page)expect(contrast(shade,surface)).toBeGreaterThanOrEqual(3);
 }
});

test('the four lines of a lab stay apart for full, protan, deutan and tritan sight',()=>{
 for(const {shades} of Object.values(themes))for(let hue=0;hue<9;hue++)for(const sight of Object.keys(SIGHT)){
  for(let a=0;a<8;a++)for(let b=a+1;b<8;b++){
   // Another version of a line has a muted shade. It is always named beside its line, so it may sit closer.
   expect(distance(shades[hue+'-'+a],shades[hue+'-'+b],sight)).toBeGreaterThanOrEqual(a%2||b%2?4.5:8);
  }
 }
});

test('models that share a chart by default get their own shade, and other versions of a line get another',()=>{
 const openAi=['GPT-6.3 Astra','GPT-6.2 Sol','GPT-6.1 Terra','GPT-6 Luna'].map(name=>labFamilyColor(name,'OpenAI'));
 const anthropic=['Claude Opus 5.6','Claude Sonnet 5.6','Claude Fable 5.2','Claude Haiku 5.5','Claude Opus 5.5'].map(name=>labFamilyColor(name,'Anthropic'));
 const google=['Gemini 4 Neon','Gemini Helium','Gemini 4 Carbon','Gemini 4 Hydrogen'].map(name=>labFamilyColor(name,'Google'));
 for(const lab of [openAi,anthropic,google])expect(new Set(lab).size).toBe(lab.length);
 // The current lines take the four full shades, which are the ones furthest apart.
 for(const color of [...openAi,...anthropic.slice(0,4),...google])expect(color).toMatch(/-[0246]\)$/);
});

test('a shade depends on the name alone, and a lab with no model named keeps its own colour',()=>{
 expect(labFamilyColor('Claude Opus 5.6')).toBe(labFamilyColor('Claude Opus 5.6','Anthropic'));
 expect(labFamilyColor('','Anthropic')).toBe('var(--compare-family-1)');
 expect(modelLine('Kimi K3.1 Pro')).toBe(modelLine('Kimi K3.2 Pro'));
 expect(modelLine('GPT-6.3 Astra')).not.toBe(modelLine('GPT-6.2 Sol'));
});

test('a publisher\'s short or bracketed name has the color of the model it names',()=>{
 const color=(name:string,lab?:string)=>labFamilyColor(modelNameParts(name).model,lab);
 expect(color('GPT 6.3 (Astra)')).toBe(color('GPT-6.3 Astra (Max)','OpenAI'));
 expect(color('GPT 6.1 (Sol)')).toBe(color('GPT-6.1 Sol','OpenAI'));
 for(const name of ['Opus 5.5','Sonnet 5.6','Haiku 5.5','Fable 5.2'])expect(color(name)).toBe(color('Claude '+name,'Anthropic'));
});
