import {modelDisplayFacets} from './model-name';
import type {EvidenceReceipt,LogOmission} from './compare-series';
type CsvPoint={id?:string;modelId?:string;series?:string;label:string;reasoning?:string;x:number;y:number;unit:string;receipt:EvidenceReceipt;stderr?:number;outputSpeed?:number};
/** A source that writes the level only in the name, "GPT-6.2 Sol (max)", still states it. */
const levelOf=({reasoning='unknown',label}:CsvPoint)=>reasoning==='unknown'?modelDisplayFacets(label.replace(/extra high/i,'xhigh')).reasoning:reasoning;
const cell=(value:unknown)=>{
  let text=value===null||value===undefined?'':String(value);
  if(typeof value!=='number'&&/^[\s]*[=+@-]/.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
};
/** When `scale` is given, every row states the axis scale and whether it is drawn (Log omits zero/negative values). */
export function seriesCsv(points:CsvPoint[],options:{includeX?:boolean;xLabel?:string;yLabel?:string;metricId?:string;metricName?:string;scale?:'linear'|'log';omittedIds?:string[];referenceIds?:string[];sizedBySpeed?:boolean}={}):string{
  const includeX=options.includeX!==false;
  // What the chart draws beside the score: a bar's standard error, and the speed a dot is sized by. New columns go last.
  const errors=points.some(point=>point.stderr!==undefined);
  const rows:Array<Array<string|number>>=[['Metric','Metric ID','Model','Model ID','Observation ID','Series','Index version','Reasoning',...(includeX?[options.xLabel??'X']:[]),
    options.yLabel??'Value','Unit','Source','Observed','Retrieved','Conditions','Source URL','Snapshot',...(options.scale?['Axis scale','Plotted on chart']:[]),...(options.referenceIds?['Shown as']:[]),...(errors?['Standard error']:[]),...(options.sizedBySpeed?['Output tokens per second']:[])]];
  const omitted=new Set(options.omittedIds??[]);
  for(const point of points)rows.push([options.metricName??'',options.metricId??'',point.label,point.modelId??'',point.id??'',point.series??'',point.receipt.indexVersion??'',levelOf(point),...(includeX?[point.x]:[]),point.y,point.unit,
    point.receipt.source,point.receipt.observedAt??'',point.receipt.fetchedAt??'',
    point.receipt.conditions?JSON.stringify(point.receipt.conditions):'unknown',point.receipt.sourceUrl??'',point.receipt.snapshotId??'',
    ...(options.scale?[options.scale,options.scale==='log'&&point.id!==undefined&&omitted.has(point.id)?'No: zero or negative value cannot be drawn on Log':'Yes']:[]),...(options.referenceIds?[options.referenceIds.includes(point.id??'')?'Pareto reference':'Selected']:[]),...(errors?[point.stderr??'']:[]),...(options.sizedBySpeed?[point.outputSpeed??'']:[])]);
  return rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
export function downloadText(text:string,filename:string,type='text/csv;charset=utf-8'){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function chartExportCaption(points:CsvPoint[],metricName:string,context:{scale?:'linear'|'log';axisLabel?:string;omitted?:LogOmission[]}={}):string {
  const sources=[...new Set(points.map(point=>point.receipt.source+' · '+
    (point.receipt.observedAt?'observed '+point.receipt.observedAt.slice(0,10):
      point.receipt.fetchedAt?'retrieved '+point.receipt.fetchedAt.slice(0,10):'date not recorded')))];
  const scale=context.scale?' · '+(context.scale==='log'?'Log':'Linear')+' scale'+(context.axisLabel?' ('+context.axisLabel+')':''):'';
  const omitted=context.scale==='log'&&context.omitted?.length?' · Not plotted on Log: '+context.omitted.map(item=>item.label+' ('+item.valueLabel+')').join(', '):'';
  return 'AI Stats · '+metricName+scale+' · '+sources.join(' · ')+omitted;
}
export function canvasPngBlob(canvas:Pick<HTMLCanvasElement,'toBlob'>):Promise<Blob>{
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Image encoding failed')),'image/png'));
}
const EXPORT_STYLE_PROPERTIES=['fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-dashoffset','stroke-linecap','stroke-linejoin','paint-order','font-family','font-size','font-weight','font-style','font-variant-numeric','letter-spacing','text-anchor','dominant-baseline','opacity','flood-color','filter','visibility'];
// The three faces the chart sets text in. Embedding them keeps an exported chart looking like the page.
const EXPORT_FONTS:Array<[family:string,url:string,weight:string]>=[
  ['Nebula Sans','/fonts/nebula-sans/NebulaSans-Medium.woff2','500'],
  ['Nebula Sans','/fonts/nebula-sans/NebulaSans-Semibold.woff2','600'],
  ['JetBrains Mono','/fonts/jetbrains-mono/JetBrainsMono-Variable.woff2','100 800'],
];
const assetCache=new Map<string,Promise<string>>();
/** Same-origin assets only, as data URLs, because an image drawn from an SVG cannot load anything external. */
const assetDataUrl=(url:string):Promise<string>=>{
  let pending=assetCache.get(url);
  if(!pending){
    pending=fetch(url).then(response=>{if(!response.ok)throw new Error('Asset unavailable');return response.blob();})
      .then(blob=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);}));
    pending.catch(()=>assetCache.delete(url));
    assetCache.set(url,pending);
  }
  return pending;
};
/** Breaks the source line to the chart's width; the character estimate errs short so a line never clips. A "·" stays with the word before it. */
export function wrapCaption(caption:string,width:number,characterWidth=6.6):string[]{
  const limit=Math.max(20,Math.floor((width-40)/characterWidth));
  const lines:string[]=[];let line='';
  for(const word of caption.split(/ (?!·)/)){
    const next=line?line+' '+word:word;
    if(line&&next.length>limit){lines.push(line);line=word;}else line=next;
  }
  if(line)lines.push(line);
  return lines;
}
const SVG_NS='http://www.w3.org/2000/svg';
// Geometry that CSS may set on these elements (container units, calc()); written back as plain attributes.
const GEOMETRY_PROPERTIES=['x','y','width','height','cx','cy','r','rx','ry'];
/** "calc(100% + 16px)" against the length its percentage is of. Null for any other wording. */
export function calcLength(value:string,whole:number):number|null{
  const parts=value.match(/^calc\((-?[\d.]+)% ([+-]) ([\d.]+)px\)$/);
  return parts?Number(parts[1])/100*whole+Number(parts[2]+parts[3]):null;
}
/** A size the browser still words as calc(). A clip is never drawn, so its size is worked out; anything else is read from the drawing. */
export function laidOut(node:SVGGraphicsElement,property:'x'|'y'|'width'|'height',value:string):number{
  if(node.closest('clipPath')){
    const frame=node.ownerSVGElement!.getBoundingClientRect();
    const length=calcLength(value,property==='x'||property==='width'?frame.width:frame.height);
    if(length!==null)return length;
  }
  return node.getBBox()[property];
}
/** Copies an SVG subtree with every computed style, transform and CSS-set geometry written out, and hidden parts dropped. */
function inlineSvg(original:SVGElement):SVGElement{
  const clone=original.cloneNode(true) as SVGElement;
  const originals=[original,...Array.from(original.querySelectorAll('*'))];
  const copies=[clone,...Array.from(clone.querySelectorAll('*'))] as SVGElement[];
  const hidden:Element[]=[];
  originals.forEach((node,index)=>{
    const copy=copies[index],styles=getComputedStyle(node);
    if(styles.display==='none'){hidden.push(copy);return;}
    copy.removeAttribute('style');
    EXPORT_STYLE_PROPERTIES.forEach(property=>{const value=styles.getPropertyValue(property);
      // A filter element is named by the attribute, which the copy keeps.
      if(value&&!(property==='filter'&&value.startsWith('url(')))copy.style.setProperty(property,value);});
    if(node!==original&&/^(rect|circle|ellipse|image)$/.test(node.localName))GEOMETRY_PROPERTIES.forEach(property=>{
      const value=styles.getPropertyValue(property);
      if(/^-?[\d.]+(px|%)$/.test(value))copy.setAttribute(property,value.endsWith('px')?value.slice(0,-2):value);
      else if(value.includes('(')&&(property==='x'||property==='y'||property==='width'||property==='height'))copy.setAttribute(property,String(Math.round(laidOut(node as SVGGraphicsElement,property,value)*100)/100));
    });
    const transform=styles.getPropertyValue('transform');
    if(node!==original&&transform&&transform!=='none')copy.setAttribute('transform',transform);
  });
  hidden.forEach(node=>node.remove());
  return clone;
}
/** The rendered lines of an HTML text node, each with its own position, as SVG text. */
function htmlText(node:Text,element:HTMLElement,origin:DOMRect):SVGTextElement[]{
  const styles=getComputedStyle(element);
  let text=node.textContent??'';
  // A name cut short with an ellipsis exports as it reads on the page.
  if(styles.textOverflow==='ellipsis'&&element.scrollWidth>element.clientWidth){
    const context=document.createElement('canvas').getContext('2d');
    if(context){
      context.font=`${styles.fontWeight} ${styles.fontSize} ${styles.fontFamily}`;
      while(text.length>1&&context.measureText(text+'…').width>element.clientWidth)text=text.slice(0,-1);
      text=text.trimEnd()+'…';
    }
  }
  const lines:Array<{top:number;left:number;height:number;words:string[]}>=[];
  const range=document.createRange();
  let offset=0;
  for(const word of (node.textContent??'').split(/(\s+)/)){
    if(word.trim()){
      range.setStart(node,offset);range.setEnd(node,offset+word.length);
      const box=range.getClientRects()[0];
      if(box){
        const line=lines.find(item=>Math.abs(item.top-box.top)<box.height/2);
        if(line)line.words.push(word);else lines.push({top:box.top,left:box.left,height:box.height,words:[word]});
      }
    }
    offset+=word.length;
  }
  // The cut name is one line; it replaces whatever the full text measured as.
  if(text!==node.textContent&&lines.length)lines.splice(0,lines.length,{...lines[0],words:[text]});
  return lines.map(line=>{
    const out=document.createElementNS(SVG_NS,'text');
    out.setAttribute('x',String(Math.round((line.left-origin.left)*100)/100));
    // The alphabetic baseline sits about 78% of the way down a line's glyph box.
    out.setAttribute('y',String(Math.round((line.top-origin.top+line.height*.78)*100)/100));
    out.setAttribute('fill',styles.color);
    ['font-family','font-size','font-weight','font-style','letter-spacing','font-variant-numeric'].forEach(property=>out.style.setProperty(property,styles.getPropertyValue(property)));
    out.textContent=line.words.join(' ');
    return out;
  });
}
const INVERT_ID='ai-stats-invert';
/** Turns a black mark white. WebKit draws CSS filter functions on HTML images only, so in an SVG the same change is a filter element. */
function invertFilter(root:SVGSVGElement):string{
  if(!root.querySelector('#'+INVERT_ID)){
    const make=(name:string,attributes:Record<string,string>,...children:Element[])=>{const node=document.createElementNS(SVG_NS,name);
      for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);node.append(...children);return node;};
    root.prepend(make('defs',{},make('filter',{id:INVERT_ID,'color-interpolation-filters':'sRGB'},
      make('feComponentTransfer',{},...['R','G','B'].map(channel=>make('feFunc'+channel,{type:'table',tableValues:'1 0'}))))));
  }
  return INVERT_ID;
}
/**
 * One SVG for a chart whose frame is HTML: each layer's SVG nested at the place the browser laid it out,
 * and HTML names and lab marks drawn as SVG text and images, so the file shows the whole chart.
 */
