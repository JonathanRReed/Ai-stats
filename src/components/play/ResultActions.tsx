import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { copyText } from './play-utils';
import SharePicture from './SharePicture';
import type { PictureInput } from './share-picture';

/** A phone's share sheet beats the clipboard; a desktop's does not. Known on a button's first paint, so its word never flips. */
const hasShareSheet = () => typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;
const never = () => () => {};
const useShareSheet = (): boolean => useSyncExternalStore(never, hasShareSheet, () => false);

/** A button word that changes in place: every wording shares one cell, so the button keeps its size. */
export const Swap = ({ show, words }: { show: number; words: ReactNode[] }) =>
  <span className="play-swap">{words.map((word, index) => <span key={index} className={index === show ? undefined : 'is-off'}>{word}</span>)}</span>;

/** Long enough to read "Copied", short enough that a second press gets its own answer. */
const COPIED_MS = 2000;

/**
 * Shares a result: through the phone's share sheet, or onto the clipboard, with a text box to copy
 * by hand when both are blocked. `label` is the whole name of the button on a desktop.
 */
export function CopyResult({ result, className = 'eco-btn eco-btn-secondary', label = 'Copy result' }: { result: string; className?: string; label?: string }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const sheet = useShareSheet();
  useEffect(() => { setCopy('idle'); }, [result]);
  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = window.setTimeout(() => setCopy('idle'), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copy]);
  const onCopy = async () => {
    if (sheet) {
      // Closing the sheet is a choice, not a failure.
      try { await navigator.share({ text: result }); return; } catch (error) { if ((error as Error).name === 'AbortError') return; }
    }
    setCopy((await copyText(result)) ? 'copied' : 'failed');
  };
  return <>
    <button type="button" className={className} onClick={onCopy}>
      <Swap show={copy === 'copied' ? 1 : 0} words={[sheet ? label.replace(/^Copy/, 'Share') : label, <><span aria-hidden="true">✓ </span>Copied</>]} />
    </button>
    <span className="sr-only" role="status" aria-live="polite">{copy === 'copied' ? 'Result copied to the clipboard.' : copy === 'failed' ? 'Copy did not work. The result text is shown to copy by hand.' : ''}</span>
    {copy === 'failed' ? <textarea className="play-result-text" readOnly value={result} rows={4} aria-label="Result text" onFocus={(event) => event.currentTarget.select()} /> : null}
  </>;
}

/** The next daily still open, offered the moment one ends. */
/** `extra` is a game outside the day's three, so it is offered, never asked for. */
export type NextDaily = { id: string; label: string; extra: boolean; go: () => void } | null;
/** The next game's own colour sits beside its name, the same mark as on its tab. */
export const NextLabel = ({ next }: { next: NonNullable<NextDaily> }) => <><i className="play-key" data-game={next.id} aria-hidden="true" />{next.extra ? 'Play ' : 'Next: '}{next.label}</>;
/** Where today stands once a daily is finished: the streak line, and the whole set's text when all are done. */
export type SetEnd = { line: string; share: string | null; picture: PictureInput | null } | null;

/** What follows a finished game: the next daily first, or the whole set to share, then another round. `picture` is the same result, drawn. */
export default function ResultActions({ result, picture, next, end, children }: { result: string | null; picture?: PictureInput | null; next?: NextDaily; end?: SetEnd; children?: ReactNode }) {
  const drawn = end?.picture ?? picture, words = end?.share ?? result;
  return <div className="play-result-actions">
    {end?.share ? <CopyResult result={end.share} className="eco-btn eco-btn-primary" label="Copy today" />
      : next ? <button type="button" className="eco-btn eco-btn-primary" onClick={next.go}><NextLabel next={next} /></button> : null}
    {end?.share && next ? <button type="button" className="eco-btn eco-btn-secondary" onClick={next.go}><NextLabel next={next} /></button> : null}
    {children}
    {result && !end?.share ? <CopyResult result={result} /> : null}
    {drawn && words ? <SharePicture picture={drawn} text={words} /> : null}
  </div>;
}
