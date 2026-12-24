/**
 * The shareable result picture for every game at /play: a 1080 × 1350 PNG drawn on a canvas in the
 * browser, always dark, in the site's own type and mark.
 *
 * To connect a game, nothing here changes. Once it is in DAILY_IDS and reports a DailyStatus,
 *   dailyPicture(id, day, status)        is its own picture, and
 *   todayPicture(day, statuses)          includes it with everything else finished that day.
 * Give the result to <SharePicture picture={…} text={…} /> or to ResultActions.
 *
 * It cannot give an answer away: it takes marks, a score and heights, and has nowhere to put a
 * model, a lab, a date or a price.
 */
import type { BlockMark } from '../../lib/daily-game';
import { dayDate, puzzleNumber } from '../../lib/daily-game';
import { DAILY_IDS, DAILY_NAMES, type DailyId, type DailyStatus } from '../../lib/daily-set';

export type PictureRow = {
  /** The game's name, as its tab says it. */
  name: string;
  /** The name of the game's accent, a --play-game-* custom property. */
  accent: string;
  /** The score as the page prints it: "7/10", "81%", "3,850". */
  score: string;
  marks: BlockMark[];
  /** How good each step was, 0 to 1. Left out, the height comes from the mark. */
  heights?: number[];
};
export type PictureInput = {
  /** Top right: "#54" for a daily. */
  number?: string;
  /** Under the picture, beside the address: "December 24, 2026". */
  date?: string;
  /** One row draws large. Two or more draw as a list. */
  rows: PictureRow[];
  /** The address as printed, without the scheme. */
  address: string;
  /** The file's name, without ".png". */
  file: string;
};

export const PICTURE_WIDTH = 1080;
export const PICTURE_HEIGHT = 1350;
export const PLAY_ADDRESS = 'aistats.jonathanrreed.com/play';

const longDay = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const stamp = (day: number) => ({ number: `#${puzzleNumber(day)}`, date: longDay.format(new Date(`${dayDate(day)}T00:00:00Z`)), address: PLAY_ADDRESS });
const rowFor = (id: DailyId, status: DailyStatus, heights?: number[]): PictureRow =>
  ({ name: DAILY_NAMES[id], accent: `--play-game-${id}`, score: status.score, marks: status.marks.filter((mark): mark is BlockMark => mark !== null), heights });

/** One finished daily. Null until it is finished. */
export const dailyPicture = (id: DailyId, day: number, status: DailyStatus, heights?: number[]): PictureInput | null =>
  status.state === 'done' ? { ...stamp(day), rows: [rowFor(id, status, heights)], file: `ai-stats-${id}-${puzzleNumber(day)}` } : null;

/** Everything finished on a day, in the order given. Null when nothing is. */
export function todayPicture(day: number, statuses: Partial<Record<DailyId, DailyStatus>>, games: DailyId[] = DAILY_IDS): PictureInput | null {
  const rows = games.flatMap((id) => (statuses[id]?.state === 'done' ? [rowFor(id, statuses[id])] : []));
  return rows.length ? { ...stamp(day), rows, file: `ai-stats-${puzzleNumber(day)}` } : null;
}

/* Drawing -------------------------------------------------------------------- */
const INK = { ground: '#090b0d', raised: '#171d20', line: 'rgba(242, 241, 234, 0.2)', ink: '#f2f1ea', soft: '#c5cbc8', quiet: '#8f979b', signal: '#d86d4a', ok: '#89c8b6', warn: '#d0a85a', bad: '#e0705e', best: '#f0a05a' };
/** The dark accents of play.css, since the picture stays dark on a light page. */
const ACCENTS: Record<string, string> = { '--play-game-pairs': '#7aa7f0', '--play-game-dots': '#b79bdf', '--play-game-name': '#b79bdf', '--play-game-place': '#e08fbd', '--play-game-month': '#b9c86b', '--play-game-lineup': '#7fc79a', '--play-game-budget': '#5ec4c9' };
const accentOf = (name: string): string =>
  ACCENTS[name] ?? (getComputedStyle(document.querySelector('.play-page') ?? document.documentElement).getPropertyValue(name).trim() || INK.signal);
