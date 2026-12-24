import { useEffect, useState } from 'react';
import '../styles/max-reasoning.css';

type Props = { pressed: boolean; onPress: () => void; disabled?: boolean };
/** Both labels share one cell, so the button keeps its width and nothing beside it moves. */
export default function MaxReasoningButton({ pressed, onPress, disabled }: Props) {
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  return <button type="button" className="toggle-check max-toggle" data-live={live || undefined} aria-label="Max reasoning, Benchmaxxed" aria-pressed={pressed} disabled={disabled} onClick={onPress}>
    <span className="max-toggle-label"><span>Max reasoning</span><span>Benchmaxxed</span></span>
  </button>;
}