function composeCanvas(canvas:HTMLElement):{root:SVGSVGElement;width:number;height:number}{
  const origin=canvas.getBoundingClientRect();
  const width=Math.round(origin.width),height=Math.round(origin.height);
  const root=document.createElementNS(SVG_NS,'svg');
  const opacityOf=(element:Element)=>{let value=1;for(let node:Element|null=element;node&&node!==canvas.parentElement;node=node.parentElement)value*=Number(getComputedStyle(node).opacity)||0;return value;};
  const place=(element:Element,out:Element)=>{const opacity=opacityOf(element);if(opacity<1)out.setAttribute('opacity',String(Math.round(opacity*1000)/1000));return out;};
  const walk=(parent:Element)=>{
    for(const child of Array.from(parent.children)){
      const styles=getComputedStyle(child);
      if(styles.display==='none'||child.localName==='style'||child.localName==='title')continue;
      if(child instanceof SVGSVGElement){
        const box=child.getBoundingClientRect(),nested=document.createElementNS(SVG_NS,'svg'),copy=inlineSvg(child);
        [['x',box.left-origin.left],['y',box.top-origin.top],['width',box.width],['height',box.height]].forEach(([name,value])=>nested.setAttribute(String(name),String(Math.round(Number(value)*100)/100)));
        nested.setAttribute('overflow','visible');
        for(const name of ['viewBox','preserveAspectRatio']){const value=child.getAttribute(name);if(value)nested.setAttribute(name,value);}
        nested.setAttribute('style',copy.getAttribute('style')??'');
        while(copy.firstChild)nested.appendChild(copy.firstChild);
        root.appendChild(place(child,nested));
        continue;
      }
      if(styles.visibility==='hidden')continue;
      if(child instanceof HTMLImageElement){
        const box=child.getBoundingClientRect(),image=document.createElementNS(SVG_NS,'image');
        image.setAttribute('href',child.getAttribute('src')??'');
        [['x',box.left-origin.left],['y',box.top-origin.top],['width',box.width],['height',box.height]].forEach(([name,value])=>image.setAttribute(String(name),String(Math.round(Number(value)*100)/100)));
        if(styles.filter==='invert(1)')image.setAttribute('filter',`url(#${invertFilter(root)})`);
        else if(styles.filter&&styles.filter!=='none')image.style.setProperty('filter',styles.filter);
        root.appendChild(place(child,image));
        continue;
      }
      for(const node of Array.from(child.childNodes))if(node.nodeType===Node.TEXT_NODE&&node.textContent?.trim())
        htmlText(node as Text,child as HTMLElement,origin).forEach(text=>root.appendChild(place(child,text)));
      walk(child);
    }
  };
  walk(canvas);
  return {root,width,height};
}
const KEY_ROW=23,KEY_COLUMN=290,KEY_GAP=28;
/** Where each part of a key goes: down the first column, then the next, with room for the widest number. */
export function keyLayout(rows:ReadonlyArray<{score:string;value:string}>,heads:{score:string;value:string},width:number){
  const columns=Math.min(rows.length,Math.max(1,Math.floor((width+KEY_GAP)/(KEY_COLUMN+KEY_GAP)))),perColumn=Math.ceil(rows.length/columns);
  const columnWidth=(width-(columns-1)*KEY_GAP)/columns;
  // Mono digits at 12px are 7.2px wide.
  const widest=(part:'score'|'value')=>Math.max(heads[part].length,...rows.map(row=>row[part].length))*7.2;
  const score=columnWidth-widest('value')-14,level=score-widest('score')-27;
  return {columns,perColumn,score,level,value:columnWidth,nameWidth:level-24,left:(column:number)=>column*(columnWidth+KEY_GAP)};
}
/**
 * The names under the plot, drawn as rows of color, name, level, score and value. Null where the plot already carries
 * all of that beside its lines, as it does on a wide screen.
 */
