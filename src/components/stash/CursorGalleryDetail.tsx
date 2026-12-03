import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export type GalleryState = 'default' | 'pointer' | 'wait';
export interface GalleryFrame {
  state: GalleryState;
  url?: string;
  hotspotX: number;
  hotspotY: number;
  fallback: boolean;
  assetId?: string;
}
export interface GalleryPack {
  id: string;
  name: string;
  description: string;
  readiness: 'loading' | 'ready' | 'error';
  frames: GalleryFrame[];
}

export function CursorGalleryDetail({ pack, status, selected, onClose, onApply }: {
  pack: GalleryPack;
  status: string;
  selected: boolean;
  onClose: () => void;
  onApply: () => void;
}) {
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), summary, [tabindex="0"]') ?? [])
        .filter((node) => node.getClientRects().length > 0);
      const first = controls[0]; const last = controls[controls.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!dialog.current?.contains(active) || (!event.shiftKey && active === last)) {
        event.preventDefault(); first.focus();
      } else if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', keydown); };
  }, [onClose]);

  return createPortal(
    <div className="cursor-gallery-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialog} className="cursor-gallery-detail" role="dialog" aria-modal="true" aria-labelledby="cursor-gallery-detail-title" aria-describedby="cursor-gallery-detail-status">
        <header>
          <div><span>指針方案</span><h2 id="cursor-gallery-detail-title" title={pack.name}>{pack.name}</h2></div>
          <button type="button" onClick={onClose} aria-label="關閉指針方案詳情">×</button>
        </header>
        <div className="cursor-gallery-detail-body">
          <p id="cursor-gallery-detail-status" role="status">{status}</p>
          <div className="cursor-gallery-frames" aria-label="三態素材預覽">
            {pack.frames.map((frame) => <figure key={frame.state}>
              <div className="cursor-gallery-frame-image">
                {frame.url ? <img src={frame.url} alt={`${frame.state} 指針`} /> : <span>{pack.readiness === 'error' ? '無法讀取' : '讀取中'}</span>}
              </div>
              <figcaption><strong>{frame.state[0].toUpperCase() + frame.state.slice(1)}</strong><small>{frame.fallback ? '未提供・內建回退' : frame.url ? '方案素材' : '尚未就緒'}</small></figcaption>
            </figure>)}
          </div>
          {pack.readiness === 'error' && <p className="cursor-gallery-error" role="alert">此方案素材缺失或無法完整讀取，暫不能套用。已安裝資料仍保留。</p>}

        </div>
        <footer>
          <button type="button" className="is-primary" disabled={pack.readiness !== 'ready' || selected} onClick={onApply}>{selected ? '已選取' : '套用方案'}</button>
        </footer>
      </section>
    </div>, document.body,
  );
}
