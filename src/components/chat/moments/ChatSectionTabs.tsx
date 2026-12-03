import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, matchPath } from 'react-router-dom';
import { RuneGlassSurface } from '@/components/ui/rune/RuneGlassSurface';
import './ChatSectionTabs.css';

const CHAT_SECTIONS = [
  { label: '訊息', to: '/chat', end: true, icon: 'message' },
  { label: '朋友圈', to: '/chat/moments', end: false, icon: 'moments' },
] as const;
function NavigationIcon({ name }: { name: string }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{name === 'menu' ? <path d="M4 6h16M4 12h16M4 18h16"/> : name === 'close' ? <path d="m6 6 12 12M18 6 6 18"/> : name === 'message' ? <path d="M4 4h16v12H9l-5 4V4Z"/> : name === 'moments' ? <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="9" r="2"/><path d="M7 18v-2a5 5 0 0 1 10 0v2"/></> : null}</svg>;
}

/** Same route registry and NavLink active owner for desktop rail and mobile drawer. */
export function ChatSectionTabs({ actions }: { actions?: ReactNode }) {
  const { pathname } = useLocation();
  const current = CHAT_SECTIONS.find(section => matchPath({ path: section.to, end: section.end }, pathname)) ?? CHAT_SECTIONS[0];
  const [open, setOpen] = useState(false);
  const [bounds, setBounds] = useState({ top: 52, bottom: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const app = document.getElementById('app');
  useEffect(() => {
    const page = trigger.current?.closest('.chat-landing-page');
    if (!page) return;
    const observer = new ResizeObserver(() => { if (page.clientWidth >= 600) setOpen(false); });
    observer.observe(page);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!open || !app) return;
    const main = app.querySelector<HTMLElement>('.app-main');
    if (!main) return;
    const prior = { inert: main.inert, hidden: main.getAttribute('aria-hidden'), overflow: main.style.overflow, scroll: main.scrollTop };
    const place = () => { const a = app.getBoundingClientRect(), m = main.getBoundingClientRect(); setBounds({ top: m.top - a.top, bottom: a.bottom - m.bottom }); };
    place();
    const observer = new ResizeObserver(place); observer.observe(main); observer.observe(app);
    main.inert = true; main.setAttribute('aria-hidden', 'true'); main.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>('button')?.focus());
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); setOpen(false); } };
    window.addEventListener('keydown', close);
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('keydown', close);
      main.inert = prior.inert;
      if (prior.hidden === null) main.removeAttribute('aria-hidden'); else main.setAttribute('aria-hidden', prior.hidden);
      main.style.overflow = prior.overflow; main.scrollTop = prior.scroll;
      requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    };
  }, [open, app]);
  const links = (drawer: boolean) => CHAT_SECTIONS.map(section => <NavLink key={section.to} to={section.to} end={section.end} onClick={() => setOpen(false)} className={({ isActive }) => `${drawer ? 'chat-nav-item' : 'chat-section-tab'}${isActive ? ' is-active' : ''}`}><NavigationIcon name={section.icon}/><span>{section.label}</span></NavLink>);
  return <>
    <header className="chat-mobile-nav-header">
      <button ref={trigger} data-chat-menu-trigger type="button" aria-label="開啟聊天導航" aria-expanded={open} aria-controls={open ? 'chat-navigation-drawer' : undefined} onClick={() => setOpen(true)}><NavigationIcon name="menu"/></button>
      <h1>{current.label}</h1><div className="chat-mobile-nav-actions">{actions}</div>
    </header>
    <div className="chat-desktop-nav"><div className="chat-desktop-nav-actions">{actions}</div><nav className="chat-section-tabs" aria-label="聊天內容">{links(false)}</nav></div>
    {open && app && createPortal(<div className="chat-nav-overlay" style={{ top: bounds.top, bottom: bounds.bottom }} data-testid="chat-nav-overlay" onPointerDown={event => { if (event.currentTarget === event.target) setOpen(false); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label="聊天導航" id="chat-navigation-drawer" className="chat-nav-dialog" onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const nodes = [...event.currentTarget.querySelectorAll<HTMLElement>('button,a[href]')];
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); nodes.at(-1)?.focus(); }
        else if (!event.shiftKey && index === nodes.length - 1) { event.preventDefault(); nodes[0]?.focus(); }
      }}>
        <RuneGlassSurface className="chat-nav-glass" scrim>
          <header className="chat-nav-brand"><strong>RUNE</strong><button type="button" aria-label="關閉聊天導航" onClick={() => setOpen(false)}><NavigationIcon name="close"/></button></header>
          <nav className="chat-nav-scroll" aria-label="聊天內容"><section><h2>交流</h2>{links(true)}</section></nav>
        </RuneGlassSurface>
      </div>
    </div>, app)}
  </>;
}