const SANS = '"Nebula Sans", "Helvetica Neue", Arial, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const MARGIN = 84;
const MARK_HEIGHT: Record<BlockMark, number> = { bull: 1, hit: 0.8, near: 0.5, miss: 0.14 };

type Pen = CanvasRenderingContext2D;
function text(pen: Pen, value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', spacing = 0): void {
  pen.font = font; pen.fillStyle = color; pen.textAlign = align; pen.textBaseline = 'alphabetic';
  pen.letterSpacing = `${spacing}px`;
  pen.fillText(value, x, y);
}
/** The largest size up to `size` at which `value` fits `width`. */
function fitted(pen: Pen, value: string, width: number, size: number, font: (size: number) => string, tracking = 0): { font: string; size: number; spacing: number } {
  let at = size;
  for (; at > 24; at -= 4) {
    pen.font = font(at); pen.letterSpacing = `${at * tracking}px`;
    if (pen.measureText(value).width <= width) break;
  }
  return { font: font(at), size: at, spacing: at * tracking };
}

/** The bracketed bars of the site header, on their own 24-unit grid. */
function siteMark(pen: Pen, x: number, y: number, size: number): void {
  pen.save();
  pen.translate(x, y); pen.scale(size / 24, size / 24);
  pen.strokeStyle = INK.signal; pen.lineWidth = 2; pen.lineCap = 'square';
  pen.stroke(new Path2D('M6.5 3.5H3.5v17h3')); pen.stroke(new Path2D('M17.5 3.5h3v17h-3'));
  for (const [top, color] of [[6, INK.soft], [10.8, INK.signal], [15.6, INK.soft]] as const) { pen.fillStyle = color; pen.fillRect(9, top, 6, 2.4); }
  pen.restore();
}

/** One result square, the same four shapes as the share row on the page. */
function square(pen: Pen, mark: BlockMark, x: number, y: number, size: number): void {
  const edge = Math.max(3, size * 0.1);
  if (mark === 'bull') {
    pen.save(); pen.translate(x + size / 2, y + size / 2); pen.rotate(Math.PI / 4);
    const side = size * 0.78;
    pen.fillStyle = INK.ok; pen.fillRect(-side / 2, -side / 2, side, side); pen.restore();
  } else if (mark === 'hit') { pen.fillStyle = INK.ok; pen.fillRect(x, y, size, size); }
  else if (mark === 'near') {
    pen.fillStyle = INK.warn; pen.beginPath(); pen.moveTo(x, y); pen.lineTo(x + size, y); pen.lineTo(x, y + size); pen.fill();
    pen.strokeStyle = INK.warn; pen.lineWidth = edge / 2; pen.strokeRect(x + edge / 4, y + edge / 4, size - edge / 2, size - edge / 2);
  } else { pen.strokeStyle = INK.bad; pen.lineWidth = edge; pen.strokeRect(x + edge / 2, y + edge / 2, size - edge, size - edge); }
}

