import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useWallpaperStore } from '@/store/useWallpaperStore';
import { getWallpaper } from '@/storage/wallpaperStorage';
import type { TerminalActor } from '@/features/tidewatch/terminalEvents';
import type { TerminalCopy } from './TerminalCharts';
import { TerminalCrtText } from './TerminalTextEffects';

export const terminalShelves = ['today', 'timeline', 'trends', 'routine', 'more'] as const;
export type TerminalShelf = typeof terminalShelves[number];

const paths: Record<string, string> = {
  back: 'm15 5-7 7 7 7',
  today: 'M5 5h14v14H5zM8 3v4m8-4v4M5 10h14m-10 4 2 2 4-4',
  timeline: 'M7 5h13M7 12h13M7 19h13M3 5h.01M3 12h.01M3 19h.01',
  trends: 'M4 4v16h16M7 15l4-5 4 2 5-6',
  routine: 'M20 15.5A8 8 0 0 1 8.5 4 8 8 0 1 0 20 15.5Z',
  more: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  note: 'M13 5H5v14h14v-8m-9 3 2-.5 8-8-2-2-8 8-.5 2Z',
  ask: 'm12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6L12 2Z',
  calendar: 'M4 6h16v14H4zM8 3v6m8-6v6M4 11h16',
  chat: 'M4 5h16v11H9l-5 4V5Z',
  music: 'M9 17V5l11-2v12M9 17c0 3-6 4-6 1s6-4 6-1Zm11-2c0 3-6 4-6 1s6-4 6-1Z',
};

export function TerminalIcon({ name, size = 24 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] ?? paths.more} /></svg>;
}

