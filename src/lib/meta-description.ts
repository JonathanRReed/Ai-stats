/** Search results cut a description at about this length. */
export const META_DESCRIPTION_MAX = 160;

const wholeWords = (text: string, max: number): string => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf(' ');
  return `${(end > 0 ? cut.slice(0, end) : cut).replace(/[\s,;:.(]+$/, '')}.`;
};

/**
 * The lead, then each later sentence that still fits. A sentence can offer shorter wordings,
 * longest first. A lead that is too long by itself ends at its last whole word.
 */
export function fitDescription(lead: string, ...sentences: (string | string[])[]): string {
  return sentences.reduce<string>((out, sentence) => {
    const fits = [sentence].flat().find((text) => text && out.length + 1 + text.length <= META_DESCRIPTION_MAX);
    return fits ? `${out} ${fits}` : out;
  }, wholeWords(lead, META_DESCRIPTION_MAX - 1));
}
