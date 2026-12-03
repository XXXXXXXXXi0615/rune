import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { connectLiveTelemetry, liveTelemetry } from '@/features/tidewatch/liveTelemetry';
import { getAgentProvider } from '@/features/tidewatch/agentProviderRegistry';
import './AgentActivityCapsule.css';
const labels = { disconnected: 'Offline', ready: '就緒', running: 'Running', completed: 'Completed' };
function elapsed(ms: number) { const seconds=Math.max(0,Math.floor(ms/1000));return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`; }
export function AgentActivityCapsule() {
  const state=useSyncExternalStore(liveTelemetry.subscribe,liveTelemetry.getSnapshot);
  const provider=getAgentProvider(state.providerId)?.descriptor;
  const providerName=provider?.displayName ?? 'Agent';
  const navigate=useNavigate();
  const [now,setNow]=useState(Date.now);
  useEffect(connectLiveTelemetry,[]);
  useEffect(()=>{if(state.connection!=='running')return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[state.connection]);
  const snapshot=state.current;
  const metrics: string[]=[];
  if(state.connection==='running' && snapshot){
    if(snapshot.activity?.commandCount!==undefined)metrics.push(`${snapshot.activity?.commandCount} commands`);
    if(snapshot.activity?.changedFileCount!==undefined)metrics.push(`${snapshot.activity?.changedFileCount} files`);
    if(snapshot.startedAt!==undefined)metrics.push(elapsed(now-snapshot.startedAt));
  }
  if(state.connection==='completed' && snapshot?.startedAt!==undefined && snapshot.completedAt!==undefined)metrics.push(elapsed(snapshot.completedAt-snapshot.startedAt));
  const secondary=metrics.join(' · ');
  const name=`${providerName} ${state.connection}. ${secondary ? secondary+'. ' : ''}Open TIDEWATCH.`;
  return <div className="home-agent-capsule-slot"><button type="button" className="home-agent-capsule" data-testid="home-agent-capsule" data-state={state.connection} aria-label={name} onClick={()=>navigate('/tidewatch?view=agent')}>
    <span className="home-agent-capsule-state" role="status" aria-live="polite" aria-atomic="true"><span aria-hidden="true">{state.connection==='completed'?'✓':state.connection==='running'?'●':'○'}</span> {providerName} · {labels[state.connection]}</span>
    {secondary && <span className="home-agent-capsule-metrics" aria-live="off">{secondary}</span>}
  </button></div>;
}
