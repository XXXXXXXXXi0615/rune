import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { CallContextDrawer } from '@/components/call/CallContextDrawer';
import { useAppStore } from '@/store/useAppStore';
import { createDefaultStore } from '@/store/storage';
import { useCallStore } from '@/store/useCallStore';
import { createDailyLog } from './dailyLogActions';
import { toLocalDateString } from '@/utils/date';

it('reachable CallContextDrawer excludes private Daily Log title/body while retaining ordinary context', () => {
  useAppStore.setState({...createDefaultStore(),aiTyping:false});
  createDailyLog(toLocalDateString(),{title:'SECRET DAILY TITLE',content:'SECRET DAILY BODY'});
  useAppStore.getState().addJournalWorkspaceEntry({kind:'diary',author:'user',origin:'user',source:'chat',content:'ordinary content',title:'ordinary journal',tags:[],attachments:[],favorite:false,pinned:false,archived:false,aiAccess:'private'});
  (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  useCallStore.getState().startCall({kind:'voice',identityId:'qa',identityName:'QA',autoConnect:false});
  const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
  try {
    act(()=>root.render(<CallContextDrawer onClose={()=>{}} />));
    expect(container.textContent).toContain('ordinary journal');expect(container.textContent).not.toContain('SECRET DAILY');
    expect(Array.from(container.querySelectorAll('button')).some(button=>button.textContent?.includes('ordinary journal'))).toBe(true);
  } finally {act(()=>root.unmount());container.remove();useCallStore.getState().dismissCall();}
});