function useCover() {
  const settings = useWallpaperStore(state => state.applied);
  const [custom, setCustom] = useState<{ id: string; url: string }>();
  useEffect(() => {
    const id = settings.backgroundKind === 'custom' ? settings.wallpaperId : undefined;
    if (!id) return;
    let active = true;
    let url: string | undefined;
    void getWallpaper(id).then(blob => {
      if (active && blob) { url = URL.createObjectURL(blob); setCustom({ id, url }); }
    }).catch(() => {});
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [settings.backgroundKind, settings.wallpaperId]);
  const src = settings.backgroundKind === 'builtin' ? `${import.meta.env.BASE_URL}wallpapers/${settings.builtinId}.avif`
    : settings.backgroundKind === 'custom' && custom?.id === settings.wallpaperId ? custom?.url : undefined;
  const background = settings.backgroundKind === 'solid' ? settings.solidColor
    : settings.backgroundKind === 'gradient' ? `linear-gradient(${settings.gradientAngle}deg, ${settings.gradientFrom}, ${settings.gradientTo})`
    : undefined;
  return { src, background, position: `${settings.positionX}% ${settings.positionY}%` };
}

interface ProfileProps {
  actor: TerminalActor;
  avatar: (actor: TerminalActor, size: number) => ReactNode;
  onActor: (actor: TerminalActor) => void;
  shelf: TerminalShelf;
  onShelf: (shelf: TerminalShelf) => void;
  copy: TerminalCopy;
  reduce: boolean;
  together?: number;
  status: string;
  details: ReactNode;
  hint?: string;
  dismissHint: () => void;
}

export function TerminalProfile({ actor, avatar, onActor, shelf, onShelf, copy, reduce,
  together, status, details, hint, dismissHint }: ProfileProps) {
  const cover = useCover();
  const heroRef = useRef<HTMLElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const hero = heroRef.current;
    const scroller = hero?.closest('main');
    const layer = layerRef.current;
    const sentinel = sentinelRef.current;
    if (!hero || !scroller || !layer || !sentinel) return;
    const observer = new IntersectionObserver(([entry]) => {
      setStuck(!entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0));
    }, { root: scroller });
    observer.observe(sentinel);
    let frame = 0;
    const paint = () => {
      frame = 0;
      layer.style.transform = reduce ? '' : `translateY(${Math.min(scroller.scrollTop, hero.clientHeight) * 0.5}px)`;
    };
    const scroll = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    scroller.addEventListener('scroll', scroll, { passive: true });
    return () => { observer.disconnect(); scroller.removeEventListener('scroll', scroll); cancelAnimationFrame(frame); };
  }, [reduce]);

  return <>
    <header ref={heroRef} className="terminal-profile-hero" data-actor={actor}>
      <div className="terminal-profile-cover" aria-hidden="true">
        <div ref={layerRef} className="terminal-profile-cover-layer" style={{ background: cover.background }}>
          {cover.src && <img src={cover.src} alt="" style={{ objectPosition: cover.position }} draggable={false} />}
        </div>
      </div>
      <div className="terminal-profile-actions">
        <Link className="lg-btn" to="/" aria-label={copy('back')}><TerminalIcon name="back" size={19} /></Link>
        <Link className="lg-btn" to="/settings/advanced/terminal" aria-label={copy('settings')}><span className="terminal-settings-face" aria-hidden="true">｡･ω･｡</span></Link>
      </div>
      <div className="terminal-profile-people">
        <div className="terminal-tabs terminal-avatar-tabs" role="tablist" aria-label={copy('views')}>
          {(['user', 'agent'] as const).map(person => (
            <button className="lg-btn" type="button" role="tab" id={`tidewatch-${person}-tab`} key={person}
              aria-label={copy(person)} aria-selected={actor === person} tabIndex={actor === person ? 0 : -1}
              aria-controls={`tidewatch-${person}-panel`} onClick={() => onActor(person)} onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === 'Home' ? 'user' : event.key === 'End' ? 'agent' : person === 'user' ? 'agent' : 'user';
                onActor(next);
                document.getElementById(`tidewatch-${next}-tab`)?.focus();
              }}>
              <motion.span className="terminal-profile-frame" initial={false}
                animate={{ scale: actor === person ? 1 : 0.75, opacity: actor === person ? 1 : 0.6 }}
                transition={reduce ? { scale: { duration: 0 }, opacity: { duration: .15 } } : { type: 'spring', stiffness: 430, damping: 30 }}>
                {avatar(person, 80)}
                {actor === person && <span className="terminal-avatar-charm"><TerminalIcon name="ask" size={13} /></span>}
              </motion.span>
            </button>
          ))}
        </div>
        {together !== undefined && <p className="terminal-profile-together">{copy('together').replace('{days}', String(together))}</p>}
      </div>
      {actor === 'agent' ? <div className="terminal-profile-identity">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          transition={{ duration: reduce ? .15 : .18 }} className="terminal-profile-copy" data-actor={actor}>
          <h2><TerminalCrtText>{copy('agent')}</TerminalCrtText></h2>
          <div className="terminal-profile-badges"><span><TerminalCrtText>{status}</TerminalCrtText></span></div>
          <div className="terminal-profile-data">{details}</div>
        </motion.div>
      </div> : hint && <div className="terminal-profile-badges">
        <button className="lg-btn" type="button" onClick={dismissHint} aria-label={`${copy('dismiss')}: ${hint}`}>{hint} <span aria-hidden="true">×</span></button>
      </div>}
    </header>
    <div ref={sentinelRef} className="terminal-shelf-sentinel" aria-hidden="true" />
    <nav className="terminal-shelf" data-stuck={stuck} aria-label={copy('sections')}>
      <div className="terminal-shelf-mini" aria-hidden={!stuck}>{avatar(actor, 24)}{actor === 'agent' && <span className="terminal-shelf-mini-name">{copy('agent')}</span>}</div>
      <div className="terminal-shelf-items">
        {terminalShelves.map(item => <button className="lg-btn" key={item} type="button" aria-pressed={shelf === item} onClick={() => onShelf(item)}>
          <TerminalIcon name={item} /><span>{copy(item)}</span>
        </button>)}
      </div>
    </nav>
  </>;
}
