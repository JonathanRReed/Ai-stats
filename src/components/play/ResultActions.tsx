import { useEffect, useState, type ReactNode } from 'react';
import { copyText } from './play-utils';

/** "Copy result", with a text box to copy by hand when the clipboard is blocked. */
export function CopyResult({ result, className = 'eco-btn eco-btn-secondary', label = 'Copy result' }: { result: string; className?: string; label?: string }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => { setCopy('idle'); }, [result]);
  const onCopy = async () => setCopy((await copyText(result)) ? 'copied' : 'failed');
  return <>
    <button type="button" className={className} onClick={onCopy}>{copy === 'copied' ? 'Copied' : label}</button>
    <span className="sr-only" role="status" aria-live="polite">{copy === 'copied' ? 'Result copied to the clipboard.' : copy === 'failed' ? 'Copy did not work. The result text is shown to copy by hand.' : ''}</span>
    {copy === 'failed' ? <textarea className="play-result-text" readOnly value={result} rows={4} aria-label="Result text" onFocus={(event) => event.currentTarget.select()} /> : null}
  </>;
}

/** The next daily still open, offered the moment one ends. */
export type NextDaily = { label: string; go: () => void } | null;

/** What follows a finished game: the next daily first, then another round and the share text. */
export default function ResultActions({ result, next, children }: { result: string | null; next?: NextDaily; children?: ReactNode }) {
  return <div className="play-result-actions">
    {next ? <button type="button" className="eco-btn eco-btn-primary" onClick={next.go}>Next: {next.label}</button> : null}
    {children}
    {result ? <CopyResult result={result} /> : null}
  </div>;
}
