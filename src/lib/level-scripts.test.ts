/** The scripts that a page carries as text, run as the browser gets them: with the page and nothing else in scope. */
import { describe, expect, test } from 'bun:test';
import { boardAtLevels, boardsScript, headScript, leadPacker } from './benchmark-level-leads';
import { benchmarkLead, formatGap, formatResult } from './benchmark-leaders';
import { buildCohorts, makeRun, type BenchmarkRun } from './benchmark-pages';
import { DEFAULT_OFF, LEVEL_ROWS, levelOut, NONE_OFF, type LevelsOff } from './levels';
import { LEVEL_EVENTS, LEVEL_LISTS, levelFile } from './max-reasoning-setting';
import { modelNameParts, modelTitle } from './model-name-parts';
import { parse, runInline } from './tiny-dom';

const DRAW = LEVEL_EVENTS[0], REST: LevelsOff = new Set(LEVEL_ROWS.filter((row) => row !== 'max'));
/** Recorded results, one set for each way a score is printed. */
const RECORDED: [BenchmarkRun['unit'], string, [name: string, value: number][]][] = [
  ['percent', '43.1% +0.9 points', [['Claude Opus 5.6 (max)', 43.0894487], ['GPT-6.3 Astra (xhigh)', 42.2202314], ['Claude Opus 5.6 (low)', 20.2616798], ['Gemini 4 Neon (high)', 9.10131068]]],
  ['points', '65 +4', [['Claude Opus 5.6 (max)', 65], ['Claude Opus 5.6 (xhigh)', 62], ['GPT-6.3 Astra (max)', 61], ['Gemini 4 Neon (xhigh)', 59]]],
  ['native', '16,843 +11,163', [['Claude Opus 5.6 (max)', 16843.41], ['Claude Opus 5.6 (high)', 16484.2067], ['GPT-6.3 Astra (high)', 5680.258], ['Muse Wonder', 5018.52]]],
  ['native', '1.93 +0.01', [['Claude Opus 5.6 (max)', 1.93], ['GPT-6.3 Astra (max)', 1.9233], ['GPT-6.3 Astra (high)', 1.92], ['Kimi K3.2', 1.8717]]],
];
const board = (unit: BenchmarkRun['unit'], rows: [string, number][]) => buildCohorts(rows.map(([modelName, value], index) => makeRun({
  id: String(index), modelKey: modelName, modelName, lab: null, modelPath: index ? null : '/models/first', value, stderr: null, unit, metric: 'Score', version: null, conditions: null,
  releaseDate: `2026-0${index + 1}-01`, evaluationDate: null, sourceName: null, sourceUrl: null })), () => true)[0];

describe('the head of a benchmark page', () => {
  test('prints each unit as the build does, at every choice it can open on', () => {
    for (const [unit, printed, rows] of RECORDED) {
      const cohort = board(unit, rows), packer = leadPacker(true), picks = packer.rows(cohort), script = headScript(packer.names, LEVEL_EVENTS);
      for (const choice of [NONE_OFF, new Set(['low']) as LevelsOff, new Set(['max', 'xhigh']) as LevelsOff, REST]) {
        const page = parse('<dl class="bench-lead"><div data-leader><dt>Leader</dt><dd></dd></div><div data-score><dt>Score</dt><dd></dd></div><div data-gap><dt>Gap</dt><dd></dd></div></dl>'), head = page.children[0];
        head.dataset.k = JSON.stringify(picks); head.dataset.u = unit;
        runInline(script, page, { off: [...choice] }, { levelOut }).send(DRAW);
        const lead = benchmarkLead(boardAtLevels(cohort, choice))!, gap = formatGap(lead), say = (name: string) => page.querySelector(`[data-${name}] dd`)!.textContent;
        expect(say('leader')).toBe(modelTitle(lead.parts) + (lead.parts.effort ? ` ${lead.parts.effort}` : ''));
        expect(say('score')).toBe(formatResult(lead.leader.value, unit));
        expect(say('gap').trim()).toBe(gap ? `${gap} ${gap === 'Tie' ? 'with' : 'over'} ${modelTitle(modelNameParts(lead.second!.modelName))}` : '');
        expect(page.querySelector('[data-gap]')!.hidden).toBe(!gap);
        if (choice === NONE_OFF) expect(`${say('score')} ${gap}`).toBe(printed);
      }
    }
  });
  test('says when no level is left, and comes back', () => {
    const packer = leadPacker(true), cohort = board(...([RECORDED[0][0], RECORDED[0][2]] as const)), choice = { off: [...LEVEL_ROWS] as string[] };
    const page = parse('<dl class="bench-lead"><div data-leader><dd></dd></div><div data-score><dd></dd></div><div data-gap><dd></dd></div></dl>');
    Object.assign(page.children[0].dataset, { k: JSON.stringify(packer.rows(cohort)), u: 'percent' });
    const run = runInline(headScript(packer.names, LEVEL_EVENTS), page, choice, { levelOut, levelsOff: () => choice.off });
    run.send(DRAW);
    expect([page.textContent.trim(), page.querySelector('[data-score]')!.hidden]).toEqual(['None at these levels', true]);
    choice.off = [...DEFAULT_OFF];
    run.send(DRAW);
    expect(page.textContent).toContain('GPT-6.3 Astra Xhigh'.replace('Xhigh', 'Extra high'));
  });
});

