import {expect,test} from 'bun:test';
import {existsSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {dirname,resolve} from 'node:path';

const EXPLORE=resolve('src/pages/explore.astro');
const file=(path:string)=>['','.ts','.tsx','.js','.astro','/index.ts','/index.tsx'].map(end=>path+end).find(p=>existsSync(p)&&statSync(p).isFile());

/** The code of a page and of everything it imports. */
function code(start:string,seen:Map<string,string>){
  const todo=[start];
  for(let path=todo.pop();path;path=todo.pop()){
    if(seen.has(path)||!/\.(ts|tsx|js|astro)$/.test(path))continue;
    const text=readFileSync(path,'utf8');
    seen.set(path,text);
    for(const [,name] of text.matchAll(/(?:from\s*|import\s*\(?\s*)["'](\.[^"'?]+)/g)){
      const next=file(resolve(dirname(path),name));
      if(next)todo.push(next);
    }
  }
  return seen;
}

/** `.a :is(.b,.c),.d` as its single selectors: `.a .b`, `.a .c` and `.d`. */
const single=(list:string):string[]=>{
  const choice=list.match(/:(?:is|where|has)\(([^()]*)\)/);
  return choice?[...new Set(choice[1].split(',').flatMap(one=>single(list.replace(choice[0],()=>one))))]:list.split(',').map(one=>one.trim());
};

test('explore-page.css, which only Explore loads, styles nothing that another page draws',()=>{
  // The pages that load the shared chart styles, themselves or through a component.
  const others=new Map<string,string>();
  for(const name of readdirSync('src/pages',{recursive:true,encoding:'utf8'})){
    const page=resolve('src/pages',name);
    if(page===EXPLORE||!page.endsWith('.astro'))continue;
    const reached=code(page,new Map());
    if([...reached.values()].some(text=>text.includes('styles/compare-explorer.css"')||text.includes("styles/compare-explorer.css'")))for(const [path,text] of reached)others.set(path,text);
  }
  expect(others.size).toBeGreaterThan(50);
  const text=[...others.values()].join('\n');
  // A module's name in an import path is no class.
  const elsewhere=(name:string)=>new RegExp(`(?<![\\w/-])${name}(?![\\w-])`).test(text);
  const css=readFileSync('src/styles/explore-page.css','utf8').replace(/\/\*[\s\S]*?\*\//g,'');
  const selectors=[...css.matchAll(/([^{};]*\.[a-z][^{};]*)\{/g)].map(([,list])=>list).filter(list=>!list.includes('@')).flatMap(list=>single(list.replace(/:not\([^()]*(?:\([^()]*\)[^()]*)*\)/g,'')));
  expect(selectors.length).toBeGreaterThan(300);
  const shared=selectors.filter(selector=>[...selector.matchAll(/\.([\w-]+)/g)].every(([,name])=>elsewhere(name)));
  // Repeated from compare-explorer.css on purpose: see the note beside it.
  expect(shared).toEqual(['button','summary','select'].map(tag=>`.compare-explorer ${tag}`));
});

test('Explore loads its own styles right after the shared ones, so the order of the rules holds',()=>{
  expect(readFileSync(EXPLORE,'utf8')).toMatch(/import "\.\.\/styles\/compare-explorer\.css";\nimport "\.\.\/styles\/explore-page\.css";/);
});
