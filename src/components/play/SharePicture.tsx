import { useEffect, useRef, useState } from 'react';
import { drawPicture, PICTURE_HEIGHT, PICTURE_WIDTH, type PictureInput } from './share-picture';

type Props = { picture: PictureInput; text: string; className?: string };

/**
 * The result as a picture. A phone opens its share sheet with the picture and the text; anywhere
 * else the picture opens on the page, to copy or save.
 */
export default function SharePicture({ picture, text, className = 'eco-btn eco-btn-secondary' }: Props) {
  const [file, setFile] = useState<{ blob: Blob; url: string } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'copied' | 'failed'>('idle');
  const dialog = useRef<HTMLDialogElement>(null);
  /** Drawn once, on the first sign of interest, so the share sheet opens inside the tap. */
  const drawing = useRef<Promise<Blob | null> | null>(null);
  const key = JSON.stringify(picture);
  useEffect(() => { drawing.current = null; setFile(null); setState('idle'); }, [key]);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  const draw = () => (drawing.current ??= drawPicture(picture).catch(() => null));

  const open = async () => {
    if (state === 'busy') return;
    setState('busy');
    const blob = await draw();
    if (!blob) { drawing.current = null; setState('failed'); return; }
    setState('idle');
    const png = new File([blob], `${picture.file}.png`, { type: 'image/png' });
    if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [png] })) {
      // Closing the sheet is a choice, not a failure. Anything else falls through to the page.
      try { await navigator.share({ files: [png], text }); return; } catch (error) { if ((error as Error).name === 'AbortError') return; }
    }
    setFile({ blob, url: URL.createObjectURL(blob) });
    dialog.current?.showModal();
  };
  const copy = async () => {
    if (!file) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': file.blob })]); setState('copied'); } catch { setState('failed'); }
  };
  const canCopy = typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard?.write);

  return <>
    <button type="button" className={className} aria-disabled={state === 'busy'} onPointerEnter={() => { void draw(); }} onFocus={() => { void draw(); }} onClick={open}>Picture</button>
    <dialog ref={dialog} className="play-picture" aria-label="Result picture" onClose={() => setState('idle')} onClick={(event) => { if (event.target === dialog.current) dialog.current.close(); }}>
      {file ? <>
        <img src={file.url} width={PICTURE_WIDTH} height={PICTURE_HEIGHT} alt={text} />
        <div>
          {canCopy ? <button type="button" className="eco-btn eco-btn-primary" onClick={copy}>{state === 'copied' ? 'Copied' : 'Copy picture'}</button> : null}
          <a className={`eco-btn ${canCopy ? 'eco-btn-secondary' : 'eco-btn-primary'}`} href={file.url} download={`${picture.file}.png`}>Download</a>
          <button type="button" className="eco-btn eco-btn-secondary" onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </> : null}
    </dialog>
    <span className={state === 'failed' ? 'play-picture-failed' : 'sr-only'} role="status">{state === 'failed' ? (file ? 'Copy did not work. Use Download.' : 'This browser could not draw the picture. The text result still works.') : state === 'copied' ? 'Picture copied to the clipboard.' : ''}</span>
  </>;
}
