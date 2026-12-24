/**
 * Artificial Analysis dates a few models to an announcement or an earlier product, and files one lab
 * under two names. Each correction below was read off the lab's own page, which is kept beside it.
 * Nothing here estimates: a date with no first-party page behind it stays as Artificial Analysis has it.
 */
type DateCorrection = { slugs: RegExp; date: string; source: string };

const RELEASE_DATES: DateCorrection[] = [
  { slugs: /^nova-2-0-(?:lite|omni|pro)(?:-|$)/, date: '2025-12-02', source: 'https://www.aboutamazon.com/news/aws/aws-agentic-ai-amazon-bedrock-nova-models' },
  { slugs: /^gpt-35-turbo$/, date: '2023-03-01', source: 'https://openai.com/index/introducing-chatgpt-and-whisper-apis/' },
  { slugs: /^gpt-5-2-codex(?:-|$)/, date: '2025-12-18', source: 'https://openai.com/index/introducing-gpt-5-2-codex/' },
  { slugs: /^granite-4-0-(?:micro|h-small)$/, date: '2025-10-02', source: 'https://www.ibm.com/new/announcements/ibm-granite-4-0-hyper-efficient-high-performance-hybrid-models' },
  { slugs: /^solar-pro-3$/, date: '2026-01-26', source: 'https://console.upstage.ai/docs/models/history' },
  { slugs: /^solar-mini-4-5$/, date: '2026-12-03', source: 'https://console.upstage.ai/docs/resources/changelog' },
  { slugs: /^ernie-5-5-flash$/, date: '2026-11-11', source: 'https://ernie.baidu.com/release/ernie-5-5-flash-preview/' },
  { slugs: /^reflection-beam$/, date: '2026-10-05', source: 'https://reflection.ai/blog/introducing-beam' },
];

/** One lab under two creator names. The kept name is the one most of its records already use. */
const LAB_NAMES: Record<string, string> = {
  xAI: 'SpaceXAI',
  'Microsoft Azure': 'Microsoft',
  'Shanghai Innovation Institute': 'Nex AGI',
};

export const labName = (name: string | null): string | null => (name === null ? null : LAB_NAMES[name] ?? name);
export const correctedReleaseDate = (slug: string | null): DateCorrection | null =>
  (slug ? RELEASE_DATES.find((item) => item.slugs.test(slug)) : undefined) ?? null;

type Correctable = { slug?: unknown; creator_name?: unknown; source_metadata?: unknown };
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
/** The record with its lab name and release date corrected. Every measured value is left alone. */
export function correctAaRecord<T extends Correctable>(row: T): T {
  const lab = labName(textOrNull(row.creator_name)), fix = correctedReleaseDate(textOrNull(row.slug));
  const metadata = row.source_metadata && typeof row.source_metadata === 'object' ? row.source_metadata : {};
  return {
    ...row, ...(lab === null ? {} : { creator_name: lab }),
    ...(fix ? { source_metadata: { ...metadata, release_date: fix.date, release_date_source: fix.source } } : {}),
  };
}

/**
 * Models whose release month depends on which event you count, so no question can be fair about it.
 * Dates are the lab's own: announced or first shown, then generally released.
 */
export const DISPUTED_RELEASES: Array<{ lab: string; name: string; why: string }> = [
  { lab: 'Google', name: 'Gemini 4 Argon', why: 'announced 2026-09-30, released 2026-10-13' },
  { lab: 'Google', name: 'Gemini 4 Carbon', why: 'announced 2026-10-28, released 2026-11-10' },
  { lab: 'Google', name: 'Gemini 3 Deep Think', why: 'launched 2025-12-04, upgraded 2026-02-12' },
  { lab: 'Google', name: 'Gemini 2.5 Flash', why: 'first preview 2025-04-17, stable 2025-06-17' },
  { lab: 'Google', name: 'Gemini 1.5 Pro', why: 'announced 2024-02-15, preview 2024-04-09' },
  { lab: 'OpenAI', name: 'o1-pro', why: 'in ChatGPT as o1 pro mode 2024-12-05, in the API 2025-03-19' },
  { lab: 'SpaceXAI', name: 'Grok Beta', why: 'API beta in November 2024, no day published; the record says 2024-08-13' },
  { lab: 'SpaceXAI', name: 'Grok 2', why: 'beta 2024-08-13; the record is the December update' },
  { lab: 'SpaceXAI', name: 'Grok Build 0.1', why: 'on OpenRouter 2026-05-20; the record is the June 16 update' },
];
