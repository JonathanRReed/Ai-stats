/**
 * Publishers write a model as an id ("anthropic/claude-opus-5") or with its level in the name ("Claude Fable 5.1 Max
 * Effort"). Readers see the name the site uses, and only when the two are spelled the same. This is spelling alone: it
 * links nothing, and a run is matched to one of our models only by the reviewed lists (run-identities.ts).
 */
import { modelNameParts } from './model-name-parts';

/** An id: no spaces, joined with "-", "/" or "_", and either no capitals or a lab in front. */
const SOURCE_ID = /^(?=.*[-/_])(?:[^\sA-Z]+|\S+\/\S+)$/;
export const isSourceId = (text: string): boolean => SOURCE_ID.test(text);
const spelling = (name: string) => name.toLowerCase().replaceAll('+', ' plus ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The names the site uses, by spelling. A name it only has for a preview could be another model than the one published. */
export function siteNames(names: Iterable<string>): ReadonlyMap<string, string> {
  const known = new Map<string, string>();
  for (const name of names) {
    const { model, qualifiers } = modelNameParts(name);
    if (!known.has(spelling(model)) && !qualifiers.some((part) => /preview|beta/i.test(part))) known.set(spelling(model), model);
  }
  return known;
}

/** "GPT-5.6 Sol Max Effort" and "claude-haiku-5-5-max-effort", as LiveBench writes them. */
const WORDED = /[\s-]+(?:thinking[\s-]+)?(minimal|low|medium|x-?high|high|max|persistent)[\s-]effort$/i;
/** The name to show for a recorded one. `stated` is the level the run itself gives, the only other proof that a last "-max" is one. */
export function siteModelName(recorded: string, known: ReadonlyMap<string, string>, stated?: string | null): string {
  const worded = recorded.match(WORDED), withLevel = (name: string, level: string) => `${name} (${level.toLowerCase().replace('-', '')})`;
  if (!isSourceId(recorded)) return worded ? withLevel(recorded.slice(0, worded.index), worded[1]) : recorded;
  const id = spelling(recorded.slice(recorded.lastIndexOf('/') + 1)), whole = known.get(id);
  if (whole) return whole;
  const level = worded?.[1] ?? (stated && id.endsWith(`-${stated}`) ? stated : null);
  const base = level && known.get(worded ? id.replace(WORDED, '') : id.slice(0, -level.length - 1));
  return base ? withLevel(base, level) : recorded;
}
