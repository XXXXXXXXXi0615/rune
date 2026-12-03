import { useEffect, useRef, useState } from 'react';
import { TerminalIcon } from './TerminalProfile';
import type { TerminalCopy } from './TerminalCharts';
import { TerminalCrtText } from './TerminalTextEffects';

export type TerminalReply = { text: string; kind: 'short' | 'summary' };

export function TerminalCommand({ copy, onSubmit, onAsk }: {
  copy: TerminalCopy;
  onSubmit: (text: string) => Promise<TerminalReply>;
  onAsk: (text: string) => string | undefined;
}) {
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<TerminalReply>();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    const bar = form.current;
    const holder = wrapper.current;
    if (!viewport || !bar || !holder) return;
    let restingHeight = Math.max(window.innerHeight, viewport.height);
    const place = () => {
      const focused = document.activeElement === input.current;
      if (!focused) restingHeight = Math.max(window.innerHeight, viewport.height);
      const keyboard = focused && viewport.scale === 1 && restingHeight - viewport.height > 100;
      bar.dataset.keyboard = String(keyboard);
      if (!keyboard) return;
      const rect = holder.getBoundingClientRect();
      bar.style.setProperty('--terminal-keyboard-top', `${viewport.offsetTop + viewport.height - bar.offsetHeight - 8}px`);
      bar.style.setProperty('--terminal-command-x', `${rect.left}px`);
      bar.style.setProperty('--terminal-command-width', `${rect.width}px`);
    };
    viewport.addEventListener('resize', place);
    viewport.addEventListener('scroll', place);
    bar.addEventListener('focusin', place);
    bar.addEventListener('focusout', place);
    return () => {
      viewport.removeEventListener('resize', place);
      viewport.removeEventListener('scroll', place);
      bar.removeEventListener('focusin', place);
      bar.removeEventListener('focusout', place);
    };
  }, []);

  return <>
    <div ref={wrapper} className="terminal-command-slot">
      <form ref={form} className="lg-surface terminal-command" onSubmit={async event => {
        event.preventDefault();
        if (!text.trim() || composing.current || busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
          const result = await onSubmit(text.trim());
          setFeedback(result);
          setText('');
        } catch { setFeedback({ text: copy('unavailable'), kind: 'short' }); }
        finally { busyRef.current = false; setBusy(false); }
      }}>
        <input ref={input} value={text} maxLength={500} aria-label={copy('command')} placeholder={copy('commandHint')}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
          onChange={event => setText(event.target.value)} />
        <button type="submit" className="lg-btn" disabled={!text.trim() || busy} aria-label={copy('note')} title={copy('note')}><TerminalIcon name="note" size={20} /></button>
        <button type="button" className="lg-btn terminal-ask" disabled={busy} aria-label={copy('ask')} title={copy('ask')}
          onClick={() => setFeedback({ text: onAsk(text.trim()) ?? '', kind: 'short' })}><TerminalIcon name="ask" size={20} /></button>
      </form>
    </div>
    {feedback?.text && <p className="terminal-command-feedback" role="status">
      {feedback.kind === 'short' ? <TerminalCrtText>{feedback.text}</TerminalCrtText> : feedback.text}
    </p>}
  </>;
}
