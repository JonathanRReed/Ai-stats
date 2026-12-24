import { useEffect, useState } from 'react';
import '../styles/max-reasoning.css';

/** `drawn`: false while the chart is still the server's, without Max, so the button never says more than the chart shows. */
type Props = { pressed: boolean; onPress: () => void; disabled?: boolean; drawn?: boolean };
/** Both labels share one cell, so the button keeps its width and nothing beside it moves. */
export default function MaxReasoningButton({ pressed, onPress, disabled, drawn = true }: Props) {
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  return <button type="button" className="toggle-check max-toggle" data-live={(live && drawn) || undefined} aria-label="Max reasoning, Benchmaxxed" aria-pressed={pressed && drawn} disabled={disabled} onClick={onPress}>
    <span className="max-toggle-label"><span>Max reasoning</span><span>Benchmaxxed</span></span>
  </button>;
}
