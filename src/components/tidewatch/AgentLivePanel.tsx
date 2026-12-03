import { t } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { connectLiveTelemetry, liveTelemetry } from '@/features/tidewatch/liveTelemetry';
import { getAgentProvider } from '@/features/tidewatch/agentProviderRegistry';
import { AgentCouncilRoom } from './AgentCouncilRoom';
import { readCouncilAvatars, readCouncilScenario } from './agentCouncilFixture';
import './ActivityConsole.css';
const labels = { disconnected:'Disconnected · 活動未連線', ready:'Ready', running:'Running', completed:'Completed' };
function duration(ms: number) { const seconds=Math.max(0,Math.floor(ms/1000)); return `${Math.floor(seconds/60)}m ${seconds%60}s`; }
export function AgentLivePanel() {
  const state=useSyncExternalStore(liveTelemetry.subscribe,liveTelemetry.getSnapshot);
  const language = useAppStore(state => state.language);
  const copy = (key: string) => t(`terminal.${key}`, language);
  const provider=getAgentProvider(state.providerId)?.descriptor;
  const providerName=provider?.displayName ?? 'Agent';
  const [now,setNow]=useState(Date.now);
  useEffect(connectLiveTelemetry,[]);
  useEffect(() => { if(state.connection!=='running') return; const timer=setInterval(()=>setNow(Date.now()),1000); return ()=>clearInterval(timer); },[state.connection]);
  const s=state.current;
  const active=s && ['running','completed'].includes(state.connection);
  const end=state.connection==='completed'?s?.completedAt:now;
  const timing=s?.startedAt!==undefined && end!==undefined?duration(end-s.startedAt):'—';
  const [room,setRoom]=useState(false);
  const entryRef=useRef<HTMLButtonElement>(null);
  const scenario=readCouncilScenario(window.location.search);
  const avatars=readCouncilAvatars(window.location.search);
  return <div className="tw-agent-panel">
    {room ? <AgentCouncilRoom connection={state.connection} scenario={scenario} avatars={avatars} onExit={() => { setRoom(false); requestAnimationFrame(() => entryRef.current?.focus()); }} /> : <>
    <section className="ac-entry" aria-label={copy('room')}>
      <div className="ac-entry-head"><h2>{copy('room')}</h2><span className="ac-entry-state" data-state={state.connection} data-testid="agent-council-entry-state">{copy(state.connection === 'disconnected' ? 'disconnected' : state.connection === 'running' ? 'thinking' : state.connection === 'completed' ? 'idle' : 'online')}</span></div>
      <p>{copy('roomIntro')}</p>
      <button ref={entryRef} className="lg-btn" type="button" data-testid="agent-council-entry"
        disabled={state.connection === 'disconnected'} aria-describedby={state.connection === 'disconnected' ? 'terminal-room-disabled' : undefined}
        onClick={() => setRoom(true)}>{copy('openRoom')}</button>
      {state.connection === 'disconnected' && <p id="terminal-room-disabled">{copy('roomDisabled')}</p>}
    </section>
    <section className="tw-activity-console tw-agent-console" aria-label={copy('activityLog')}>
    <header className="tw-console-header"><h2>{copy('activityLog')}</h2></header>
    {state.connection === 'disconnected' && <p className="tw-console-note">{copy('roomHint')}</p>}
    <div className="tw-bridge-status" data-testid="tidewatch-codex-bridge" data-state={state.connection} role="status"><span aria-hidden="true"/><strong>{providerName} · {labels[state.connection]}</strong></div>
    <section className="tw-section"><h2 className="tw-section-title">CURRENT</h2>
      {active ? <div className="tw-current-run" data-testid="tidewatch-current-run">
        <dl className="tw-live-ids"><div><dt>SESSION</dt><dd title={s.sessionId}>{s.sessionId}</dd></div><div><dt>TURN</dt><dd title={s.turnId}>{s.turnId}</dd></div></dl>
        <div className="tw-run-metrics"><span><small>{state.connection==='running'?'ELAPSED':'DURATION'}</small>{timing}</span><span><small>COMMANDS</small>{s.activity?.commandCount ?? 'Not Recorded'}</span><span><small>FILES</small>{s.activity?.changedFileCount ?? 'Not Recorded'}</span>{state.connection==='completed' && <span><small>COMPLETED AT</small><time dateTime={new Date(s.completedAt!).toISOString()}>{new Date(s.completedAt!).toLocaleTimeString()}</time></span>}</div>
      </div> : <div className="tw-agent-empty"><p>Unavailable · 目前沒有可驗證的即時工作資料。</p></div>}
    </section>
    <details className="tw-agent-history-disclosure" data-testid="tidewatch-agent-history"><summary>HISTORY · READ ONLY<span>歷史紀錄 · 非 Live</span></summary><div className="tw-console-history">{state.history.length===0?<p className="tw-live-history-empty">Not Recorded · 尚無歷史紀錄。</p>:<div className="tw-agent-trace">{state.history.map(r=><div className="tw-agent-event" key={JSON.stringify([r.providerId,r.instanceId,r.sessionId,r.turnId])}><time title="歷史紀錄觀測日期">{new Date(r.observedAt).toLocaleDateString()}</time><span>COMPLETED · HISTORICAL</span><strong title={r.turnId}>{r.turnId}</strong></div>)}</div>}</div></details>
    </section>
    </>}
  </div>;
}
