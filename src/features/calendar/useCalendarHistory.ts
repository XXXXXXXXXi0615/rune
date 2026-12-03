import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { CalendarEvent as StoredEvent } from '@/types';
import { compatibleEvent, type CalendarEvent } from './timelineModel';
type Command={id:string;before:StoredEvent|null;after:StoredEvent};
type HistoryNotice = { title: string; verb: string; action: 'undo' | 'redo' };
/** Session-local history, committed through the existing event actions. */
export function useCalendarHistory(enabled=true){
 const undoStack=useRef<Command[]>([]),redoStack=useRef<Command[]>([]);const [revision,setRevision]=useState(0);
 const [notice, setNotice] = useState<HistoryNotice | null>(null);
 const changed=()=>setRevision(n=>n+1);
 const record = (command: Command) => {
  undoStack.current = [...undoStack.current, command].slice(-50);
  redoStack.current = [];
  changed();
  setNotice({
   title: command.after.title,
   verb: command.after.deletedAt ? '已刪除' : command.before ? '已更新' : '已新增',
   action: 'undo',
  });
 };
 const save=(input:CalendarEvent)=>{
  const e=compatibleEvent(input),store=useAppStore.getState();
  const before=e.id?store.customEvents.find(item=>item.id===e.id)??null:null;
  if(before)store.updateCalendarEvent(e.id,e);else store.addCalendarEvent(e);
  const after=before?useAppStore.getState().customEvents.find(item=>item.id===e.id)!:useAppStore.getState().customEvents.find(item=>!store.customEvents.some(old=>old.id===item.id))!;
  record({id:after.id,before,after});return after;
 };
 const remove=(e:CalendarEvent)=>{const store=useAppStore.getState();const before=store.customEvents.find(item=>item.id===e.id);if(!before)return;store.deleteCalendarEvent(e.id);record({id:e.id,before,after:useAppStore.getState().customEvents.find(item=>item.id===e.id)!});};
 const apply=useCallback((command:Command,direction:'undo'|'redo')=>{
  const store=useAppStore.getState();const target=direction==='undo'?command.before:command.after;
  if(!target){store.deleteCalendarEvent(command.id);return;}
  // Apply only changed fields, preserving unrelated edits by other owners.
  const fields=new Set([...Object.keys(command.before||{}),...Object.keys(command.after)]);
  const patch:Record<string,unknown>={};
  for(const key of fields){if(['id','revision','createdAt','updatedAt'].includes(key))continue;const k=key as keyof StoredEvent;if(JSON.stringify(command.before?.[k])!==JSON.stringify(command.after[k]))patch[key]=target[k];}
  if(direction==='redo'&&!command.before)Object.assign(patch,target,{deletedAt:undefined});
  store.updateCalendarEvent(command.id,patch);
 },[]);
 const undo=useCallback(()=>{const c=undoStack.current.pop();if(c){apply(c,'undo');redoStack.current.push(c);changed();setNotice({title:c.after.title,verb:'已復原',action:'redo'});}},[apply]);
 const redo=useCallback(()=>{const c=redoStack.current.pop();if(c){apply(c,'redo');undoStack.current.push(c);changed();setNotice({title:c.after.title,verb:'已重做',action:'undo'});}},[apply]);
 useEffect(()=>{if(!enabled)return;const key=(e:KeyboardEvent)=>{if((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]'))return;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo();}else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[enabled,undo,redo]);
 useEffect(() => {
  if (!notice) return;
  const timeout = window.setTimeout(() => setNotice(null), 5000);
  return () => window.clearTimeout(timeout);
 }, [notice]);
 return {save,remove,undo,redo,notice,canUndo:undoStack.current.length>0,canRedo:redoStack.current.length>0,revision};
}
