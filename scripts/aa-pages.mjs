/**
 * Artificial Analysis shows three things on its public pages that its free API leaves out: time and tokens
 * per Intelligence Index task, and the context window. Two pages are read at most once a day, and nothing else is kept from
 * them. Models carry the same IDs as the API, so nothing is matched by name.
 */
/** The one switch. False stops the reads and takes these values off the site on the next build. */
export const AA_PAGES_ENABLED = true;
export const AA_LEADERBOARD_URL = 'https://artificialanalysis.ai/leaderboards/models';
export const AA_MODELS_URL = 'https://artificialanalysis.ai/models';
export const AA_PAGES_SCHEMA = 1;
/** A run this soon after the last good one keeps the snapshot instead of asking again. */
export const MIN_HOURS_BETWEEN_READS = 20;
/** Fewer than this means the page changed shape, not that the publisher dropped its models. */
const MIN_MODELS = 100, MIN_TIMED = 40;
/** Below this share of the last snapshot's models, keep the last one and report it. */
const MIN_KEPT = 0.7;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
const text = value => typeof value === 'string' && value.trim() && !value.startsWith('$') ? value.trim() : null;

/** The page's data stream, joined from the script chunks it arrives in. */
export function pageStream(html) {
  let stream = '';
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/gs)) stream += JSON.parse(match[1]);
  return stream;
}

/** The end of the JSON object that opens at `start`, or -1 when it never closes. */
function objectEnd(source, start) {
  let depth = 0, quoted = false;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (quoted) { if (char === '\\') index++; else if (char === '"') quoted = false; }
    else if (char === '"') quoted = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return index + 1;
  }
  return -1;
}

/** Every model object in the stream, keyed by the publisher's ID. Repeats of one model are merged, first value kept. */
export function modelsInStream(stream) {
  const models = new Map();
  let from = 0;
  for (;;) {
    const start = stream.indexOf('{"id":"', from);
    if (start < 0) return models;
    from = start + 7;
    if (!ID.test(stream.slice(from, from + 36))) continue;
    const end = objectEnd(stream, start);
    if (end < 0) continue;
    let model;
    try { model = JSON.parse(stream.slice(start, end)); } catch { continue; }
    from = end;
    models.set(model.id, { ...model, ...models.get(model.id) });
  }
}

/** Both pages as one validated snapshot. Throws when either page no longer holds what it should. */
export function normalizeAaPages({ leaderboard, models: modelsPage, fetchedAt }) {
  if (!Number.isFinite(Date.parse(fetchedAt))) throw new Error('Artificial Analysis pages need a read time');
  const board = modelsInStream(pageStream(leaderboard)), detail = modelsInStream(pageStream(modelsPage));
  const records = [];
  let models = 0;
  for (const [id, row] of board) {
    const name = text(row.name), more = detail.get(id) ?? {};
    if (!name) continue;
    const output = more.intelligenceIndexOutputTokensPerTask ?? {};
    const record = {
      id, name,
      contextWindowTokens: positive(row.contextWindowTokens),
      secondsPerTask: positive(row.intelligenceIndexTimePerTask),
      inputTokensPerTask: positive(more.intelligenceIndexInputTokensPerTask),
      outputTokensPerTask: positive(output.output),
      reasoningTokensPerTask: positive(output.reasoning),
    };
    // Reasoning is a part of the output, so a part larger than its whole is a misread.
    if (record.reasoningTokensPerTask !== null && (record.outputTokensPerTask === null || record.reasoningTokensPerTask > record.outputTokensPerTask * 1.001)) {
      throw new Error('Artificial Analysis reasoning tokens exceed output tokens for ' + name);
    }
    models += 1;
    // Only a model with something to show is kept.
    if (record.contextWindowTokens !== null || record.secondsPerTask !== null || record.outputTokensPerTask !== null) records.push(record);
  }
  if (models < MIN_MODELS) throw new Error('Artificial Analysis leaderboard held only ' + models + ' models');
  if (records.filter(record => record.secondsPerTask !== null).length < MIN_TIMED) throw new Error('Artificial Analysis leaderboard no longer lists time per task');
  if (!records.some(record => record.outputTokensPerTask !== null)) throw new Error('Artificial Analysis models page no longer lists tokens per task');
  if (!records.some(record => record.contextWindowTokens !== null)) throw new Error('Artificial Analysis leaderboard no longer lists context windows');
  records.sort((a, b) => a.id < b.id ? -1 : 1);
  return { schemaVersion: AA_PAGES_SCHEMA, source: 'Artificial Analysis', sourceUrls: [AA_LEADERBOARD_URL, AA_MODELS_URL], fetchedAt, records };
}

export const readIsDue = (previous, now) => !previous || now - Date.parse(previous.fetchedAt) >= MIN_HOURS_BETWEEN_READS * 3_600_000;

/** A new snapshot, or the previous one when it is recent or the new read lost most of its models. */
export function acceptAaPages(previous, next) {
  if (previous && next.records.length < previous.records.length * MIN_KEPT) {
    throw new Error('Artificial Analysis pages fell from ' + previous.records.length + ' to ' + next.records.length + ' models');
  }
  return next;
}
