import type { CSSProperties } from 'react';
import { labFamilyColor } from '../../lib/family-color';
import { providerIcon } from '../../lib/provider-icons';

/** A lab's logo, tinted with the lab's hue when it is a single ink. The React twin of LabMark.astro. A lab with no logo on file gets its colour square. */
export default function LabMark({ lab, name, className }: { lab: string; name: string; className: string }) {
  const icon = providerIcon(lab, name);
  if (icon && !icon.mono) return <img className={className} src={icon.src} alt="" width={20} height={20} decoding="async" draggable={false} />;
  return <span className={`${className} ${icon ? 'lab-tint' : 'is-square'}`} aria-hidden="true"
    style={{ '--lab': labFamilyColor(name, lab), ...(icon ? { '--lab-logo': `url(${icon.src})` } : {}) } as CSSProperties} />;
}
