import { CalendarHoverHint } from '@/components/calendar/CalendarHoverHint';
import { animateCalendarAgenda, calendarMotionMs, calendarSelectionHaptic, useCalendarHighlight } from '@/components/calendar/useCalendarGlassMotion';
import { t, getLanguage } from '@/i18n';
import { CalendarAllDay } from '@/components/calendar/CalendarAllDay';
import { anniversaryOccursOnDate } from '@/components/calendar/anniversaryPanelModel';
import { useCalendarHistory } from '@/features/calendar/useCalendarHistory';
import { createPortal } from 'react-dom';
import { CalendarDateMenu, type CalendarDateAction, type CalendarDateAnchor } from '@/components/calendar/CalendarDateMenu';
import { CalendarDisplaySettings } from '@/components/calendar/CalendarDisplaySettings';
import { CalendarPanel } from '@/components/calendar/CalendarPanel';
import { CycleDayMarks } from '@/components/calendar/CycleStudioPanel';
import { CalendarLifeHub } from '@/components/calendar/CalendarLifeHub';
import { CalendarTodoList } from '@/components/calendar/CalendarTodoList';
import { HolidayDayIdentity } from '@/components/calendar/HolidayDayIdentity';
import { PeriodRecordSheet } from '@/components/period/PeriodRecordSheet';
import { CountdownEditorSheet } from '@/components/countdown/CountdownEditorSheet';
import { loadPeriodRecords, periodCoversDate, type PeriodRecord } from '@/utils/periodStorage';
import { buildCycleStudio } from '@/features/calendar/cycleStudioModel';
import { selectAnniversaryProjection } from '@/features/anniversary/anniversarySelectors';
import { useCountdownStore, selectCountdownEvents } from '@/features/countdown/useCountdownStore';
import type { CountdownEvent } from '@/features/countdown/countdownEngine';
import { CALENDAR_CATEGORIES } from '@/features/calendar/timelineModel';
import { LUNAR_DAYS_ZH, dayGanzhi, fiveElementOf, dayStem, solarTermInstant, SOLAR_TERM_NAMES } from '@/calendar/core';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { useAppStore } from '@/store/useAppStore';
import { useQuestStore } from '@/store/useQuestStore';
import { isLocalDateKey, localDateKey } from '@/utils/date';
import { CalendarEventEditor } from '@/components/calendar/CalendarEventEditor';
import { CalendarTimeline, useCalendarMinute } from '@/components/calendar/CalendarTimeline';
import { RuneSegmentedControl } from '@/components/ui/rune';
import { AppIcon } from '@/components/icons/AppIcon';
import { addDays, atMinute, normalizeTimelineEvent, dayStart, isToday, occurrences, compatibleEvent, weekDates, type CalendarEvent } from '@/features/calendar/timelineModel';
import '@/styles/calendar-timeline.css';
import '@/styles/calendar-glass.css';
import '@/styles/calendar-dialogs.css';
type Range='day'|'week'|'month';
function lunar(date:string,full=false){try{const format=new Intl.DateTimeFormat('zh-CN-u-ca-chinese',full?{year:'numeric',month:'long',day:'numeric'}:{day:'numeric'});return format.formatToParts(new Date(`${date}T12:00:00`)).map(p=>p.type==='day'?LUNAR_DAYS_ZH[Number(p.value)-1]||p.value:p.value).join('').replace(/^\d{4}/,'').replace(/日$/,'');}catch{return '';}}
function loadPreferences(){try{return JSON.parse(localStorage.getItem('lunartide-calendar-display-v1')||'{}');}catch{return {};}}
function weekNumber(date:string){const d=dayStart(date);d.setDate(d.getDate()+3-(d.getDay()+6)%7);const first=new Date(d.getFullYear(),0,4);return 1+Math.round((+d-+first)/86400000/7);}
export function CalendarPage() {
 const location=useLocation(),navigate=useNavigate();const params=new URLSearchParams(location.search);const now=useCalendarMinute();
 const [wide,setWide]=useState(false);useEffect(()=>{const node=document.getElementById('calendar-view');if(!node)return;const observer=new ResizeObserver(()=>setWide(node.clientWidth>=600));observer.observe(node);return()=>observer.disconnect();},[]);
 const date=isLocalDateKey(params.get('date')||'')?params.get('date')!:localDateKey(now);const range=(['day','week','month'].includes(params.get('range')||'')?params.get('range'):(isLocalDateKey(params.get('date')||'')?'day':'month')) as Range;
 const events=useAppStore(s=>s.customEvents);const [draft,setDraft]=useState<CalendarEvent|null>(null);
 const [dateMenu,setDateMenu]=useState<CalendarDateAnchor|null>(null);const hold=useRef<{timer?:ReturnType<typeof setTimeout>;x:number;y:number;fired:boolean}|null>(null);const [panel,setPanel]=useState<'important'|'search'|'categories'|'life'|'cycle'|null>(()=>['life','anniversary'].includes(params.get('view')||'')?'life':null);const [query,setQuery]=useState('');
 const reduce=useReducedMotion();const monthCard=useRef<HTMLDivElement>(null);const monthGrid=useRef<HTMLDivElement>(null);const monthGesture=useRef<{x:number;y:number;id:number;axis?:'x'|'y';dx:number}|null>(null);const monthDragged=useRef(false);
 useCalendarHighlight(monthCard,range==='month',!!reduce);
const [direction,setDirection]=useState(0);const swipe=useRef<{x:number;y:number;axis?:'x'|'y'}|null>(null);const swiped=useRef(false);
 useEffect(()=>{const view=new URLSearchParams(location.search).get('view');if(view==='life'||view==='anniversary'){setLifeTab(view==='life'?'objects':'anniversary');setPanel('life');}},[location.search]);
 const [preferences,setPreferences]=useState(()=>loadPreferences());
 const weekStart:0|1=preferences.weekStart===0?0:1;const hidden=useMemo<string[]>(()=>Array.isArray(preferences.hidden)?preferences.hidden:[],[preferences.hidden]);
 const savePreference=(patch:Record<string,unknown>)=>setPreferences((old:Record<string,unknown>)=>{const next={...old,...patch};localStorage.setItem('lunartide-calendar-display-v1',JSON.stringify(next));return next;});
 const [records,setRecords]=useState(loadPeriodRecords);
 const [periodEditor,setPeriodEditor]=useState<{ date: string; record: PeriodRecord | null }>();
 const cycleTrigger = useRef<HTMLButtonElement>(null);
 const openCycle = (trigger: HTMLButtonElement) => {
  trigger.focus({ preventScroll: true });
  if (panel === 'cycle') setPanel(null);
  navigate(`/period?date=${encodeURIComponent(date)}`);
 };
 useEffect(() => {
  const refresh = () => setRecords(loadPeriodRecords());
  const syncPref = () => setPreferences(loadPreferences());
  window.addEventListener('period-records-updated', refresh);
  window.addEventListener('cycle-predictions-updated', syncPref);
  return () => {
   window.removeEventListener('period-records-updated', refresh);
   window.removeEventListener('cycle-predictions-updated', syncPref);
  };
 }, []);
 const [countdownEditor,setCountdownEditor]=useState<CountdownEvent|null|undefined>(undefined);const [lifeTab,setLifeTab]=useState(params.get('view')==='anniversary'?'anniversary':params.get('view')==='life'?'objects':'period');
 const quests=useQuestStore(s=>s.quests);const countdownEvents=useCountdownStore(selectCountdownEvents);const legacyCountdowns=useAppStore(s=>s.countdowns);const anniversaries=useAppStore(s=>s.anniversaries);const profile=useAppStore(s=>s.profile);const partner=useAppStore(s=>s.partner);const localIdentity=useAppStore(s=>s.auth.localIdentity);
 const projections=useMemo(()=>selectAnniversaryProjection({asOfDate:localDateKey(now),countdownEvents,calendarEntries:events,legacyCountdownItems:legacyCountdowns,legacyAnniversaries:anniversaries,identityDirectory:[...(localIdentity?.profileId?[{role:'user' as const,identityId:localIdentity.profileId,status:'active' as const}]:[]),...(partner.id?[{role:'agent' as const,identityId:partner.id,status:'active' as const}]:[])]}),[events,countdownEvents,legacyCountdowns,anniversaries,localIdentity?.profileId,partner.id,now]);
 const identities=useMemo(()=>({user:{id:localIdentity?.profileId||'',name:profile.displayName||'使用者',initial:(profile.displayName||'我')[0],color:'user',avatar:profile.avatarImage},agent:{id:partner.id||'',name:partner.name||'Rune',initial:partner.avatarInitial||'R',color:partner.avatarColor||'char',avatar:partner.avatarImage}}),[localIdentity?.profileId,profile,partner]);
 const today = localDateKey(now);
 const cycle = useMemo(() => buildCycleStudio(records, today), [records, today]);
 const showCyclePredictions = preferences.cyclePredictions !== false;
 const dayQuests=useMemo(()=>quests.filter(q=>!['archived','abandoned'].includes(q.status)&&q.dueAt&&localDateKey(new Date(q.dueAt))===date),[quests,date]);
 const untimedQuests=dayQuests.filter(q=>q.dueAt&&new Date(q.dueAt).getHours()===23&&new Date(q.dueAt).getMinutes()===59);
 const timedQuests=dayQuests.filter(q=>!untimedQuests.includes(q));
 const solarTerms=useMemo(()=>{try{return SOLAR_TERM_NAMES.filter((_,i)=>localDateKey(solarTermInstant(Number(date.slice(0,4)),i))===date);}catch{return [];}},[date]);
 const openLife=(tab:string)=>{setLifeTab(tab);setPanel('life');};
 const week=useMemo(()=>weekDates(date,weekStart),[date,weekStart]);
 const history=useCalendarHistory(!draft&&!panel&&!dateMenu&&periodEditor===undefined&&countdownEditor===undefined);
 const [month,setMonth]=useState(date.slice(0,7));useEffect(()=>setMonth(date.slice(0,7)),[date]);
 const monthCells=useMemo(()=>{const first=dayStart(`${month}-01`);const start=dayStart(weekDates(localDateKey(first),weekStart)[0]);return Array.from({length:42},(_,i)=>localDateKey(addDays(start,i)));},[month,weekStart]);
 const cycleMarks = useMemo(() => new Map([...new Set([date, ...week, ...monthCells])].map(day => [day, cycle.marks(day, showCyclePredictions)])), [cycle, date, monthCells, showCyclePredictions, week]);
 const selectedCycleMarks = cycleMarks.get(date) ?? [];
 const timelineDates=range==='week'?week:[date];
 const from=range==='month'?monthCells[0]:timelineDates[0],to=range==='month'?localDateKey(addDays(dayStart(monthCells[41]),1)):localDateKey(addDays(dayStart(timelineDates[timelineDates.length-1]),1));
 const allItems=useMemo(()=>occurrences(events,+dayStart(from),+dayStart(to)),[events,from,to]);const items=useMemo(()=>allItems.filter(o=>!hidden.includes(o.event.calendarId)),[allItems,hidden]);
 const weekItems=useMemo(()=>occurrences(events,+dayStart(week[0]),+addDays(dayStart(week[6]),1)),[events,week]);
 const change=(next:string,nextRange:Range=range)=>{if(next!==date||nextRange!==range)calendarSelectionHaptic();const p=new URLSearchParams(location.search);p.set('date',next);p.set('view','schedule');p.set('range',nextRange);navigate({pathname:'/calendar',search:p.toString()});};
 const create=(start:number,end:number,allDay=false)=>setDraft({id:'',title:'',start,end,allDay,isAllDay:allDay,date:localDateKey(new Date(start)),type:'event',description:'',completed:false,calendarId:'default',reminders:[]});
 const flipWeek=(delta:number)=>{setDirection(delta);change(localDateKey(addDays(dayStart(date),delta*7)));};
 const monthShift=(delta:number)=>{calendarSelectionHaptic();setDirection(delta);const d=dayStart(`${month}-01`);d.setMonth(d.getMonth()+delta);setMonth(localDateKey(d).slice(0,7));};
 const selectedItems=useMemo(()=>occurrences(events,+dayStart(date),+addDays(dayStart(date),1)).filter(o=>!hidden.includes(o.event.calendarId)).sort((a,b)=>a.start-b.start),[events,date,hidden]);
 const endMonthGesture=(cancelled=false)=>{
  const gesture=monthGesture.current;monthGesture.current=null;if(!gesture)return;
  const grid=monthGrid.current;if(grid){grid.style.transform='';if(gesture.axis==='x'&&!reduce)grid.animate([{transform:`translateX(${gesture.dx}px)`},{transform:'translateX(0)'}],{duration:calendarMotionMs('release'),easing:getComputedStyle(grid).getPropertyValue('--lg-ease-spring').trim()});}
  if(!cancelled&&gesture.axis==='x'&&Math.abs(gesture.dx)>48)monthShift(gesture.dx<0?1:-1);
 };
 const monthSwipe={
  onPointerDownCapture:(e:React.PointerEvent<HTMLDivElement>)=>{if(!e.isPrimary||e.button!==0)return;monthDragged.current=false;monthGesture.current={x:e.clientX,y:e.clientY,id:e.pointerId,dx:0};},
  onPointerMoveCapture:(e:React.PointerEvent<HTMLDivElement>)=>{const g=monthGesture.current;if(!g||e.pointerId!==g.id)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(!g.axis&&Math.max(Math.abs(dx),Math.abs(dy))>10)g.axis=Math.abs(dx)>Math.abs(dy)*1.4?'x':'y';if(g.axis){monthDragged.current=true;clearTimeout(hold.current?.timer);hold.current=null;}if(g.axis==='x'){if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId);g.dx=Math.max(-180,Math.min(180,dx));if(monthGrid.current&&!reduce){monthGrid.current.getAnimations().forEach(a=>a.cancel());monthGrid.current.style.transform=`translateX(${g.dx}px)`;}}},
  onPointerUpCapture:(e:React.PointerEvent<HTMLDivElement>)=>{if(monthGesture.current?.id===e.pointerId)endMonthGesture();},
  onPointerCancel:()=>endMonthGesture(true),
  onLostPointerCapture:()=>{if(monthGesture.current)endMonthGesture(true);},
  onClickCapture:(e:React.MouseEvent<HTMLDivElement>)=>{if(monthDragged.current){e.preventDefault();e.stopPropagation();monthDragged.current=false;}},
 };
 const selected=dayStart(date);const important=projections.flatMap(p=>monthCells.filter(d=>d.slice(0,7)===month&&anniversaryOccursOnDate(p,d)).map(d=>({key:`${p.projectionId}:${d}`,start:+dayStart(d),end:+addDays(dayStart(d),1),event:{title:p.title,id:p.eventId,allDay:true,location:''}})));
 useEffect(()=>()=>{clearTimeout(hold.current?.timer);},[]);
 const openDateMenu = (date: string, button: HTMLButtonElement, point?: { x: number; y: number }) => {
  clearTimeout(hold.current?.timer);
  const rect = button.getBoundingClientRect();
  button.focus({ preventScroll: true });
  calendarSelectionHaptic();
  setDateMenu({ date, button, x: point?.x ?? rect.left + rect.width / 2, y: point?.y ?? rect.top + rect.height / 2 });
 };
 const datePress=(d:string)=>({
  'aria-label':d,'aria-haspopup':'menu' as const,'aria-description':[...(cycleMarks.get(d) ?? []).map(mark => mark.label), t('calendar.dateActionsHint')].join('，'),'data-date-hint':getLanguage()==='en'?'Right-click for date actions':'右鍵開啟日期操作',
  onContextMenu:(e:React.MouseEvent<HTMLButtonElement>)=>{e.preventDefault();openDateMenu(d,e.currentTarget,{x:e.clientX,y:e.clientY});},
  onKeyDown:(e:React.KeyboardEvent<HTMLButtonElement>)=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();openDateMenu(d,e.currentTarget);}},
  onPointerDown:(e:React.PointerEvent<HTMLButtonElement>)=>{clearTimeout(hold.current?.timer);hold.current=null;if(e.pointerType==='mouse')return;const node=e.currentTarget;const state={x:e.clientX,y:e.clientY,fired:false,timer:undefined as ReturnType<typeof setTimeout>|undefined};hold.current=state;state.timer=setTimeout(()=>{state.fired=true;openDateMenu(d,node,state);},500);},
  onPointerMove:(e:React.PointerEvent<HTMLButtonElement>)=>{const h=hold.current;if(h&&Math.hypot(e.clientX-h.x,e.clientY-h.y)>8){clearTimeout(h.timer);hold.current=null;}},
  onPointerUp:()=>clearTimeout(hold.current?.timer),
  onPointerCancel:()=>{clearTimeout(hold.current?.timer);hold.current=null;},
  onClickCapture:(e:React.MouseEvent<HTMLButtonElement>)=>{if(hold.current?.fired){e.preventDefault();e.stopPropagation();hold.current=null;}},
 });
 const openLifeEntry = (entry: 'period' | 'anniversary' | 'objects', target: string) => {
  if (target !== date) change(target);
  if (entry === 'period') {
   setPeriodEditor({ date: target, record: records.find(record => periodCoversDate(record, target, today)) ?? null });
  } else {
   openLife(entry);
  }
 };
 const dateAction = (action: CalendarDateAction) => {
  if (!dateMenu) return;
  const target = dateMenu.date;
  setDateMenu(null);
  if (action === 'day') {
   change(target, 'day');
  } else if (action === 'event' || action === 'allDay') {
   if (target !== date) change(target);
   if (action === 'allDay') create(+dayStart(target), +addDays(dayStart(target), 1), true);
   else create(atMinute(target, 540), atMinute(target, 600));
  } else {
   openLifeEntry(action, target);
  }
 };
 const dateLabel = (day: string, separator = ' · ') => {
  const value = dayStart(day);
  return [
   value.toLocaleDateString(getLanguage(), { month: 'long', day: 'numeric' }),
   value.toLocaleDateString(getLanguage(), { weekday: 'short' }),
   lunar(day),
  ].filter(Boolean).join(separator);
 };
 const searchItems = useMemo(() => {
  if (panel !== 'search') return [];
  const active = events.filter(event => !event.deletedAt).map(normalizeTimelineEvent);
  const term = query.trim().toLocaleLowerCase();
  if (term) return active.filter(event => (event.title + ' ' + (event.location ?? '')).toLocaleLowerCase().includes(term))
   .map(event => ({ event, start: event.start, key: event.id })).sort((a, b) => a.start - b.start);
  const upcoming = active.filter(event => !hidden.includes(event.calendarId));
  const recurring = upcoming.filter(event => event.repeat && event.repeat !== 'none');
  const firstByEvent = new Map<string, ReturnType<typeof occurrences>[number]>();
  for (const occurrence of occurrences(recurring, +now, +addDays(now, 366)).sort((a, b) => a.start - b.start)) {
   if (!firstByEvent.has(occurrence.event.id)) firstByEvent.set(occurrence.event.id, occurrence);
  }
  return [...firstByEvent.values(), ...upcoming.filter(event => (!event.repeat || event.repeat === 'none') && event.end > +now)
   .map(event => ({ event, start: event.start, key: event.id }))].sort((a, b) => a.start - b.start);
 }, [events, hidden, now, panel, query]);
 const panelTitle = panel === 'important' ? t('calendar.mobile.18')
  : panel === 'search' ? t('calendar.mobile.7')
  : panel === 'life' ? t('calendar.mobile.4') : '日曆設定';
 return <LayoutGroup id="calendar"><section id="calendar-view" className="calendar-timeline-page" data-range={range} aria-label={t('calendar.mobile.3')}>
 <header className="ct-toolbar"><div className="ct-month-group"><button className="ct-capsule ct-month-entry" aria-label={t('calendar.mobile.16')} onClick={()=>change(date,'month')}><AppIcon name="calendar" size={20}/></button>{!isToday(date,now)&&<button className="ct-today" onClick={()=>change(localDateKey(now),'day')}>{t('calendar.mobile.5')}</button>}</div>
 <div className="ct-range-group">{wide&&<div className="ct-nav"><button aria-label={t('calendar.mobile.14')} onClick={()=>flipWeek(-1)}>‹</button><button aria-label={t('calendar.mobile.15')} onClick={()=>flipWeek(1)}>›</button></div>}<div className="ct-segment-shell lg-seg" style={{'--i':['day','week','month'].indexOf(range)} as CSSProperties}><span className="lg-seg__thumb" aria-hidden="true"/><RuneSegmentedControl label={t('calendar.mobile.17')} value={range} onChange={v=>change(date,v as Range)} items={[{value:'day',label:t('calendar.mobile.0')},{value:'week',label:t('calendar.mobile.1')},{value:'month',label:t('calendar.mobile.2')}]}/></div></div>
 <div className="ct-top-actions">
 <button type="button" aria-label="日曆設定" onClick={event => {
  event.currentTarget.focus({ preventScroll: true });
  setPanel('categories');
 }}><AppIcon name="settings" size={19}/></button>
 <button aria-label={t('calendar.mobile.7')} onClick={event => {
  event.currentTarget.focus({ preventScroll: true });
  setPanel('search');
 }}><AppIcon name="search" size={20}/></button></div></header>
 <div className="cycle-toolbar">
  <button ref={cycleTrigger} type="button" className="cycle-entry" onClick={event => openCycle(event.currentTarget)}>
   <AppIcon name="calendarHeart" size={18} />Selene
  </button>
 </div>
 {range==='month'?<div className="ct-month-overview">
 <div ref={monthCard} className="ct-month lg-surface"><header><button aria-label="上個月" onClick={()=>monthShift(-1)}>‹</button><h1>{month.replace('-',t('calendar.mobile.42'))}月</h1>{important.length>0&&<button className="ct-important" onClick={()=>setPanel('important')}>重要日期 {important.length}</button>}<button aria-label="下個月" onClick={()=>monthShift(1)}>›</button></header>
 <div className="ct-month-swipe" {...monthSwipe}><div key={month} ref={monthGrid} className="ct-month-grid" style={{'--month-direction':direction} as CSSProperties}>{week.map(d=><span key={d}>{dayStart(d).toLocaleDateString(getLanguage(),{weekday:'narrow'})}</span>)}{monthCells.map((d,index)=><motion.button tabIndex={0} layoutId={reduce?undefined:`calendar-surface-${d}`} transition={{duration:calendarMotionMs(reduce?'fade':'release')/1000,ease:reduce?'linear':[.34,1.56,.64,1]}} style={{'--cell-index':index} as CSSProperties} key={d} {...datePress(d)} aria-pressed={d===date} data-date={d} className={`${d.slice(0,7)!==month?'is-outside':''} ${isToday(d,now)?'is-today':''} ${d===date?'is-selected':''}`} onClick={()=>change(d,'day')}><span className="ct-touch-highlight" aria-hidden="true"/><motion.span layoutId={reduce?undefined:`calendar-date-${d}`} className="ct-date-number" transition={{duration:calendarMotionMs(reduce?'fade':'release')/1000,ease:reduce?'linear':[.34,1.56,.64,1]}}>{dayStart(d).getDate()}</motion.span><small>{preferences.secondary==='none'?'':preferences.secondary==='ganzhi'?`${dayGanzhi(d)} ${fiveElementOf(dayStem(d))}`:lunar(d)}</small><CycleDayMarks marks={cycleMarks.get(d) ?? []}/><span className="ct-event-dots">{items.filter(o=>o.start<+addDays(dayStart(d),1)&&o.end>+dayStart(d)).slice(0,3).map(o=><i key={o.key}/>)}</span></motion.button>)}</div></div></div>
 <CalendarHoverHint key={month} month={month} range={range}/>
 <section ref={animateCalendarAgenda} hidden={date.slice(0,7)!==month} className="ct-month-agenda lg-surface" aria-label="所選日期的日程"><header><h2>{dateLabel(date)}</h2><button onClick={()=>create(atMinute(date,540),atMinute(date,600))}>＋ 新增</button></header>
 {selectedItems.map(o => {
  const category = CALENDAR_CATEGORIES.find(item => item.id === o.event.calendarId) ?? CALENDAR_CATEGORIES[0];
  const time = o.event.allDay
   ? t('calendar.mobile.30')
   : new Date(o.start).toLocaleTimeString(getLanguage(), { hour: '2-digit', minute: '2-digit', hour12: false });
  return <button type="button" className="ct-month-agenda-event" key={o.key}
   style={{ '--agenda-category': `var(${category.colorToken})` } as CSSProperties}
   onClick={() => setDraft(o.event)}>
   <span className="ct-month-agenda-event-body">
    <strong>{o.event.title}</strong>
    <span className="ct-month-agenda-category">{category.name}</span>
    <time>{time}</time>
   </span>
  </button>;
 })}
 {!selectedItems.length&&<p>這一天沒有日程</p>}
 </section>
 </div>:<>
 <div className={`ct-week-navigation ${range==='week'?'is-week':''}`}><div className="ct-week-strip" style={{touchAction:'pan-y'}} onPointerDownCapture={e=>{swiped.current=false;swipe.current={x:e.clientX,y:e.clientY};}} onPointerMoveCapture={e=>{const s=swipe.current;if(!s)return;const x=Math.abs(e.clientX-s.x),y=Math.abs(e.clientY-s.y);if(!s.axis&&Math.max(x,y)>10)s.axis=x>y*1.4?'x':'y';if(s.axis==='x'&&e.currentTarget.hasPointerCapture(e.pointerId)===false)e.currentTarget.setPointerCapture(e.pointerId);}} onPointerUpCapture={e=>{const s=swipe.current;swipe.current=null;if(s&&s.axis==='x'&&Math.abs(e.clientX-s.x)>48){swiped.current=true;e.preventDefault();flipWeek(e.clientX<s.x?1:-1);}}} onPointerCancel={()=>{swipe.current=null;}} onClickCapture={e=>{if(swiped.current){e.preventDefault();e.stopPropagation();swiped.current=false;}}}>
 <AnimatePresence mode="wait" initial={false}><motion.div className="ct-week-days" key={week[0]} initial={{opacity:0,x:reduce?0:direction*18}} animate={{opacity:1,x:0}} exit={{opacity:0,x:reduce?0:-direction*18}} transition={reduce?{duration:.15}:{type:'spring',stiffness:400,damping:35}} drag={reduce?false:'x'} dragDirectionLock dragConstraints={{left:0,right:0}} dragElastic={.18}>{week.map(d=><button tabIndex={0} key={d} {...datePress(d)} aria-pressed={d===date} className={`${isToday(d,now)?'is-today':''} ${d===date?'is-selected':''}`} onClick={()=>change(d,range==='week'?'day':range)}><span className="ct-weekday">{dayStart(d).toLocaleDateString(getLanguage(),{weekday:'narrow'})}</span><motion.span layoutId={reduce?undefined:`calendar-date-${d}`} className="ct-date-number" transition={{duration:calendarMotionMs(reduce?'fade':'release')/1000,ease:reduce?'linear':[.34,1.56,.64,1]}}>{dayStart(d).getDate()}</motion.span><small>{lunar(d)}</small><CycleDayMarks marks={cycleMarks.get(d) ?? []}/><span className="ct-event-dots">{weekItems.some(o=>o.start<+addDays(dayStart(d),1)&&o.end>+dayStart(d))&&<i/>}</span></button>)}</motion.div></AnimatePresence></div></div>
 <div className="ct-day-heading"><span>第 {weekNumber(date)} 週</span><div><h1>{selected.toLocaleDateString(getLanguage(),{year:'numeric',month:'long',day:'numeric',weekday:'long'})}</h1><small>{lunar(date,true)}{preferences.ganzhi?` · ${dayGanzhi(date)}`:''}</small></div></div>
 <CalendarAllDay>
 <div className="ct-all-day-chips">{items.filter(o=>o.event.allDay&&!['anniversary','birthday'].includes(o.event.category||'')).map(o=><button tabIndex={0} key={o.key} onClick={()=>setDraft(o.event)}>{o.event.title}</button>)}
 {projections.filter(p=>p.calculability!=='invalid'&&p.nextOccurrenceDate===date).map(p=><button tabIndex={0} key={p.projectionId} onClick={()=>openLife('anniversary')}>{p.title} · {p.daysUntilNext===0?'就是今天':`${p.daysUntilNext} 天後`}</button>)}
 {selectedCycleMarks.map(mark => <button type="button" className="ct-period-chip" key={mark.label}
  data-cycle-source={mark.actual ? 'actual' : 'estimate'} onClick={event => openCycle(event.currentTarget)}>
  <CycleDayMarks marks={[mark]} />{mark.label}
 </button>)}
 {solarTerms.map(term=><span className="ct-solar-chip" key={term}>{term}</span>)}<HolidayDayIdentity dateKey={date}/>

 </div>{untimedQuests.length>0&&<CalendarTodoList quests={untimedQuests} heading={t('calendar.mobile.71')}/>}</CalendarAllDay>
 <motion.div layoutId={reduce?undefined:`calendar-surface-${date}`} className="ct-timeline-stage" key={timelineDates.join()} initial={{opacity:0}} animate={{opacity:1}} transition={{duration:calendarMotionMs(reduce?'fade':'release')/1000,ease:reduce?'linear':[.34,1.56,.64,1]}}><CalendarTimeline dates={timelineDates} selectedDate={date} items={items} quests={range==='week'?quests.filter(q=>q.dueAt&&!['archived','abandoned'].includes(q.status)&&!(new Date(q.dueAt).getHours()===23&&new Date(q.dueAt).getMinutes()===59)):timedQuests} onEdit={setDraft} onChange={history.save} onDelete={history.remove} ghost={draft} onCreate={create}/></motion.div></>}

 {dateMenu && <CalendarDateMenu anchor={dateMenu} title={dateLabel(dateMenu.date)}
  onClose={() => setDateMenu(null)} onAction={dateAction} />}
 {panel && panel !== 'cycle' && <CalendarPanel title={panelTitle} onClose={() => setPanel(null)}
  kind={panel === 'categories' ? 'settings' : panel === 'search' ? 'search' : undefined}>
  <div className="ct-panel-content">
   {panel === 'categories' && <CalendarDisplaySettings hidden={hidden} weekStart={weekStart}
    secondary={preferences.secondary || 'lunar'} ganzhi={!!preferences.ganzhi} onChange={savePreference} />}
   {panel === 'life' && <CalendarLifeHub key={lifeTab} initial={lifeTab} date={date} records={records}
    projections={projections} identities={identities} onPeriod={r => { setPanel(null); setPeriodEditor({ date, record: r || null }); }}
    onCountdown={e => { setPanel(null); setCountdownEditor(e); }} />}
   {panel === 'search' && (
    <>
     <input type="search" aria-label={t('calendar.mobile.29')} value={query} onChange={e => setQuery(e.target.value)} placeholder={t('calendar.mobile.29')} />
     <h3 className="lg-section-title">{query.trim() ? '搜尋結果' : '即將到來的日程'}</h3>
    </>
   )}
   {(panel === 'important' || panel === 'search') && <div className="ct-agenda">
    {(panel === 'important' ? important : searchItems).map(item => (
     <button type="button" key={item.key} onClick={() => {
      change(localDateKey(new Date(item.start)), 'day');
      if (panel === 'important') openLife('anniversary');
      else { setPanel(null); setDraft(item.event as CalendarEvent); }
     }}>
      <time>{new Date(item.start).toLocaleDateString(getLanguage())} · {item.event.allDay ? t('calendar.mobile.30')
       : new Date(item.start).toLocaleTimeString(getLanguage(), { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
      <strong>{item.event.title}</strong>
     </button>
    ))}
    {panel === 'search' && !searchItems.length && <p>{query.trim() ? '找不到符合的日程' : '暫無即將到來的日程'}</p>}
   </div>}
  </div>
 </CalendarPanel>}
 {history.notice && !draft && !panel && !dateMenu && periodEditor === undefined && countdownEditor === undefined && createPortal(
  <div className="ct-history-toast lg-surface">
   <span role="status">{history.notice.verb}「{history.notice.title}」</span>
   <button type="button" onClick={history[history.notice.action]}>{history.notice.action === 'undo' ? '復原' : '重做'}</button>
  </div>, document.body)}
 {periodEditor&&<PeriodRecordSheet open date={periodEditor.date} record={periodEditor.record} onClose={()=>setPeriodEditor(undefined)} onChanged={setRecords}/>}
 {countdownEditor!==undefined&&<CountdownEditorSheet event={countdownEditor} defaultDate={date} onClose={()=>setCountdownEditor(undefined)}/>}
 {draft&&<CalendarEventEditor event={draft} onDelete={history.remove} onClose={()=>setDraft(null)} onSave={(value,kind)=>{const e=compatibleEvent(value);if(kind==='task')useQuestStore.getState().createQuest({title:e.title,dueAt:new Date(e.allDay?atMinute(e.date,1439):e.start).toISOString(),note:e.notes,reminderAt:e.reminders.length?new Date((e.allDay?atMinute(e.date,1439):e.start)-e.reminders[0]*60000).toISOString():undefined,recurrence:e.repeat==='daily'||e.repeat==='weekly'||e.repeat==='monthly'?{frequency:e.repeat,interval:1}:undefined,source:'manual'});else history.save(e);setDraft(null);}}/>}
 {range!=='month'&&<CalendarHoverHint key={range} month={month} range={range}/>}
 </section></LayoutGroup>;
}
