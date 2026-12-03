import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Quest } from '@/store/useQuestStore';
import { useQuestStore } from '@/store/useQuestStore';
import { localDateKey } from '@/utils/date';
import { addDays, atMinute, dayStart, isToday, layoutDay, minuteOfDay, timeLabel, type CalendarEvent, type Occurrence } from '@/features/calendar/timelineModel';

export function useCalendarMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => { clearTimeout(timer); if (document.hidden) return; setNow(new Date()); timer = setTimeout(tick, 60000 - Date.now() % 60000); };
    tick(); document.addEventListener('visibilitychange', tick);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return now;
}
export function CalendarTimeline({ dates, selectedDate, items, onCreate, onEdit, onChange, onDelete, quests = [], ghost }: {
  dates: string[]; selectedDate: string; items: Occurrence[]; onCreate: (start:number,end:number) => void;
  onEdit: (e:CalendarEvent) => void; onChange?: (e:CalendarEvent) => void; onDelete?: (e:CalendarEvent) => void; quests?: Quest[]; ghost?: CalendarEvent | null;
}) {
  const now = useCalendarMinute();
  const scroll = useRef<HTMLDivElement>(null);
  const [rowHeight, setRowHeight] = useState(() => innerWidth >= 768 ? 64 : 56);
  const [preview, setPreview] = useState<{id:string;start:number;end:number} | null>(null);
  const [selection, setSelection] = useState<{date:string;from:number;to:number} | null>(null);
  const gesture = useRef<{x:number;y:number;minute:number;date:string;timer?:ReturnType<typeof setTimeout>;active:boolean} | null>(null);
  const movement = useRef<{e:CalendarEvent; x:number;y:number;start:number;end:number;resize:boolean;active:boolean;timer?:ReturnType<typeof setTimeout>;pointerId:number;scrollTop:number} | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  const didMove = useRef(false);
  useEffect(() => { const resize=()=>setRowHeight(innerWidth>=768?64:56); window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize); },[]);
  const visible = items;
  const layouts = useMemo(() => dates.map(date => layoutDay(visible,date)),[dates,visible]);
  useEffect(() => {
    const node = scroll.current; if(!node) return;
    const first = items.filter(o=>!o.event.allDay && o.start >= +dayStart(selectedDate) && o.start < +addDays(dayStart(selectedDate),1)).sort((a,b)=>a.start-b.start)[0];
    const minute = isToday(selectedDate) ? minuteOfDay(Date.now())-90 : first ? minuteOfDay(first.start)-60 : 480;
    node.scrollTop=Math.max(0,minute)*rowHeight/60;
    // Event edits must not interrupt the user's scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[selectedDate,rowHeight,dates.length]);
  useEffect(()=>()=>{clearTimeout(gesture.current?.timer);clearTimeout(movement.current?.timer);},[]);
  useEffect(()=>{
    const touch=(e:TouchEvent)=>{if(gesture.current?.active||movement.current?.active)e.preventDefault();};
    const cancel=(e:KeyboardEvent)=>{if(e.key==='Escape'){clearTimeout(gesture.current?.timer);clearTimeout(movement.current?.timer);gesture.current=null;movement.current=null;setSelection(null);setPreview(null);}};
    document.addEventListener('touchmove',touch,{passive:false});window.addEventListener('keydown',cancel);
    return()=>{document.removeEventListener('touchmove',touch);window.removeEventListener('keydown',cancel);};
  },[]);
  const minuteAt = (y:number,node:HTMLElement) => Math.max(0,Math.min(1425,Math.round((y-node.getBoundingClientRect().top)/rowHeight*60/15)*15));
  return <div className="ct-scroll" ref={scroll} data-testid="calendar-timeline" aria-label="24 小時時間軸">
    <div className="ct-grid" style={{'--hour-height':`${rowHeight}px`,'--days':dates.length} as CSSProperties}>
      <div className="ct-hours" aria-hidden="true">{Array.from({length:24},(_,h)=><span key={h} style={{top:h*rowHeight,visibility:dates.some(d=>isToday(d,now)) && Math.abs(h*60-minuteOfDay(+now))<18?'hidden':undefined}}>{String(h).padStart(2,'0')}:00</span>)}</div>
      <div className="ct-days" ref={columns}>
        {dates.map((date,index)=><div key={date} className={`ct-day ${isToday(date,now)?'is-today':''}`} data-date={date} tabIndex={0} role="group" aria-label={`${date} 時間軸；Enter 新增日程`} onKeyDown={e=>{if(e.target===e.currentTarget&&e.key==='Enter')onCreate(atMinute(date,480),atMinute(date,540));}}
          onPointerDown={e=>{
            if(e.target!==e.currentTarget || e.button!==0)return;
            const minute=minuteAt(e.clientY,e.currentTarget);
            const g={x:e.clientX,y:e.clientY,minute,date,active:e.pointerType==='mouse',timer:undefined as ReturnType<typeof setTimeout>|undefined};gesture.current=g;
            if(g.active){e.currentTarget.setPointerCapture(e.pointerId);setSelection({date,from:minute,to:minute+60});}
            else {const node=e.currentTarget;const id=e.pointerId;g.timer=setTimeout(()=>{g.active=true;node.setPointerCapture(id);setSelection({date,from:minute,to:minute+60});},350);}
          }}
          onPointerMove={e=>{const g=gesture.current;if(!g)return;if(!g.active && Math.hypot(e.clientX-g.x,e.clientY-g.y)>8){clearTimeout(g.timer);gesture.current=null;return;}if(g.active){const m=minuteAt(e.clientY,e.currentTarget);if(Math.abs(e.clientY-g.y)>5)setSelection({date,from:Math.min(m,g.minute),to:Math.max(m,g.minute)+15});}}}
          onPointerUp={e=>{const g=gesture.current;clearTimeout(g?.timer);if(g?.active){const moved=Math.abs(e.clientY-g.y)>5;const m=minuteAt(e.clientY,e.currentTarget);onCreate(atMinute(g.date,moved?Math.min(m,g.minute):g.minute),atMinute(g.date,moved?Math.max(m,g.minute)+15:Math.min(g.minute+60,1440)));}gesture.current=null;setSelection(null);}}
          onPointerCancel={()=>{clearTimeout(gesture.current?.timer);gesture.current=null;setSelection(null);}}>
          {layouts[index].map(s=><button tabIndex={0} type="button" key={`${s.event.id}:${layouts[index].filter(other=>other.event.id===s.event.id).indexOf(s)}`} className="ct-event" data-event-id={s.event.id} aria-label={`${s.event.title} ${timeLabel(s.start)}–${timeLabel(s.end)}`} style={{top:(preview?.id===s.event.id&&localDateKey(new Date(preview.start))===date?minuteOfDay(preview.start):s.top)*rowHeight/60,height:Math.max(24,(preview?.id===s.event.id?(preview.end-preview.start)/60000:s.minutes)*rowHeight/60),opacity:preview?.id===s.event.id&&localDateKey(new Date(preview.start))!==date?.45:1,left:`calc(${s.column/s.columns*100}% + 3px)`,width:`calc(${100/s.columns}% - 6px)`,'--event-color':`var(${s.event.calendarId==='work'?'--teal':s.event.calendarId==='family'?'--amber':'--accent'})`} as CSSProperties}
            onClick={e=>{e.stopPropagation();if(!didMove.current)onEdit(s.event);didMove.current=false;}}
            onPointerDown={e=>{
              e.stopPropagation();if(!onChange || e.button!==0)return;didMove.current=false;
              const m={e:s.event,x:e.clientX,y:e.clientY,start:s.event.start,end:s.event.end,resize:(e.target as HTMLElement).dataset.resize==='true',active:e.pointerType==='mouse',pointerId:e.pointerId,scrollTop:scroll.current!.scrollTop,timer:undefined as ReturnType<typeof setTimeout>|undefined};movement.current=m;
              const node=e.currentTarget;if(m.active)node.setPointerCapture(e.pointerId);else m.timer=setTimeout(()=>{m.active=true;node.setPointerCapture(m.pointerId);},350);
            }}
            onPointerMove={e=>{
              const m=movement.current;if(!m)return;
              if(!m.active){if(Math.hypot(e.clientX-m.x,e.clientY-m.y)>8){clearTimeout(m.timer);movement.current=null;}return;}
              if(Math.hypot(e.clientX-m.x,e.clientY-m.y)<5)return;
              didMove.current=true;
              const delta=Math.round((e.clientY-m.y+scroll.current!.scrollTop-m.scrollTop)/rowHeight*60/15)*15*60000;
              const rect=columns.current!.getBoundingClientRect();
              const dayIndex=Math.max(0,Math.min(dates.length-1,Math.floor((e.clientX-rect.left)/rect.width*dates.length)));
              const sourceDate=dayStart(s.start);const targetDate=dayStart(dates[dayIndex]);
              const dayShift=+targetDate-+sourceDate;
              const start=m.resize?m.start:m.start+delta+dayShift;
              const end=m.resize?Math.max(m.start+15*60000,m.end+delta):m.end+delta+dayShift;
              
              setPreview({id:m.e.id,start,end});
              const scroller=scroll.current!;const box=scroller.getBoundingClientRect();if(e.clientY>box.bottom-36)scroller.scrollTop+=8;else if(e.clientY<box.top+36)scroller.scrollTop-=8;
            }}
            onPointerUp={e=>{e.stopPropagation();const m=movement.current;clearTimeout(m?.timer);if(m&&didMove.current&&preview){onChange?.({...m.e,start:preview.start,end:preview.end});}movement.current=null;setPreview(null);}}
            onPointerCancel={()=>{clearTimeout(movement.current?.timer);movement.current=null;setPreview(null);didMove.current=true;}}
            onKeyDown={e=>{if(!onChange)return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();onDelete?.(s.event);}if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const delta=e.key==='ArrowUp'?-900000:e.key==='ArrowDown'?900000:e.key==='ArrowLeft'?-1:1; if(Math.abs(delta)===1){const start=+addDays(s.event.start,delta),end=+addDays(s.event.end,delta);onChange({...s.event,start,end});}else if(e.shiftKey)onChange({...s.event,end:Math.max(s.event.start+900000,s.event.end+delta)});else onChange({...s.event,start:s.event.start+delta,end:s.event.end+delta});}}}>
            <strong><span className="ct-event-full">{s.event.title}</span><span className="ct-event-short" aria-hidden="true">{Array.from(s.event.title).slice(0,2).join('')}</span></strong><small>{timeLabel(s.start)}–{timeLabel(s.end)}</small>{onChange&&<span className="ct-resize" data-resize="true" aria-hidden="true"/>}
          </button>)}
          {quests.filter(q=>q.dueAt&&q.dueAt.includes('T')&&localDateKey(new Date(q.dueAt))===date).map(q=><button tabIndex={0} key={q.id} className={`ct-quest ${q.status==='completed'?'is-complete':''}`} style={{top:minuteOfDay(Date.parse(q.dueAt!))*rowHeight/60}} onClick={()=>useQuestStore.getState().toggleQuestCompletion(q.id)} aria-label={`切換完成：${q.title}`}>○ {q.title}</button>)}
          {((selection?.date===date&&selection)||(ghost&&!ghost.allDay&&new Date(ghost.start).toDateString()===dayStart(date).toDateString()?{from:minuteOfDay(ghost.start),to:minuteOfDay(ghost.end)}:null))&&(()=>{const s=selection?.date===date?selection!:{from:minuteOfDay(ghost!.start),to:Math.min(1440,minuteOfDay(ghost!.start)+(ghost!.end-ghost!.start)/60000)};return <div className="ct-ghost" style={{top:s.from*rowHeight/60,height:(s.to-s.from)*rowHeight/60}}>新日程</div>;})()}
          {preview&&localDateKey(new Date(preview.start))===date&&!layouts[index].some(s=>s.event.id===preview.id)&&<div className="ct-ghost" style={{top:minuteOfDay(preview.start)*rowHeight/60,height:Math.max(24,(preview.end-preview.start)/60000*rowHeight/60)}}>移動到 {timeLabel(preview.start)}</div>}
          {(dates.length>1||isToday(date,now))&&<div className={`ct-now ${isToday(date,now)?'is-today':'is-muted'}`} style={{transform:`translateY(${minuteOfDay(+now)*rowHeight/60}px)`}}><span>{timeLabel(+now)}</span><i/></div>}
        </div>)}
      </div>
    </div>
  </div>;
}
