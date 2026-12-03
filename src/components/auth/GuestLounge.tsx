import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { ProviderConfig } from '@/types';
import {
  checkGuestProviderReadiness,
  GuestProviderUnavailableError,
  requestGuestReply,
  type GuestConversationMessage,
} from '@/features/auth/guestConversationAdapter';
import type { ProviderRuntimeState } from '@/ai/providerRuntime';
import { resolveRuneOrbAvatarAsset } from '@/components/branding/runeBrandAssets';
import './GuestLounge.css';

type GuestLoungeStatus = 'checking' | 'ready' | 'replying' | 'unavailable' | 'error';
type GuestUnavailableReason = ProviderRuntimeState['reason'];

interface GuestLoungeProps {
  provider: ProviderConfig | null;
  onReturnToLogin: () => void;
  onOpenChange?: (open: boolean) => void;
}

function CloseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>;
}

function SendIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 15-7-4.5 14-3.1-5.1L4 12Z" /><path d="m11.4 13.9 3.1-3.1" /></svg>;
}

function createSessionMessage(role: GuestConversationMessage['role'], content: string): GuestConversationMessage {
  return { id: crypto.randomUUID(), role, content };
}

export function GuestLounge({ provider, onReturnToLogin, onOpenChange }: GuestLoungeProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<GuestConversationMessage[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<GuestLoungeStatus>('checking');
  const [unavailableReason, setUnavailableReason] = useState<GuestUnavailableReason>('none');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const sendingRef = useRef(false);
  const lifecycleRef = useRef(0);

  useEffect(() => {
    onOpenChange?.(open);
    return () => {
      if (open) onOpenChange?.(false);
    };
  }, [onOpenChange, open]);

  const invalidateActiveRequest = useCallback(() => {
    lifecycleRef.current += 1;
    requestRef.current?.abort();
    requestRef.current = null;
    sendingRef.current = false;
  }, []);

  const close = useCallback(() => {
    invalidateActiveRequest();
    setStatus('checking');
    setUnavailableReason('none');
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, [invalidateActiveRequest]);

  const returnToLogin = () => {
    invalidateActiveRequest();
    setMessages([]);
    setInput('');
    setStatus('checking');
    setUnavailableReason('none');
    setOpen(false);
    window.requestAnimationFrame(onReturnToLogin);
  };

  useEffect(() => () => invalidateActiveRequest(), [invalidateActiveRequest]);

  useEffect(() => {
    if (!open) return;
    const lifecycle = ++lifecycleRef.current;
    void (async () => {
      await Promise.resolve();
      if (lifecycleRef.current !== lifecycle) return;
      setStatus('checking');
      setUnavailableReason('none');
      try {
        const readiness = await checkGuestProviderReadiness(provider);
        if (lifecycleRef.current !== lifecycle) return;
        if (readiness.configured) setStatus('ready');
        else {
          setUnavailableReason(readiness.reason);
          setStatus('unavailable');
        }
      } catch {
        if (lifecycleRef.current === lifecycle) setStatus('error');
      }
    })();
    return () => {
      if (lifecycleRef.current === lifecycle) lifecycleRef.current += 1;
    };
  }, [open, provider]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ));
      if (focusable.length === 0) return;
      // Keep every dialog control reachable even when the browser skips native buttons.
      const current = focusable.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? (current <= 0 ? focusable.length - 1 : current - 1)
        : (current + 1) % focusable.length;
      event.preventDefault();
      focusable[next]?.focus();
    };

    window.addEventListener('keydown', onKeyDown);
    window.requestAnimationFrame(() => {
      if (status === 'ready') composerRef.current?.focus();
      else panelRef.current?.querySelector<HTMLButtonElement>('.guest-lounge-close')?.focus();
    });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close, open, status]);

  useEffect(() => {
    if (!open || !messageListRef.current) return;
    messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
  }, [messages, open, status]);

  const send = async () => {
    const content = input.trim();
    if (!content || !provider || sendingRef.current) return;

    const controller = new AbortController();
    const lifecycle = ++lifecycleRef.current;
    requestRef.current = controller;
    sendingRef.current = true;
    setStatus('replying');

    try {
      const readiness = await checkGuestProviderReadiness(provider);
      if (lifecycleRef.current !== lifecycle || controller.signal.aborted) return;
      if (!readiness.configured) {
        setUnavailableReason(readiness.reason);
        setStatus('unavailable');
        return;
      }
      const guestMessage = createSessionMessage('guest', content);
      const nextMessages = [...messages, guestMessage];
      setInput('');
      setMessages(nextMessages);
      const reply = await requestGuestReply(provider, nextMessages, controller.signal);
      if (lifecycleRef.current !== lifecycle || controller.signal.aborted) return;
      setMessages((current) => [...current, createSessionMessage('rune', reply)]);
      setStatus('ready');
    } catch (error) {
      if (lifecycleRef.current !== lifecycle || controller.signal.aborted) return;
      if (error instanceof GuestProviderUnavailableError) {
        setUnavailableReason(error.reason);
        setStatus('unavailable');
      } else setStatus('error');
    } finally {
      if (lifecycleRef.current === lifecycle) {
        if (requestRef.current === controller) requestRef.current = null;
        sendingRef.current = false;
      }
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send();
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  const unavailable = status === 'unavailable';
  const terminal = unavailable || status === 'error';
  const interactionLocked = status !== 'ready';
  const unavailableCopy = (() => {
    if (status === 'error') return 'Rune 暫時無法回應。請稍後再試，或返回登入。';
    if (unavailableReason === 'missing-api-key') return '此 Provider 的執行期憑證已失效。請返回登入，解鎖後重新設定 Provider 憑證。';
    if (unavailableReason === 'missing-base-url') return '聊天 Provider 缺少服務位址。請返回登入，完成 Provider 設定。';
    if (unavailableReason === 'missing-model') return '聊天 Provider 尚未選擇模型。請返回登入，完成 Provider 設定。';
    if (unavailableReason === 'disabled') return '聊天 Provider 目前已停用。請返回登入後重新啟用。';
    return '目前沒有可用的聊天 Provider。請返回登入，解鎖後完成 Provider 設定。';
  })();

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="guest-lounge-trigger"
        aria-haspopup="dialog"
        aria-controls="guest-lounge-panel"
        aria-expanded={open}
        data-testid="guest-lounge-trigger"
        onClick={() => setOpen(true)}
      >
        進入待客廳
      </button>

      {open ? createPortal((
        <div className="guest-lounge-layer" data-testid="guest-lounge-layer">
          <button className="guest-lounge-scrim" type="button" aria-label="關閉待客廳" onClick={close} />
          <section
            ref={panelRef}
            id="guest-lounge-panel"
            className="guest-lounge-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-lounge-title"
            data-testid="guest-lounge-panel"
            data-guest-status={status}
          >
            <header className="guest-lounge-header">
              <div>
                <p className="guest-lounge-eyebrow">MOON GATE RECEPTION</p>
                <h2 id="guest-lounge-title">Rune · 待客廳</h2>
              </div>
              <button type="button" className="guest-lounge-close" aria-label="關閉待客廳" onClick={close}>
                <CloseIcon />
              </button>
            </header>

            <div
              ref={messageListRef}
              className="guest-lounge-messages"
              data-testid="guest-lounge-messages"
              aria-live="polite"
              aria-busy={status === 'replying' || undefined}
            >
              <article className="guest-lounge-intro guest-lounge-message guest-lounge-message--rune">
                <span className="guest-lounge-speaker"><img src={resolveRuneOrbAvatarAsset()} alt="" />Rune</span>
                <p>門還沒有打開。{!terminal ? <><br />但你可以先在這裡坐一會。</> : null}</p>
              </article>
              {!terminal ? <p className="guest-lounge-disclosure">本次對話不會保存。</p> : null}

              {!terminal ? messages.map((message) => (
                <article
                  key={message.id}
                  className={`guest-lounge-message guest-lounge-message--${message.role}`}
                  data-testid="guest-lounge-message"
                  data-role={message.role}
                >
                  <span>{message.role === 'guest' ? 'Guest' : 'Rune'}</span>
                  <p>{message.content}</p>
                </article>
              )) : null}

              {status === 'checking' || status === 'replying' ? (
                <div className="guest-lounge-replying" data-testid="guest-lounge-replying">
                  <i /><i /><i />
                  <span>{status === 'checking' ? '正在檢查訪客服務…' : 'Rune 正在回應…'}</span>
                </div>
              ) : null}

              {terminal ? (
                <div className="guest-lounge-unavailable" role="status" data-testid="guest-lounge-unavailable">
                  <p>訪客對話目前暫停。<br />{unavailableCopy}<br />你仍可以返回 Moon Gate，使用 Access Key 進入 Rune。</p>
                  <button type="button" onClick={returnToLogin}>返回登入</button>
                </div>
              ) : null}
            </div>

            {terminal ? null : (
              <form className="guest-lounge-composer" onSubmit={handleSubmit}>
                <label className="guest-lounge-sr-only" htmlFor="guest-lounge-input">傳訊息給 Rune</label>
                <textarea
                  ref={composerRef}
                  id="guest-lounge-input"
                  rows={2}
                  maxLength={2000}
                  value={input}
                  disabled={interactionLocked}
                  placeholder="在門外說幾句…"
                  data-testid="guest-lounge-input"
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                />
                <button
                  type="submit"
                  aria-label="傳送"
                  data-guest-status={status === 'replying' ? 'sending' : status}
                  data-testid="guest-lounge-send"
                  disabled={interactionLocked || !input.trim()}
                >
                  <SendIcon />
                </button>
              </form>
            )}
          </section>
        </div>
      ), document.querySelector('.rune-login-gate') ?? document.body) : null}
    </>
  );
}