/** One game: its name, its score as large as it goes, and a column per step under its square. */
function drawOne(pen: Pen, row: PictureRow): void {
  const width = PICTURE_WIDTH - MARGIN * 2, accent = accentOf(row.accent);
  pen.fillStyle = accent; pen.fillRect(MARGIN, 246, 12, 62);
  const name = fitted(pen, row.name, width - 40, 72, (size) => `700 ${size}px ${SANS}`, -0.02);
  text(pen, row.name, MARGIN + 38, 300, name.font, INK.ink, 'left', name.spacing);
  const score = fitted(pen, row.score, width, 300, (size) => `600 ${size}px ${MONO}`, -0.06);
  text(pen, row.score, MARGIN - score.size * 0.05, 388 + score.size * 0.73, score.font, INK.ink, 'left', score.spacing);

  const count = row.marks.length, top = 742, floor = 1166, gap = count > 6 ? 16 : 24;
  const column = (width - gap * (count - 1)) / count, badge = Math.min(56, column * 0.62);
  row.marks.forEach((mark, index) => {
    const x = MARGIN + index * (column + gap);
    const share = Math.min(1, Math.max(0, row.heights?.[index] ?? MARK_HEIGHT[mark]));
    const room = floor - top - badge - 24, height = Math.max(6, room * share);
    pen.fillStyle = INK.raised; pen.fillRect(x, floor - room, column, room);
    if (mark === 'miss') { pen.fillStyle = INK.bad; pen.globalAlpha = 0.55; } else { pen.fillStyle = mark === 'near' ? INK.warn : INK.ok; pen.globalAlpha = mark === 'bull' ? 1 : 0.82; }
    pen.fillRect(x, floor - height, column, height);
    pen.globalAlpha = 1;
    square(pen, mark, x + (column - badge) / 2, floor - room - badge - 24, badge);
  });
}

/** A day of games: a line for each, with its squares and score. */
function drawMany(pen: Pen, rows: PictureRow[]): void {
  const top = 232, floor = 1190, pitch = Math.min(236, (floor - top) / rows.length), start = top + (floor - top - pitch * rows.length) / 2;
  rows.forEach((row, index) => {
    const y = start + index * pitch, middle = y + pitch / 2;
    if (index) { pen.fillStyle = INK.line; pen.fillRect(MARGIN, y, PICTURE_WIDTH - MARGIN * 2, 2); }
    pen.fillStyle = accentOf(row.accent); pen.fillRect(MARGIN, middle - 50, 10, 100);
    text(pen, row.name, MARGIN + 36, middle - 8, `600 46px ${SANS}`, INK.ink, 'left', -0.6);
    const size = 34, step = Math.min(size + 9, 520 / row.marks.length);
    row.marks.forEach((mark, at) => square(pen, mark, MARGIN + 36 + at * step, middle + 18, size));
    const score = fitted(pen, row.score, 330, 92, (at) => `600 ${at}px ${MONO}`, -0.05);
    text(pen, row.score, PICTURE_WIDTH - MARGIN + score.spacing, middle + score.size * 0.36, score.font, INK.ink, 'right', score.spacing);
  });
}

/** Draws the picture. Resolves to null where a canvas cannot be read back. */
export async function drawPicture(input: PictureInput): Promise<Blob | null> {
  // The page's own fonts, or their fallbacks when they do not arrive in time.
  const fonts = ['600 40px "Nebula Sans"', '700 40px "Nebula Sans"', '600 40px "JetBrains Mono"'].map((font) => document.fonts.load(font));
  await Promise.race([Promise.allSettled(fonts), new Promise((resolve) => { setTimeout(resolve, 1500); })]);
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_WIDTH; canvas.height = PICTURE_HEIGHT;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = INK.ground; pen.fillRect(0, 0, PICTURE_WIDTH, PICTURE_HEIGHT);
  siteMark(pen, MARGIN - 10, 80, 80);
  text(pen, 'AI Stats', MARGIN + 88, 136, `600 46px ${SANS}`, INK.ink, 'left', -0.4);
  if (input.number) text(pen, input.number, PICTURE_WIDTH - MARGIN, 138, `600 52px ${MONO}`, INK.soft, 'right', -1.5);
  if (input.rows.length === 1) drawOne(pen, input.rows[0]); else drawMany(pen, input.rows);
  text(pen, input.address, MARGIN, 1276, `600 32px ${SANS}`, INK.soft);
  if (input.date) text(pen, input.date, PICTURE_WIDTH - MARGIN, 1276, `400 32px ${SANS}`, INK.quiet, 'right');
  return new Promise((resolve) => { try { canvas.toBlob(resolve, 'image/png'); } catch { resolve(null); } });
}