function drawKey(canvas:HTMLElement,width:number,top:number):{node:SVGGElement;height:number}|null{
  const key=canvas.closest('[data-chart-frame]')?.querySelector<HTMLElement>('.family-key'),beside=canvas.querySelector('.family-endpoint-value');
  if(!key||(getComputedStyle(key).display==='none'&&beside&&getComputedStyle(beside).display!=='none'))return null;
  const rows=[...key.querySelectorAll('button')].map(button=>{
    const [dot,name,score,value]=['i','span','b','small'].map(tag=>button.querySelector<HTMLElement>(`:scope>${tag}`)!);
    return {button,dot,name,score,value,level:score.querySelector('svg')};
  });
  const heads={score:key.dataset.score??'',value:key.dataset.value??''};
  const layout=keyLayout(rows.map(({score,value})=>({score:score.firstChild?.textContent??'',value:value.textContent??''})),heads,width);
  const node=document.createElementNS(SVG_NS,'g');node.setAttribute('transform',`translate(0 ${top})`);
  const write=(parent:Element,like:Element,text:string,x:number,y:number,end=false)=>{
    const out=document.createElementNS(SVG_NS,'text'),styles=getComputedStyle(like);
    out.setAttribute('x',String(Math.round(x*100)/100));out.setAttribute('y',String(y));out.setAttribute('fill',styles.color);if(end)out.setAttribute('text-anchor','end');
    ['font-family','font-size','font-weight','font-variant-numeric'].forEach(property=>out.style.setProperty(property,styles.getPropertyValue(property)));
    out.textContent=text;return parent.appendChild(out);
  };
  const nameLines=rows.map(({name})=>wrapCaption(name.textContent??'',layout.nameWidth+40,7));
  let height=0;
  for(let column=0;column<layout.columns;column++){
    const left=layout.left(column);let y=18;
    [heads.score,heads.value].forEach((head,index)=>write(node,rows[0].name,head,left+(index?layout.value:layout.score),y,true).setAttribute('fill',getComputedStyle(rows[0].value).color));
    for(let index=column*layout.perColumn;index<Math.min(rows.length,(column+1)*layout.perColumn);index++){
      const row=rows[index],group=document.createElementNS(SVG_NS,'g'),dot=document.createElementNS(SVG_NS,'circle');y+=KEY_ROW;
      const opacity=getComputedStyle(row.button).opacity;if(opacity!=='1')group.setAttribute('opacity',opacity);
      [['cx',left+4],['cy',y-4],['r',4]].forEach(([name,value])=>dot.setAttribute(String(name),String(value)));dot.setAttribute('fill',getComputedStyle(row.dot).backgroundColor);
      group.appendChild(dot);
      write(group,row.score,row.score.firstChild?.textContent??'',left+layout.score,y,true);
      write(group,row.value,row.value.textContent??'',left+layout.value,y,true);
      if(row.level){const level=inlineSvg(row.level);level.setAttribute('x',String(left+layout.level));level.setAttribute('y',String(y-8.5));group.appendChild(level);}
      nameLines[index].forEach((line,part)=>{if(part)y+=16;write(group,row.name,line,left+16,y);});
      node.appendChild(group);
    }
    height=Math.max(height,y+10);
  }
  return {node,height};
}
/** Room around the chart, so nothing in it touches the picture's edge and the title starts where the source line does. */
const EDGE=20,TOP=12;
/**
 * A self-contained copy of the chart: computed styles written inline, lab marks and (optionally) fonts
 * embedded, a background, and the source line underneath. It renders the same with no stylesheet.
 * A chart whose frame is HTML ([data-chart-canvas]) is composed from all of its layers, not just this SVG.
 */
