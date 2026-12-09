export type ShortcutEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  target: unknown;
};

type Target = { tagName?: string; isContentEditable?: boolean; getAttribute?: (name: string) => string | null };
const TEXT_FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * The `/` key opens model search only when nothing else wants the slash:
 * not inside a text field or editable region, not while a dialog is open,
 * and not as part of a shortcut or an input-method composition.
 */
export function opensModelSearchOnSlash(event: ShortcutEvent, dialogOpen: boolean): boolean {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || dialogOpen) return false;
  const target = event.target as Target | null;
  if (!target) return true;
  if (TEXT_FIELDS.has(String(target.tagName).toUpperCase())) return false;
  if (target.isContentEditable === true || target.getAttribute?.('role') === 'textbox') return false;
  return true;
}
