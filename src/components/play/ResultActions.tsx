import { useEffect, useState, type ReactNode } from 'react';
import { formatCountdown, msUntilNextUtcDay } from '../../lib/daily-game';
import { copyText } from './play-utils';

/** "Copy result", with a text box to copy by hand when the clipboard is blocked. */
export function CopyResult({ result, className = 'eco-btn eco-btn-secondary' }: { result: string; className?: string }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => { setCopy('idle'); }, [result]);
  const onCopy = async () => setCopy((await copyText(result)) ? 'copied' : 'failed');
  return <>
    <button type="button" className={className} onClick={onCopy}>{copy === 'copied' ? 'Copied' : 'Copy result'}</button>
    <span className="sr-only" role="status" aria-live="polite">{copy === 'copied' ? 'Result copied to the clipboard.' : copy === 'failed' ? 'Copy did not work. The result text is shown to copy by hand.' : ''}</span>
    {copy === 'failed' ? <textarea className="play-result-text" readOnly value={result} rows={3} aria-label="Result text" onFocus={(event) => event.currentTarget.select()} /> : null}
  </>;
}

function Countdown() {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setRemaining(msUntilNextUtcDay(new Date()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <p className="play-countdown">Next daily puzzle in <time>{remaining === null ? '--:--:--' : formatCountdown(remaining)}</time></p>;
}

type Props = { result: string | null; modelPath: string | null; modelName: string; children: ReactNode };

/** What follows a finished round: the next round first, then the share text and the model page. */
export default function ResultActions({ result, modelPath, modelName, children }: Props) {
  return <div className="play-result">
    <div className="play-result-actions">
      {children}
      {result ? <CopyResult result={result} /> : null}
    </div>
    {result ? <p className="play-result-preview">{result.split('\n')[0]}<span aria-hidden="true">{result.split('\n')[1]}</span></p> : null}
    {modelPath ? <p className="play-result-link"><a href={modelPath}>Open the {modelName} page</a></p> : null}
    {result ? <Countdown /> : null}
  </div>;
}
