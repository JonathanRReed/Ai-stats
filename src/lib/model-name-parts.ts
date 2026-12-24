/**
 * A recorded name such as "Claude Opus 5.6 (Max, Default Fallback)" split for display into the model, its
 * effort level and any qualifier that changes what was measured. The recorded name stays on the record:
 * these parts never join one source to another.
 */
export type ModelNameParts = {
  model: string;
  /** "Max", "Extra high", "Non-reasoning, high". Null when the name records none. */
  effort: string | null;
  /** 0 for no reasoning up to 6 for Max and Persistent. Null when there is no level to draw. */
  effortStep: number | null;
  /** "Preview", "Sep '25", "Pre-RL Checkpoint", in recorded order. */
  qualifiers: string[];
};

const STEPS: Record<string, number> = { minimal: 1, low: 2, medium: 3, high: 4, xhigh: 5, max: 6, persistent: 6 };
/**
 * "Default Fallback" is how the lab's own router behaved, on every current Claude record, so it tells no two
 * records apart. Epoch AI writes "unknown" where the level was not recorded, which is a missing value.
 */
const NOISE = /^(default fallback|unknown( thinking)?)$/i;
export const isNoise = (part: string): boolean => NOISE.test(part);
/** Epoch AI and some publishers word the same levels differently: "High reasoning", "no thinking", "none". */
const NO_REASONING = /^(non-reasoning|no thinking|none)$/i;
const REASONING = /^(reasoning|thinking)$/i;
/** A thinking budget sets the effort without naming a level, so there is no step to draw. */
const BUDGET = /^\d+k thinking$/i;
/** PostTrainBench writes "GPT 6.3 (Astra)". The bracket holds the rest of the name, not a setting. */
const NAME_IN_BRACKETS = /^(GPT[ -][\d.]+) \((Astra|Sol|Terra|Luna)\)/i;
/** "Max". "xhigh" is a setting's name, not a word. */
const levelWord = (key: string) => key === 'xhigh' ? 'Extra high' : key.charAt(0).toUpperCase() + key.slice(1);

export function modelNameParts(name: string): ModelNameParts {
  let model = name.trim().replace(NAME_IN_BRACKETS, '$1 $2');
  const groups: string[] = [];
  for (let match; (match = model.match(/\s*\(([^()]*)\)$/)); ) {
    groups.unshift(match[1]);
    model = model.slice(0, match.index).trim();
  }
  if (!model) return { model: name.trim(), effort: null, effortStep: null, qualifiers: [] };
  let level: string | null = null, step: number | null = null, mode: 'Reasoning' | 'Non-reasoning' | null = null;
  const qualifiers: string[] = [];
  for (const part of groups.flatMap((group) => group.split(',')).map((text) => text.trim()).filter(Boolean)) {
    const key = part.toLowerCase().replace(/ (reasoning|thinking)$/, '');
    if (!level && (Object.hasOwn(STEPS, key) || BUDGET.test(part))) { level = BUDGET.test(part) ? part : levelWord(key); step = STEPS[key] ?? null; }
    else if (!mode && NO_REASONING.test(part)) mode = 'Non-reasoning';
    else if (!mode && REASONING.test(part)) mode = 'Reasoning';
    else if (!NOISE.test(part)) qualifiers.push(part);
  }
  // A level already says the model reasons. Without reasoning, the level is a separate setting and both stay.
  const effort = mode === 'Non-reasoning' ? (level ? `Non-reasoning, ${level.toLowerCase()}` : mode) : level ?? mode;
  const effortStep = mode === 'Non-reasoning' ? 0 : step;
  return { model: displayLevel(model), effort, effortStep, qualifiers };
}

/** Sources write one setting as "Xhigh", "xhigh" and "xHigh". Readers see one spelling. */
export const displayLevel = (text: string): string => text.replace(/\bx-?high\b/gi, (word) => word === word.toLowerCase() ? 'extra high' : 'Extra high');
/** A recorded name for reading, brackets kept: "Claude Opus 5.6 (Extra high)". Never use it to join or look up a record. */
export const displayName = (name: string): string => displayLevel(name.replace(/\s*\(([^()]*)\)$/, (_, inside: string) => {
  const kept = inside.split(',').map((part) => part.trim()).filter((part) => part && !NOISE.test(part));
  return kept.length ? ` (${kept.join(', ')})` : '';
}));

/** The model with what changes the measurement, and no effort level: "Gemini 2.5 Flash Preview Sep '25". */
export const modelTitle = (parts: ModelNameParts): string => [parts.model, ...parts.qualifiers].join(' ');
/** One line of plain text for a chart label or a title attribute: "Claude Opus 5.6 Max". */
export const shortModelName = (name: string): string => {
  const parts = modelNameParts(name);
  return [modelTitle(parts), parts.effort].filter(Boolean).join(' ');
};
/** What sets this record apart from the others of its model: "Max", "Non-reasoning, high", "Preview". The model's name when nothing does. */
export const levelName = (parts: ModelNameParts): string => [parts.effort, ...parts.qualifiers].filter(Boolean).join(', ') || parts.model;

type Conditions = Readonly<Record<string, unknown>> | null | undefined;
/** What sources call the level a run was made at. GDP.pdf calls it the configuration, and Epoch AI's files spell it out. */
export const LEVEL_KEYS = ['reasoningEffort', 'configuration', 'Reasoning level', 'Reasoning effort', 'Reasoning'];
/** The level a run was made at, worded as model names word it. Null when the publisher states none. */
export const statedLevel = (conditions: Conditions): ModelNameParts | null => {
  const stated = LEVEL_KEYS.map((key) => conditions?.[key]).find((value) => value != null);
  if (typeof stated !== 'string') return null;
  const text = stated.trim().replace(/^adaptive\//i, '').replace(/^(?:extra|x)[ -]?high$/i, 'xhigh');
  const parts = modelNameParts(`Model (${text})`);
  if (parts.effort) return parts;
  // Some labs set the effort as a number and give it no name.
  return /^[01]?\.\d+$/.test(text) ? { ...parts, effort: `Effort ${text}`, qualifiers: [] } : null;
};
/** LiveBench writes the level into the name without brackets: "Claude Fable 5.1 Max Effort". The Max in "Qwen4 Max" is no level. */
const endsInLevel = (model: string, level: string): boolean => model.toLowerCase().endsWith(` ${level.toLowerCase()} effort`);
/** A run's name for display, with the level its publisher records beside the name when the name itself has none. */
export function runNameParts(run: { modelName: string; conditions: Conditions }): ModelNameParts {
  const parts = modelNameParts(run.modelName), stated = parts.effort ? null : statedLevel(run.conditions);
  if (!stated?.effort || endsInLevel(parts.model, stated.effort)) return parts;
  return { ...parts, effort: stated.effort, effortStep: stated.effortStep };
}
/** True when the name a run is shown under already gives the level its publisher records. */
export function levelIsNamed(run: { modelName: string; conditions: Conditions }): boolean {
  const level = statedLevel(run.conditions)?.effort, { model, effort } = runNameParts(run);
  return level != null && (effort === level || endsInLevel(model, level));
}
