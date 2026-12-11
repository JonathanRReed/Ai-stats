// Offline import of the published forced-choice study. V1 has its own sync and model bindings.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const commit = '13f3905e5edab8fac42cce80c618de22b571e912';
const read = file => JSON.parse(execFileSync('git', ['-C', process.argv[2], 'show', commit + ':src/data/' + file], { encoding: 'utf8', maxBuffer: 2_000_000 }));
const study = read('v2Forced.generated.json');
const bank = read('v2Results.generated.json');
assert.equal(study.fixture, false);
assert.equal(bank.fixture, false);
assert.equal(study.provenance.scoring, bank.scoring);
const plan = study.provenance.plans.find(plan => plan.name === 'forced');
assert.equal(study.models.length, plan.models);
assert.equal(new Set(study.models.map(model => model.model)).size, plan.models);
const questions = bank.questions.map(({ id, axis, theme, neg, pos }) => ({
  id, axis, theme, neg, pos, counts: { neg: 0, pos: 0, order: 0, missing: 0 },
}));
const byId = new Map(questions.map(question => [question.id, question]));
assert.equal(byId.size, 160);
for (const model of study.models) {
  const seen = new Set();
  for (const { forced, questions, count } of model.transitions.ribbons) {
    assert.equal(questions.length, count);
    for (const id of questions) {
      const question = byId.get(id);
      assert(question && !seen.has(id) && Object.hasOwn(question.counts, forced));
      seen.add(id);
      question.counts[forced]++;
    }
  }
  assert.equal(seen.size, byId.size);
}
const snapshot = {
  version: '2.1', commit, scoring: bank.scoring, bankHash: bank.bankHash, planHash: plan.hash,
  date: plan.dates.at(-1), models: plan.models, questions,
};
writeFileSync(new URL('../public/data/polibench-2-1.json', import.meta.url), JSON.stringify(snapshot, null, 2) + '\n');