describe('the chart of best scores', () => {
  const page = () => parse(`<figure class="bench-figure" data-higher="1"><svg data-right="900"><circle class="bench-step-run out" data-i="0" data-l="max s" data-name="Alpha 60%" data-reading="Alpha" cx="100" cy="80" /><circle class="bench-step-run out" data-i="1" data-l="max s" data-name="Beta 70%" data-reading="Beta" cx="300" cy="60" /><path class="bench-step-line" d="" /><text class="bench-step-callout"></text><text class="bench-step-none">No dated run at these levels</text></svg><details class="bench-records" hidden><summary></summary><table><tbody><tr data-i="0" hidden></tr><tr data-i="1" hidden></tr></tbody></table></details></figure>`);
  test('draws the line for a level that comes on, and says so when no dated run is left', () => {
    const now = page(), choice = { off: [] as string[] }, run = runInline(boardsScript(LEVEL_EVENTS), now, choice, { levelOut, levelsOff: () => choice.off }), at = (part: string) => now.querySelector(part)!;
    const state = () => [at('.bench-step-line').getAttribute('d'), at('.bench-step-callout').textContent, at('.bench-step-none').className.includes('out'), at('.bench-records').hidden, now.querySelectorAll('.bench-step-record').length];
    run.send(DRAW);
    expect(state()).toEqual(['M100,80H300V60H900', 'Beta 70%', true, false, 2]);
    expect(at('summary').textContent).toBe('2 record-setting runs, as a table');
    choice.off = [...DEFAULT_OFF];
    run.send(DRAW);
    expect(state()).toEqual(['', '', false, true, 0]);
  });
});

