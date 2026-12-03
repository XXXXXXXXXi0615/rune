import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Message } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { canReact, MORE_REACTIONS, normalizeLocalReactions, QUICK_REACTIONS, REACTION_LABELS } from '@/features/chat/messageReactions';
import './MessageReactions.css';

const OPEN_EVENT = 'rune-message-reaction-open';
export default function MessageReactions({ message, conversationId, onReply, onAction }: {
  message: Message; conversationId: string;
  onReply?: (message: Message) => void; onAction?: (id: string) => void;
}) {
  const toggle = useAppStore(s => s.toggleMessageReaction);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [position, setPosition] = useState({ left: 0, top: 0, visible: false });
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const id = useId();
  const reactions = normalizeLocalReactions(message.localReactions);
  const close = useCallback((restore = false) => {
    setOpen(false); setMore(false);
    if (restore) trigger.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const dismiss = () => close();
    window.addEventListener(OPEN_EVENT, dismiss);
    return () => window.removeEventListener(OPEN_EVENT, dismiss);
  }, [close]);
  useLayoutEffect(() => {
    if (!open) return;
    // Reserve space below this message, then portal into that space. No message or composer is covered.
    slot.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const positionPanel = () => {
      const rect = slot.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const right = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? innerWidth);
      const bottom = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight), document.querySelector('.chat-composer-shell')?.getBoundingClientRect().top ?? innerHeight);
      const top = Math.max(viewport?.offsetTop ?? 0, document.querySelector('.cw-message-canvas')?.getBoundingClientRect().top ?? 0);
      const width = panel.current?.offsetWidth ?? 288;
      const height = panel.current?.offsetHeight ?? 60;
      setPosition({
        left: Math.max(8, Math.min(right - width - 8, rect.left)),
        top: Math.max(top + 8, Math.min(bottom - height - 8, rect.top)),
        visible: bottom - top >= height + 16,
      });
    };
    const rect = slot.current?.getBoundingClientRect();
    const composerTop = document.querySelector<HTMLElement>('.chat-composer-shell')?.getBoundingClientRect().top ?? innerHeight;
    const list = slot.current?.closest<HTMLElement>('.message-list');
    if (rect && list && rect.bottom > composerTop - 8) {
      list.scrollTop += rect.bottom - composerTop + 8;
    }
    const frame = requestAnimationFrame(positionPanel);
    const observer = new ResizeObserver(positionPanel);
    if (slot.current) observer.observe(slot.current);
    window.addEventListener('scroll', positionPanel, true);
    window.addEventListener('resize', positionPanel);
    window.visualViewport?.addEventListener('resize', positionPanel);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', positionPanel, true);
      window.removeEventListener('resize', positionPanel);
      window.visualViewport?.removeEventListener('resize', positionPanel);
    };
  }, [open, more]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); };
  }, [open, close]);
  useEffect(() => {
    if (open && position.visible) panel.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [open, position.visible]);
  if (!canReact(message)) return null;
  const select = (emoji: string) => {
    try { toggle(conversationId, message.id, emoji); setError(''); close(true); }
    catch { setError('反應未能儲存，請稍後重試。'); }
  };
  return <div className="rune-message-reactions" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
    <div className="rune-message-tools" role="group" aria-label="快捷訊息操作" data-open={open}>
      <button type="button" ref={trigger} aria-label="表情反應" aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="dialog" onClick={() => {
        if (open) close(true);
        else { window.dispatchEvent(new Event(OPEN_EVENT)); setOpen(true); }
      }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14c1 4 7 4 8 0M9 8v2m6-2v2"/></svg></button>
      {onReply && <button type="button" aria-label="回覆訊息" onClick={() => { close(); onReply(message); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5-6 6 6 6M3 11h12a6 6 0 0 1 6 6v2"/></svg></button>}
      {onAction && <button type="button" aria-label="訊息更多操作" onClick={() => { close(); onAction(message.id); }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button>}
    </div>
    {reactions.length > 0 && <div className="rune-reaction-choices" role="group" aria-label="我的訊息反應">{reactions.map(emoji => <button type="button" key={emoji} aria-label={`取消${REACTION_LABELS[emoji]}反應`} aria-pressed="true" onClick={() => select(emoji)}>{emoji}</button>)}</div>}
    {error && <span role="alert">{error}</span>}
    {open && <div ref={slot} className="rune-reaction-slot" style={{ height: more ? 208 : 60 }} />}
    {open && createPortal(<div id={id} ref={panel} role="dialog" aria-label="選擇表情反應" className="rune-reaction-picker" data-pet-safe-region="message-reactions" style={{ left: position.left, top: position.top, visibility: position.visible ? 'visible' : 'hidden' }}
      onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()}
      onKeyDown={e => {
        const buttons = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        let next: number;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % buttons.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = buttons.length - 1;
        else if (e.key === 'Tab') next = (index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        else return;
        e.preventDefault(); buttons[next]?.focus();
      }}>
      <div className="rune-reaction-grid">{QUICK_REACTIONS.map(emoji => <button type="button" key={emoji} aria-label={REACTION_LABELS[emoji]} aria-pressed={reactions.includes(emoji)} onClick={() => select(emoji)}>{emoji}</button>)}
      <button type="button" aria-label={more ? '收合表情' : '更多表情'} aria-expanded={more} onClick={() => setMore(!more)}>{more ? '−' : '＋'}</button></div>
      {more && <div className="rune-reaction-grid rune-reaction-grid--more">{MORE_REACTIONS.map(emoji => <button type="button" key={emoji} aria-label={REACTION_LABELS[emoji]} aria-pressed={reactions.includes(emoji)} onClick={() => select(emoji)}>{emoji}</button>)}</div>}
    </div>, document.body)}
  </div>;
}
