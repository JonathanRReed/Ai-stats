import {expect,test} from 'bun:test';
import {modelBrowserTableColumns,selectBrowserModels,validateBrowserPayload} from './model-browser';
import {createCardMarkup,createTableHeaderMarkup,createTableRowMarkup} from '../components/dashboard/client/model-markup';
import type {AaModel} from './supabase';
test('full browser keeps free and missing-price models while ordering measured current records',()=>{
 const rows=[{id:'paid',name:'Paid',aa_intelligence_index:40,price_1m_input_tokens:1},{id:'free',name:'Free',aa_intelligence_index:60,price_1m_input_tokens:0},{id:'unknown',name:'Unknown price',aa_intelligence_index:50,price_1m_input_tokens:null},{id:'old',name:'Old',aa_intelligence_index:90,current_source_member:false}].map(r=>({last_seen:'2026-10-15T00:00:00Z',current_source_member:true,...r})) as AaModel[];
 expect(selectBrowserModels(rows,Date.parse('2026-10-15T12:00:00Z')).map(r=>r.id)).toEqual(['free','unknown','paid']);
});
test('browser snapshot validation rejects malformed and duplicated records',()=>{
 expect(validateBrowserPayload({schemaVersion:'ai-stats-model-browser.v1',models:[{id:'a',name:'A'}]})).toHaveLength(1);
 for(const models of [[{id:'a'}],[{id:'a',name:'A'},{id:'a',name:'B'}]])expect(()=>validateBrowserPayload({schemaVersion:'ai-stats-model-browser.v1',models})).toThrow();
 expect(()=>validateBrowserPayload({models:[]})).toThrow();
});
test('opening the browser loads the complete snapshot with a visible failure and retry path',async()=>{
 // The browser loader moved from Dashboard.astro into the dashboard client module; the retry button is in ModelBrowserSection.astro.
 const source=await Bun.file(new URL('../components/dashboard/client/dashboard-client.ts',import.meta.url)).text();
 const section=await Bun.file(new URL('../components/dashboard/ModelBrowserSection.astro',import.meta.url)).text();
 expect(source).toContain("fetch('/api/model-browser.json'");
 expect(source).toContain("browserDisclosure?.addEventListener('toggle'");
 expect(source).toContain('Only the initial preview is shown.');
 expect(section).toContain('Retry model list');
});
test('search and sorting use all records while rendering only the requested page',async()=>{
 const {browserPage}=await import('./model-browser');
 const rows=Array.from({length:700},(_,i)=>({id:String(i),name:'Model '+i,aa_intelligence_index:i,price_1m_input_tokens:i===0?null:i===1?0:i}));
 const first=browserPage(rows,'','intelligence','desc',12);
 expect(first.total).toBe(700);expect(first.rows).toHaveLength(12);expect(first.rows[0].id).toBe('699');
 expect(browserPage(rows,'Model 699','intelligence','desc',12).rows[0].id).toBe('699');
 expect(browserPage(rows,'','inputPrice','asc',12).rows[0].id).toBe('1');
 expect(browserPage(rows,'','inputPrice','asc',700).rows.at(-1)?.id).toBe('0');
 expect(browserPage(rows,'','intelligence','desc',24).rows).toHaveLength(24);
 expect(rows[0].id).toBe('0');
});

test('browser cards omit missing specs and keep recorded specs', () => {
 const missing = createCardMarkup({id:'a', name:'A', openrouter_id:'route'});
 for (const label of ['Specs', 'Context', 'Max output']) expect(missing).not.toContain('>'+label+'<');
 const context = createCardMarkup({id:'a', name:'A', litellm_max_input_tokens:128000});
 expect(context).toContain('>Specs<');
 expect(context).toContain('>128K<');
 expect(context).not.toContain('>Max output<');
 const output = createCardMarkup({id:'a', name:'A', max_output_tokens:16000});
 expect(output).toContain('>16K<');
 expect(output).not.toContain('>Context<');
});

test('optional table columns follow all browsable models, including scores of zero', () => {
 const initial = {id:'a', name:'A', openrouter_context_length:0, mmlu_pro:null, gpqa:null};
 const later = {id:'b', name:'B', context_window:128000, mmlu_pro:0, gpqa:0.5};
 const emptyColumns = modelBrowserTableColumns([initial]);
 expect(emptyColumns).toEqual({context:false, mmlu:false, gpqa:false});
 expect(createTableHeaderMarkup(emptyColumns).match(/<th /g)).toHaveLength(6);
 expect(createTableRowMarkup(initial, emptyColumns).match(/<td /g)).toHaveLength(6);
 const populatedColumns = modelBrowserTableColumns([initial, later]);
 expect(createTableHeaderMarkup(populatedColumns).match(/<th /g)).toHaveLength(9);
 expect(createTableRowMarkup(initial, populatedColumns).match(/<td /g)).toHaveLength(9);
 expect(modelBrowserTableColumns([initial, {...later, gpqa:null}])).toEqual({context:true, mmlu:true, gpqa:false});
 const row = createTableRowMarkup(later, populatedColumns);
 for (const value of ['128K', '0.0%', '50.0%']) expect(row).toContain('>'+value+'<');
});
