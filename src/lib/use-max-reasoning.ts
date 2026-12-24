import { useSyncExternalStore } from 'react';
import { maxShown, onMaxChange } from './max-reasoning-setting';

const subscribe = (run: () => void) => onMaxChange(run);
/** False in the server's HTML and while it hydrates, then the visitor's choice. */
export const useMaxShown = (): boolean => useSyncExternalStore(subscribe, maxShown, () => false);