export async function standaloneChartSvg(svg:SVGSVGElement,caption:string,options:{fonts?:boolean}={}):Promise<{text:string;width:number;height:number}>{
  const canvas=svg.closest<HTMLElement>('[data-chart-canvas]');
  let clone:SVGSVGElement,width:number,chartHeight:number;
  if(canvas)({root:clone,width,height:chartHeight}=composeCanvas(canvas));
  else{
    clone=inlineSvg(svg) as SVGSVGElement;
    const box=svg.viewBox.baseVal;
    width=Math.round(box?.width||svg.getBoundingClientRect().width);chartHeight=Math.round(box?.height||svg.getBoundingClientRect().height);
  }
  await Promise.all(Array.from(clone.querySelectorAll('image')).map(async image=>{
    const href=image.getAttribute('href');
    if(!href||!href.startsWith('/')){image.remove();return;}
    try{image.setAttribute('href',await assetDataUrl(href));}catch{image.remove();}
  }));
  const root=getComputedStyle(document.documentElement);
  const surface=root.getPropertyValue('--surface-0').trim()||'#090b0d',ink=root.getPropertyValue('--ink-1').trim()||'#c5cbc8';
  const key=canvas&&drawKey(canvas,width,chartHeight+8);
  if(key){clone.appendChild(key.node);chartHeight+=8+key.height;}
  const lines=wrapCaption(caption,width+EDGE*2);
  width+=EDGE*2;
  const height=TOP+chartHeight+28+lines.length*18;
  const namespace=SVG_NS;
  clone.setAttribute('xmlns',namespace);clone.setAttribute('viewBox',`${-EDGE} ${-TOP} ${width} ${height}`);
  clone.setAttribute('width',String(width));clone.setAttribute('height',String(height));
  clone.removeAttribute('style');clone.style.setProperty('font-family',"'Nebula Sans', 'Helvetica Neue', Arial, sans-serif");
  const background=document.createElementNS(namespace,'rect');
  background.setAttribute('x',String(-EDGE));background.setAttribute('y',String(-TOP));background.setAttribute('width',String(width));background.setAttribute('height',String(height));background.setAttribute('fill',surface);
  clone.insertBefore(background,clone.firstChild);
  if(options.fonts){
    try{
      const faces=await Promise.all(EXPORT_FONTS.map(async([family,url,weight])=>`@font-face{font-family:"${family}";src:url(${await assetDataUrl(url)}) format("woff2");font-weight:${weight};}`));
      const style=document.createElementNS(namespace,'style');style.textContent=faces.join('');
      clone.insertBefore(style,clone.firstChild);
    }catch{ /* The chart still exports with the fallback face. */ }
  }
  lines.forEach((line,index)=>{
    const text=document.createElementNS(namespace,'text');
    text.setAttribute('x','0');text.setAttribute('y',String(chartHeight+30+index*18));text.setAttribute('fill',ink);
    text.setAttribute('font-size','12');text.textContent=line;clone.appendChild(text);
  });
  return {text:new XMLSerializer().serializeToString(clone),width,height};
}
export async function downloadChartSvg(svg:SVGSVGElement,caption:string){
  const {text}=await standaloneChartSvg(svg,caption,{fonts:true});
  downloadText(text,'ai-stats-comparison.svg','image/svg+xml;charset=utf-8');
}
/** Without the embedded fonts, so the clipboard holds a chart-sized string rather than a quarter of a megabyte. */
export async function copyChartSvg(svg:SVGSVGElement,caption:string){
  const {text}=await standaloneChartSvg(svg,caption);
  await navigator.clipboard.writeText(text);
}
export async function downloadChartPng(svg:SVGSVGElement,caption:string){
  const {text,width,height}=await standaloneChartSvg(svg,caption,{fonts:true});
  const url=URL.createObjectURL(new Blob([text],{type:'image/svg+xml;charset=utf-8'}));
  try{
    const image=new Image();image.src=url;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=height*2;
    const context=canvas.getContext('2d');if(!context)throw new Error('Image export unavailable');
    context.scale(2,2);context.drawImage(image,0,0,width,height);
    const pngUrl=URL.createObjectURL(await canvasPngBlob(canvas));
    const link=document.createElement('a');link.download='ai-stats-comparison.png';link.href=pngUrl;link.click();
    setTimeout(()=>URL.revokeObjectURL(pngUrl),1000);
  }finally{URL.revokeObjectURL(url);}
}
/**
 * The address of the chart-only view of a comparison. It is a link, not an iframe snippet: the site's
 * headers (X-Frame-Options and frame-ancestors in public/_headers) let only this site frame its pages.
 */
export function chartOnlyUrl(href:string):string{
  const url=new URL(href);url.searchParams.set('embed','1');url.hash='';
  return url.href;
}
