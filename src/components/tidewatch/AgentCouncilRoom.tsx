import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RuneGlassSurface } from '@/components/ui/rune';
import { getAsset } from '@/store/assets';
import {
  COUNCIL_PEERS,
  type CouncilAvatarSource,
  type CouncilJob,
  type CouncilMessage,
  type CouncilMessageState,
  type CouncilPeerId,
  type CouncilScenario,
} from './agentCouncilFixture';
import './AgentCouncil.css';

type CouncilConnection = 'disconnected' | 'ready' | 'running' | 'completed';

const STATE_LABEL: Record<CouncilMessageState, string> = {
  sending: '未送出',
  running: '執行中',
  done: '完成',
  failed: '失敗',
  stopped: '已停止',
};

const CONNECTION_LABEL: Record<CouncilConnection, string> = {
  disconnected: 'Offline',
  ready: 'Ready',
  running: 'Running',
  completed: 'Completed',
};

function clock(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** Icon-first controls. Every icon keeps an accessible name and a 44px target. */
const ICONS = {
  stop: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.2" y="7.2" width="9.6" height="9.6" rx="2.2" fill="currentColor" /></svg>,
  send: <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4.4 11.6 19.2 5.2c.6-.3 1.2.3.9.9l-6.4 14.8c-.3.6-1.2.6-1.4-.1l-1.6-5.2-5.2-1.6c-.7-.2-.7-1.1-.1-1.4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>,
  copy: <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="8.6" y="8.6" width="10.4" height="10.4" rx="2.4" stroke="currentColor" strokeWidth="1.5" /><path d="M15.4 8.6V6.8a2 2 0 0 0-2-2H6.8a2 2 0 0 0-2 2v6.6a2 2 0 0 0 2 2h1.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>,
  close: <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>,
  panel: <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.6" y="5.2" width="16.8" height="13.6" rx="2.4" stroke="currentColor" strokeWidth="1.5" /><path d="M3.6 9.4h16.8M7 12.6h5.2M7 15.4h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>,
} satisfies Record<string, ReactNode>;

function useAvatarUrl(source?: CouncilAvatarSource) {
  const key = source ? `${source.kind}:${source.kind === 'url' ? source.src : source.id}` : '';
  const [resolved, setResolved] = useState<{ key: string; url: string | null }>({ key, url: source?.kind === 'url' ? source.src : null });
  useEffect(() => {
    if (!source || source.kind !== 'asset') return;
    let active = true;
    let objectUrl: string | null = null;
    void getAsset(source.id).then(blob => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setResolved({ key, url: objectUrl });
    }).catch(() => { /* fallback to the built-in mark */ });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [key, source]);
  if (resolved.key !== key) return source?.kind === 'url' ? source.src : null;
  return resolved.url;
}

function Avatar({ peer, source }: { peer: CouncilPeerId; source?: CouncilAvatarSource }) {
  const url = useAvatarUrl(source);
  // Failure is keyed to the URL, so a new source retries without an effect.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = url !== null && failedUrl === url;
  return <span className={`ac-avatar ac-avatar--${peer}`} aria-hidden="true" data-testid={`council-avatar-${peer}`}>
    {url && !failed
      ? <img src={url} alt="" draggable={false} onError={() => setFailedUrl(url)} />
      : peer === 'deepseek'
        ? <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.4 20.4 12 12 20.6 3.6 12z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><circle cx="12" cy="12" r="2.2" fill="currentColor" /></svg>
        : <svg viewBox="0 0 24 24" fill="none"><path d="M8.4 5.6 3.4 12l5 6.4M15.6 5.6l5 6.4-5 6.4M13.2 4.8l-2.4 14.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
  </span>;
}

function PeerCard({ peer, connection, preview, avatar }: {
  peer: CouncilPeerId; connection: CouncilConnection; preview: boolean; avatar?: CouncilAvatarSource;
}) {
  const descriptor = COUNCIL_PEERS[peer];
  const state = preview ? 'preview' : connection === 'disconnected' ? 'offline' : connection;
  const stateLabel = preview ? 'PREVIEW' : CONNECTION_LABEL[connection];
  return (
    <article className="ac-peer" data-peer={peer} data-connection={state} data-testid={`council-peer-${peer}`}>
      <div className="ac-peer-head">
        <Avatar peer={peer} source={avatar} />
        <div className="ac-peer-name">
          <strong>{descriptor.name}</strong>
          <small>{descriptor.role}</small>
        </div>
      </div>
      <div className="ac-peer-foot">
        <details className="ac-peer-model" data-testid={`council-model-${peer}`}>
          <summary>模型 ID</summary>
          <code>{preview ? descriptor.model : '— 未連線'}</code>
        </details>
        <span className="ac-peer-state" data-state={state} role="status">{stateLabel}</span>
      </div>
    </article>
  );
}

function MessageRow({ message, copied, onCopy, avatar }: {
  message: CouncilMessage; copied?: 'copied' | 'failed'; onCopy: (message: CouncilMessage) => void; avatar?: CouncilAvatarSource;
}) {
  const mine = message.role === 'user';
  const peer = message.role === 'user' ? null : message.role;
  const meta = (
    <footer className="ac-meta">
      <time>{message.at}</time>
      {message.state && <span className="ac-chip" data-state={message.state}>{STATE_LABEL[message.state]}</span>}
      <button type="button" className="ac-copy" data-testid={`council-copy-${message.id}`} onClick={() => onCopy(message)}
        title="複製訊息" aria-label={`複製${mine ? '使用者' : COUNCIL_PEERS[message.role as CouncilPeerId].name}訊息`}>
        {ICONS.copy}
      </button>
      {copied && <span className="ac-copy-state" role="status">{copied === 'copied' ? '已複製' : '複製失敗'}</span>}
    </footer>
  );

  if (message.kind === 'note') {
    return <li className="ac-row ac-row--note" data-role="system" data-kind="note">
      <p className="ac-note">{message.text}<time>{message.at}</time></p>
    </li>;
  }
  if (message.kind === 'tool' && message.tool) {
    const peerId = message.role as CouncilPeerId;
    return <li className="ac-row ac-row--agent" data-role={peerId} data-kind="tool" data-state={message.state} data-testid={`council-message-${message.id}`}>
      <Avatar peer={peerId} source={avatar} />
      <div className="ac-tool" data-state={message.state}>
        <header><span className="ac-tool-label">TOOL CALL</span><strong>{message.tool.name}</strong></header>
        <code className="ac-tool-args">{message.tool.args}</code>
        {message.tool.result && <p className="ac-tool-result">{message.tool.result}</p>}
        <footer><span className="ac-chip" data-state={message.state}>{message.state ? STATE_LABEL[message.state] : ''}</span><time>{message.at}</time></footer>
      </div>
    </li>;
  }
  const kind = message.kind === 'error' ? 'error' : message.kind === 'code' ? 'code' : 'text';
  return <li className={`ac-row ${mine ? 'ac-row--user' : 'ac-row--agent'}`} data-role={message.role} data-kind={kind} data-state={message.state} data-testid={`council-message-${message.id}`}>
    {peer && <Avatar peer={peer} source={avatar} />}
    <div className={`ac-bubble ac-bubble--${message.role}${kind === 'error' ? ' is-error' : ''}`}>
      {kind === 'error' && <span className="ac-error-label">ERROR · {message.role === 'codex' ? 'Codex provider' : 'DSH primary'}</span>}
      {message.code
        ? <pre className="ac-code" data-lang={message.code.lang}><code>{message.code.body}</code></pre>
        : <p>{message.text}</p>}
      {meta}
    </div>
  </li>;
}

export function AgentCouncilRoom({ connection, scenario, onExit, avatars = {} }: {
  connection: CouncilConnection;
  scenario: CouncilScenario | null;
  onExit: () => void;
  avatars?: Partial<Record<CouncilPeerId, CouncilAvatarSource>>;
}) {
  const [messages, setMessages] = useState<CouncilMessage[]>(() => scenario?.messages ?? []);
  const [job, setJob] = useState<CouncilJob | null>(() => scenario?.job ?? null);
  const [status, setStatus] = useState<string>(() => scenario?.id ?? 'offline');
  const [draft, setDraft] = useState('');
  const [localOnly, setLocalOnly] = useState(false);
  const [copied, setCopied] = useState<Record<string, 'copied' | 'failed'>>({});
  const root = useRef<HTMLElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    root.current?.focus();
    return () => { timers.current.forEach(id => window.clearTimeout(id)); timers.current = []; };
  }, []);

  const preview = scenario !== null;
  const canSend = preview;
  const canStop = preview && job?.state === 'running';

  const copy = async (message: CouncilMessage) => {
    const value = message.text ?? message.code?.body ?? message.tool?.result ?? '';
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = value; area.readOnly = true; area.style.position = 'fixed'; area.style.opacity = '0';
        document.body.appendChild(area); area.select(); ok = document.execCommand('copy'); area.remove();
      } catch { ok = false; }
    }
    setCopied(previous => ({ ...previous, [message.id]: ok ? 'copied' : 'failed' }));
    timers.current.push(window.setTimeout(() => setCopied(previous => {
      const next = { ...previous };
      delete next[message.id];
      return next;
    }), 1600));
  };

  const send = () => {
    const text = draft.trim();
    if (!text || !canSend) return;
    const id = `local-${Date.now()}`;
    setMessages(list => [...list, { id, role: 'user', kind: 'text', at: clock(), state: 'sending', text }]);
    setDraft('');
    setLocalOnly(true);
  };

  const stop = () => {
    if (!canStop) return;
    setJob(current => current ? { ...current, state: 'cancelled', phase: 'cancelled · 已停止（原型）' } : current);
    setMessages(list => [
      ...list.map(message => message.kind === 'tool' && message.state === 'running' ? { ...message, state: 'stopped' as const } : message),
      { id: `stop-${Date.now()}`, role: 'deepseek', kind: 'note', at: clock(), state: 'done', text: '已停止。本原型沒有啟動真實程序，沒有子程序需要回收，也沒有請求被送出。' },
    ]);
    setStatus('cancelled');
  };

  return <RuneGlassSurface
    ref={root as never}
    variant="moon"
    scrim="local"
    tabIndex={-1}
    role="region"
    aria-label="Agent Council 對話室"
    className="ac-room"
    data-council-state={status}
    data-council-mode={preview ? 'preview' : 'offline'}
    data-testid="agent-council-room"
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onExit(); } }}
  >
    <header className="ac-head">
      <div className="ac-head-top">
        <div className="ac-head-title">
          <p className="ac-eyebrow">OBSERVATORY</p>
          <h2>Agent Council</h2>
        </div>
        <div className="ac-head-actions">
          <button type="button" className="ac-iconbtn ac-iconbtn--panel" onClick={onExit} title="返回 Activity Console" aria-label="Activity Console">
            {ICONS.panel}<span>Console</span>
          </button>
          <button type="button" className="ac-iconbtn ac-iconbtn--close" onClick={onExit} title="關閉對話室" aria-label="關閉對話室" data-testid="agent-council-close">
            {ICONS.close}
          </button>
        </div>
      </div>
      <div className="ac-peers">
        <PeerCard peer="deepseek" connection={connection} preview={preview} avatar={avatars.deepseek} />
        <PeerCard peer="codex" connection={connection} preview={preview} avatar={avatars.codex} />
      </div>
      {preview && <p className="ac-preview" data-testid="council-preview-banner">PREVIEW · Fixture 樣本，非即時連線，也不會送出任何請求。</p>}
      {job && <div className="ac-job" data-state={job.state} data-testid="council-job">
        <div className="ac-job-copy"><strong>{job.phase}</strong><span>{job.progress}%</span></div>
        <div className="ac-job-track" role="progressbar" aria-label="任務進度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress}><i style={{ width: `${job.progress}%` }} /></div>
        <button type="button" className="ac-stop" data-testid="council-stop" onClick={stop} disabled={!canStop} title="停止目前的任務">
          {ICONS.stop}<span>停止</span>
        </button>
      </div>}
    </header>

    <ol className="ac-thread" data-testid="council-thread" role="log" aria-live="polite" aria-relevant="additions">
      {messages.length === 0
        ? <li className="ac-empty" data-testid="council-offline">
          <strong>Offline</strong>
          <p>DeepSeek 與 Codex 目前未連線。這個原型不建立連線，也不顯示任何 Agent 回覆。</p>
          <p className="ac-empty-note">本原型只交付呈現與隔離互動；Runtime 需另行批准。</p>
        </li>
        : messages.map(message => <MessageRow key={message.id} message={message} copied={copied[message.id]} onCopy={copy} avatar={message.role === 'user' ? undefined : avatars[message.role]} />)}
    </ol>

    <footer className="ac-composer">
      <label className="ac-composer-label" htmlFor="council-composer">輸入訊息</label>
      <textarea
        id="council-composer"
        data-testid="council-composer"
        value={draft}
        rows={2}
        placeholder={canSend ? '輸入訊息 · Enter 送出，Shift+Enter 換行' : 'Offline · 未連線，無法送出'}
        disabled={!canSend}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); }
        }}
      />
      <div className="ac-composer-actions">
        <p className="ac-composer-note" role="status">{localOnly ? '訊息留在本機，未送出。' : canSend ? 'Enter 送出 · Shift+Enter 換行' : 'Offline · 本原型不建立連線'}</p>
        <button type="button" className="ac-send" data-testid="council-send" onClick={send} disabled={!canSend || draft.trim().length === 0} title="送出訊息">
          {ICONS.send}<span>送出</span>
        </button>
      </div>
    </footer>
  </RuneGlassSurface>;
}