describe("Home's lists", () => {
  const item = (of: string, level: string) => `<li data-of="${of}" data-l="${level}">${of} ${level}</li>`, none = '<li data-none><span data-why></span><button data-again hidden>Try again</button><button data-levels-default>Back to default</button></li>';
  const html = `<label><span>High</span><input value="high" /></label><ul data-pick="1" data-rows="labs"><template data-rows="labs">${item('A', 'max s')}${item('A', 'high')}${none}</template>${item('A', 'high')}</ul>`;
  const file = `<template data-rows="labs">${item('A', 'max s')}${item('A', 'high')}${item('A', 'low')}${none}</template>`;
  const open = (saved: string | undefined, answers: (string | Error)[]) => {
    const page = parse(html), choice = { off: saved?.split(' ') ?? [...DEFAULT_OFF] as string[], html: saved === undefined ? {} as Record<string, string> : { off: saved } };
    let asked = 0;
    const run = runInline(LEVEL_LISTS, page, choice, { levelOut, levelsOff: () => choice.off, levelFile: async () => { const answer = answers[asked++]; if (typeof answer !== 'string') throw answer; return answer; } }), list = page.querySelector('ul')!;
    const settle = () => new Promise((done) => setTimeout(done));
    return { list, document: run.document, asked: () => asked, settle, draw: () => run.send(DRAW), click: (part: string) => run.send('click', list.querySelector(part)!),
      shown: () => list.children.filter(({ tag }) => tag !== 'template').map((row) => row.querySelectorAll('span').length ? row.querySelector('span')!.textContent : row.textContent).join(), waits: () => 'wait' in list.dataset,
      choose: (off: string[], data: Record<string, string>) => { choice.off = off; for (const name of ['off', 'max']) delete run.documentElement.dataset[name]; Object.assign(run.documentElement.dataset, data); run.send(DRAW); } };
  };
  test('hold the default and Max on themselves, and ask for nothing', () => {
    const page = open(undefined, []);
    page.draw();
    expect(page.shown()).toBe('A high');
    page.choose([], { max: '1' });
    expect([page.shown(), page.asked()]).toEqual(['A max s', 0]);
    page.choose([...DEFAULT_OFF], {});
    expect([page.shown(), page.asked()]).toEqual(['A high', 0]);
  });
  test('wait for the file at any other choice, then keep it', async () => {
    const page = open('high max persistent', [file]);
    page.draw();
    expect([page.waits(), page.asked()]).toEqual([true, 1]);
    await page.settle();
    expect([page.waits(), page.shown()]).toEqual([false, 'A low']);
    page.choose([...DEFAULT_OFF], {});
    expect(page.shown()).toBe('A high');
    page.choose(['high', ...DEFAULT_OFF], { off: 'high' });
    expect([page.shown(), page.asked()]).toEqual(['A low', 1]);
  });
  test('show each model once when they are drawn halfway through being read', async () => {
    for (const [saved, shown] of [[undefined, 'A high,B high'], ['max', 'A max s,B max s'], ['high max persistent', 'A low,B low']] as const) {
      const rows = (levels: string[]) => ['A', 'B'].flatMap((of) => levels.map((level) => item(of, level))).join('') + none;
      const page = open(saved === 'max' ? undefined : saved, [`<template data-rows="labs">${rows(['max s', 'high', 'low'])}</template>`]), { list } = page, [late] = parse(item('B', 'high')).children;
      list.dataset.pick = '2';
      list.querySelector('template')!.innerHTML = rows(['max s', 'high']);
      page.document.readyState = 'loading';
      if (saved === 'max') page.choose([], { max: '1' }); else page.draw();
      await page.settle();
      // The style sheet keeps a list with no `data-picked` out of sight at any choice but the default.
      expect([page.shown(), 'picked' in list.dataset]).toEqual(['A high', false]);
      list.append(late);
      list.parent!.append(parse('<script></script>').children[0]);
      page.draw();
      expect(page.shown()).toBe(shown);
    }
  });
  test('say so when the file fails, and try again on request', async () => {
    const page = open('high max persistent', [new Error('offline'), file]);
    page.draw();
    await page.settle();
    expect([page.waits(), page.shown(), page.list.querySelectorAll('[data-again]').at(-1)!.hidden]).toEqual([false, 'The rows for your levels could not load.', false]);
    page.click('li [data-again]');
    expect(page.waits()).toBe(true);
    await page.settle();
    expect([page.shown(), page.asked()]).toEqual(['A low', 2]);
  });
});

test("a page's file is asked for once, and again after a failure", async () => {
  const start = (answers: Response[]) => {
    let asked = 0;
    const read = () => (run.window.levelFile as () => Promise<string>)();
    const run = runInline(levelFile('/rows'), parse('<details data-levels></details>'), { off: [] }, { fetch: async () => answers[asked++], levelFile: () => read() });
    return { asked: () => asked, read };
  };
  const plain = start([new Response('rows')]);
  expect(plain.asked()).toBe(0);
  expect([await plain.read(), await plain.read(), plain.asked()]).toEqual(['rows', 'rows', 1]);
  const broken = start([new Response('', { status: 503 }), new Response('rows')]);
  expect(await broken.read().catch((error: Error) => error.message)).toBe('503');
  expect([await broken.read(), broken.asked()]).toEqual(['rows', 2]);
});
