import { useEffect, useState } from 'react';
import { setMaxShown } from '../lib/max-reasoning-setting';
import '../styles/max-reasoning.css';

type Props = { pressed: boolean | 'mixed'; disabled?: boolean };
/**
 * "Max reasoning", with its nickname under it. With only one of Max and Persistent on, from the Levels menu, the button
 * is half on, and a press turns both on.
 */
export default function MaxReasoningButton({ pressed, disabled }: Props) {
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  return <button type="button" className="toggle-check max-toggle" data-live={live || undefined} aria-label="Max reasoning, Benchmaxxed" aria-pressed={pressed} disabled={disabled} onClick={() => setMaxShown(pressed !== true)}>
    <span className="max-toggle-label">Max reasoning<small>Benchmaxxed</small></span>
  </button>;
}
