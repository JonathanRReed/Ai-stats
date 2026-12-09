import {test,expect} from 'bun:test';import {normalizeValsBenchmark,normalizeBlueprintBench} from './direct-benchmarks.mjs';
const now='2026-10-03T16:00:00Z';
const proof={metadata:{slug:'proof_bench',version:'1.1',archived:false,total_models:1,models:['lab/model'],updated:'2026-10-01'},tasks:{overall:{'lab/model':{accuracy:99,provider:'Lab',compute_effort:'max',temperature:1,max_output_tokens:128000}}}};
test('ProofBench retains declared version, exact identities and evaluation conditions',()=>{
 const row=normalizeValsBenchmark(proof,'proofbench',now).records[0];expect(row.score).toBe(99);expect(row.unit).toBe('percent');expect(row.benchmarkVersion).toBe('v1.1');expect(row.conditions.reasoningEffort).toBe('max');expect(row.evaluatedAt).toBeNull();
});
test('ProofBench rejects incomplete and unreviewed releases',()=>{
 expect(()=>normalizeValsBenchmark({...proof,metadata:{...proof.metadata,total_models:2}},'proofbench',now)).toThrow();
 expect(()=>normalizeValsBenchmark({...proof,metadata:{...proof.metadata,version:'1.2'}},'proofbench',now)).toThrow();
});
const html='<h1>Blueprint-Bench 2</h1><table><tr><th></th><th>Model</th><th>Score</th></tr><tr><td>1</td><td>Human*</td><td>0.586</td></tr><tr><td>2</td><td><b>Model &amp; Agent</b></td><td>0.544</td></tr><tr><td>3</td><td>Other</td><td>0.000**</td></tr></table>';
test('Blueprint reads only the model scoreboard and preserves baseline-censored scores',()=>{
 const data=normalizeBlueprintBench(html,now);expect(data.records).toHaveLength(2);expect(data.records[0].label).toBe('Model & Agent');expect(data.records[0].score).toBe(.544);expect(data.records[1].conditions.scoreDisclosure).toContain('random baseline');expect(data.records[0].unit).toBe('points');
});
test('Blueprint accepts the tied ranks the publisher prints as T2, and still rejects other rank text',()=>{
 const tied='<h1>Blueprint-Bench 2</h1><table><tr><th></th><th>Model</th><th>Score</th></tr><tr><td>1</td><td>First</td><td>0.614</td></tr><tr><td>T2</td><td>Second</td><td>0.586</td></tr><tr><td>T2</td><td>Human*</td><td>0.586</td></tr><tr><td>4</td><td>Fourth</td><td>0.570</td></tr><tr><td>T37</td><td>Last</td><td>0.100**</td></tr></table>';
 const data=normalizeBlueprintBench(tied,now);
 expect(data.records.map((record:{label:string;score:number})=>[record.label,record.score])).toEqual([['First',.614],['Second',.586],['Fourth',.57],['Last',.1]]);
 expect(data.records[3].conditions.scoreDisclosure).toBe('at or below random baseline');
 for(const rank of ['T','2T','t2','T-2','Tie','=2','2.'])expect(()=>normalizeBlueprintBench(tied.replace('<td>T37</td>',`<td>${rank}</td>`),now)).toThrow('Invalid Blueprint-Bench row');
});
test('Blueprint rejects changed table shapes, duplicate systems and missing boards',()=>{
 expect(()=>normalizeBlueprintBench(html.replace('<th>Score</th>','<th>Accuracy</th>'),now)).toThrow();
 expect(()=>normalizeBlueprintBench(html.replace('Other','Model &amp; Agent'),now)).toThrow();
 expect(()=>normalizeBlueprintBench('<h1>Blueprint-Bench 2</h1>',now)).toThrow();
});
