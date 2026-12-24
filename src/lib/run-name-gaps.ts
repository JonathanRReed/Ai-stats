/**
 * Names in the benchmark sources that look like a current model and reach no model page. The refresh prints them
 * in its job summary, so somebody can read each one and add it to run-identities.ts, or to LEFT_OUT with a reason.
 * Nothing here joins a run to a model.
 */
import { nameOf, type NamedRuns } from './model-results';
import { splitAaName } from './task-sources';

const PREVIEW = 'the publisher calls it a preview', LARGE_4 = 'may be the preview of 2026-10-06', HOST = 'names the host that served it';
const AGENT = 'run through another agent', LEVEL_IN_NAME = 'the level is only in the name';
const MATHARENA = {
  'mistral/mistral_5_flash': PREVIEW, 'mistral/mistral_5_nano': PREVIEW,
  'deepseek/deepseek_v41_flash_1214-claude-cloudflare': AGENT, 'deepseek/deepseek_v41_flash_1017-dsh': AGENT,
};
/** Read by hand and kept apart, by source, with the reason. */
export const LEFT_OUT: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'apex-agents': {
    'gemini/gemini-4-hydrogen-eap': 'early access', 'responses/halo-alpha': 'a code name', 'inkling-small-1102-rc17': 'a release candidate', 'mistral-large-4': LARGE_4,
  },
  'gdp-pdf': { 'Mistral Large 4': LARGE_4 },
  livebench: { 'mistral-large-4-high': LARGE_4, 'grok-4.7-xhigh': LEVEL_IN_NAME },
  'livebench-v2': { 'mistral-5-flash': PREVIEW, 'mistral-5-nano': PREVIEW, 'nemotron-super-vl-3.5-nvfp4': 'a quantized copy' },
  'llm-chess': { 'gpt-6-luna-max': LEVEL_IN_NAME, 'deepseek-v4.1-flash-1214-max': LEVEL_IN_NAME },
  'lmarena-text': { 'Mistral Large 4': LARGE_4 },
  'lmarena-vision': { 'Mistral Large 4': LARGE_4 },
  'matharena-arxivmath': MATHARENA,
  'matharena-brokenarxiv': MATHARENA,
  proofbench: { 'mistralai/mistral-large-4': LARGE_4 },
  'terminal-bench': { 'Mistral Large 4': 'dated 2026-10-06, the preview' },
  'vals-finance-agent': { 'mistralai/mistral-large-4': PREVIEW },
  weirdml: { 'moonshotai/kimi-k3.1-pro': HOST, 'deepseek/deepseek-v4.1-flash-1017': HOST, 'mistralai/mistral-large-4-0': 'dated 2026-10-06, the preview' },
};

const LEVEL = '(?:non-reasoning|none|minimal|low|medium|high|x-?high|max|persistent|unknown)';
/** A name down to its letters and digits, without its lab, its level or the first word some publishers drop. */
const plain = (name: string): string => name.toLowerCase().replace(/^[\w.-]+\//, '').replace(/\s*\([^()]*\)$/, '')
  .replace(new RegExp(`[_ -]${LEVEL}(?:[ -]effort)?$`), '').replace(/^(?:claude|amazon|tencent)[ -]/, '').replace(/[^a-z0-9+]/g, '');

export function unmatchedRunNames(records: { name: string; current: boolean }[], sources: NamedRuns[], paths: ReadonlyMap<string, string>): string[] {
  const models = new Map(records.filter(({ current }) => current).map((record) => splitAaName(record.name).name).map((name) => [plain(name), name]));
  return [...new Set(sources.flatMap(({ sourceKey, records: rows }) => rows.flatMap((row) => {
    const model = models.get(plain(row.modelId)) ?? models.get(plain(row.label));
    return !model || paths.has(row.systemId) || LEFT_OUT[sourceKey]?.[nameOf(row)] ? [] : [`${sourceKey}: ${nameOf(row)} (${model}?)`];
  })))];
}
