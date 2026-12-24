/**
 * One model, lit everywhere it is listed. Any row on the page can carry `data-family="Claude Opus 5.6"`; a chart lights
 * the rows of the family it is showing, and hears which row the visitor points at or tabs to.
 */
let lit:string|null=null;
export function lightFamily(family:string|null):void{
 if(family===lit||typeof document==='undefined')return;
 lit=family;
 document.querySelectorAll<HTMLElement>('[data-family]').forEach(row=>{
  if(family!==null&&row.dataset.family===family)row.dataset.lit='';else delete row.dataset.lit;
 });
}
/** Calls back with a family while one of its rows is under the pointer or holds focus, and with null after. */
export function watchFamilyRows(onFamily:(family:string|null)=>void):()=>void{
 const familyOf=(target:EventTarget|null)=>target instanceof Element?target.closest<HTMLElement>('[data-family]')?.dataset.family??null:null;
 let current:string|null=null;
 const settle=(family:string|null)=>{if(family!==current){current=family;onFamily(family);}};
 const over=(event:PointerEvent)=>{if(event.pointerType!=='touch')settle(familyOf(event.target));};
 const focus=(event:FocusEvent)=>settle(familyOf(event.target));
 const blur=(event:FocusEvent)=>{if(!familyOf(event.relatedTarget))settle(null);};
 document.addEventListener('pointerover',over);document.addEventListener('focusin',focus);document.addEventListener('focusout',blur);
 return()=>{document.removeEventListener('pointerover',over);document.removeEventListener('focusin',focus);document.removeEventListener('focusout',blur);};
}
