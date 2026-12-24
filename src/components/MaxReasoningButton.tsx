import { useEffect, useState } from 'react';
import { setMaxShown } from '../lib/max-reasoning-setting';
import { useMaxMixed } from '../lib/use-max-reasoning';
import '../styles/max-reasoning.css';

type Props = { pressed: boolean; onPress: () => void; disabled?: boolean };
/**
 * "Max reasoning", with its nickname under it. With only one of Max and Persistent on, from the Levels menu, the button
 * is half on, and a press turns both on.
 */
export default function MaxReasoningButton({ pressed, onPress, disabled }: Props) {
  const [live, setLive] = useState(false), mixed = useMaxMixed() && pressed;
  useEffect(() => setLive(true), []);
  return <button type="button" className="toggle-check max-toggle" data-live={live || undefined} aria-label="Max reasoning, Benchmaxxed" aria-pressed={mixed ? 'mixed' : pressed} disabled={disabled} onClick={mixed ? () => setMaxShown(true) : onPress}>
    <span className="max-toggle-label">Max reasoning<small>Benchmaxxed</small></span>
  </button>;
}
