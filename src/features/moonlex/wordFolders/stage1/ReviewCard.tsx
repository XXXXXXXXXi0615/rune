import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import type {Word,JudgeResult,FinishSummary,StudyCallbacks} from '../types';
import {MotionScope} from '../core/motion';
import {isEditable} from '../core/flow';
import {useMotion} from '../hooks/useMotion';
import {useLatest} from '../hooks/useLatest';
import {useEventHandler} from '../hooks/useEventHandler';
import {createReviewQueue,judgeQueue,undoQueue,skipQueue,queueSummary} from './queue';
import {reviewSwipe,type Rect} from './flow';
import {loadPreferences,savePreferences} from './preferences';
import {speakWord} from './speech';
import type {WordDetails} from './details';
import type {ReviewLayout} from './layout';
export interface ReviewCardProps extends StudyCallbacks {layout:ReviewLayout;folderLabel:string;words:readonly Word[];active:boolean;readOnly:boolean;undoable:boolean;onExit:()=>void;onFinish:(s:FinishSummary)=>void;details:Readonly<Record<string,WordDetails>>;onNotes:(id:string,notes:string)=>boolean;onDelete:(id:string)=>boolean;tray:Rect;onRemaining:(count:number)=>void}
interface Drag {id:number;x:number;y:number;lastX:number;lastT:number;dx:number;velocity:number;axis:'x'|'y'|null;distance:number}
export function ReviewCard(props:ReviewCardProps){
 const [queue,setQueue]=useState(()=>createReviewQueue(props.words)), [back,setBack]=useState(false), [phase,setPhase]=useState<'ready'|'flipping'|'flying'>('ready');
 const [stars,setStars]=useState<Record<string,boolean>>(()=>Object.fromEntries(props.words.map(w=>[w.id,w.starred])));
 const [preferences,setPreferences]=useState(loadPreferences),[hint,setHint]=useState(()=>!loadPreferences().hintSeen),[menu,setMenu]=useState(false),[message,setMessage]=useState(''),[editing,setEditing]=useState(false),[showAll,setShowAll]=useState(false),[inspectedId,setInspectedId]=useState<string|null>(null);
 const [noteDrafts,setNoteDrafts]=useState<Record<string,string>>({});
 const latest=useLatest(props), current=useLatest({queue,back,phase,stars,preferences});
 const content=useRef<HTMLDivElement>(null),menuRoot=useRef<HTMLDivElement>(null);
 const settling=useRef<MotionScope|null>(null);
 const card=useRef<HTMLDivElement>(null),face=useRef<HTMLDivElement>(null),note=useRef<HTMLTextAreaElement>(null),menuButton=useRef<HTMLButtonElement>(null);
 const known=useRef<HTMLDivElement>(null),unknown=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null),skipClick=useRef(0),pending=useRef<JudgeResult|null>(null),animation=useRef<MotionScope|null>(null),finishAt=useRef(-1);
 const {reduce,slow}=useMotion(),word=queue.queue[0],wordId=word?.id;
 const notes=noteDrafts[wordId??'']??props.details[wordId??'']?.notes??'';
 const frames=useEventHandler(async(scope:MotionScope,el:HTMLElement|null,keyframes:Keyframe[],ms:number)=>{await Promise.all([scope.animate(el,keyframes,ms),scope.wait(ms)]);});
 const resetHints=useEventHandler((dx:number)=>{if(known.current)known.current.style.opacity=String(dx>0?Math.min(1,dx/100):0);if(unknown.current)unknown.current.style.opacity=String(dx<0?Math.min(1,-dx/100):0);});
 const judge=useEventHandler((result:JudgeResult)=>{
  const s=current.current;if(!latest.current.active||latest.current.readOnly||!s.queue.queue[0])return;
  if(s.phase!=='ready'){pending.current??=result;return;}
  const judgedWord=s.queue.queue[0];
  // Hand the decision to the canonical pending buffer before presentation
  // motion starts. Closing the review during the flight can then flush the
  // decision instead of silently losing it when the animation is disposed.
  if(latest.current.onJudge(judgedWord.id,result)===false){setMessage('儲存未完成，詞卡已保留。');pending.current=null;resetHints(0);setPhase('ready');return;}
  setPhase('flying');const scope=new MotionScope(false,reduce?1:slow);animation.current?.dispose(true);animation.current=scope;const el=card.current;const first=el?getComputedStyle(el).transform:'none';const a=el?.getBoundingClientRect();const tray=latest.current.tray;const x=a?tray.left+tray.width/2-a.left-a.width/2:0,y=a?tray.top-a.top:200;
  const target=result==='known'?`translate3d(${x}px,${y}px,0) rotate(8deg) scale(.2)`:`translate3d(${-Math.max(window.innerWidth,400)}px,20px,0) rotate(-8deg)`;
  resetHints(result==='known'?100:-100);
  void frames(scope,el,reduce?[{opacity:1},{opacity:0}]:[{transform:first,opacity:1},{transform:result==='known'?`translate3d(${x+40}px,${y*.2}px,0) rotate(8deg) scale(.8)`:`translate3d(-80px,0,0) rotate(-8deg)`,opacity:1,offset:.45},{transform:target,opacity:0}],reduce?150:220).then(()=>{
   if(!scope.active)return;
   try{navigator.vibrate?.(8);}catch{/* Vibration is optional. */}
   setQueue(s=>judgeQueue(s,result));setBack(false);setPhase('ready');setEditing(false);resetHints(0);if(el){el.style.transform='none';el.style.opacity='1';}
  });
 });
 const flip=useEventHandler(()=>{
  if(!latest.current.active||current.current.phase!=='ready'||!current.current.queue.queue[0])return;
  setPhase('flipping');const scope=new MotionScope(false,reduce?1:slow);animation.current?.dispose(true);animation.current=scope;
  void(async()=>{await frames(scope,face.current,reduce?[{opacity:1},{opacity:0}]:[{transform:'scaleX(1)'},{transform:'scaleX(.02)'}],reduce?75:190);if(!scope.active)return;setBack(v=>!v);await frames(scope,face.current,reduce?[{opacity:0},{opacity:1}]:[{transform:'scaleX(.02)'},{transform:'scaleX(1.025)',offset:.8},{transform:'scaleX(1)'}],reduce?75:190);if(scope.active)setPhase('ready');})();
 });
 const undo=useEventHandler(()=>{
  const s=current.current;if(!latest.current.active||latest.current.readOnly)return;
  if(s.phase!=='ready'){
   const activeWord=s.queue.queue[0];
   if(s.phase==='flying'&&activeWord&&latest.current.onUndo?.(activeWord.id,activeWord.status)===false)return;
   animation.current?.dispose();pending.current=null;setPhase('ready');if(card.current){card.current.style.transform='none';card.current.style.opacity='1';}resetHints(0);return;
  }
  const receipt=s.queue.receipts.at(-1);if(!receipt||!latest.current.undoable||latest.current.onUndo?.(receipt.word.id,receipt.word.status)===false)return;
  setQueue(q=>undoQueue(q));setBack(false);setMessage('已撤回上一張。');
 });
 useEffect(()=>()=>{animation.current?.dispose();try{speechSynthesis.cancel();}catch{/* API absent. */}},[]);
 useEffect(()=>{latest.current.onRemaining(queue.queue.length);if(queue.words.length&&!queue.queue.length&&finishAt.current!==queue.revision){finishAt.current=queue.revision;latest.current.onFinish(queueSummary(queue));}},[queue,latest]);
 useEffect(()=>{if(!props.active)return;card.current?.focus({preventScroll:true});const value=loadPreferences();if(!value.hintSeen){savePreferences({...value,hintSeen:true});}},[props.active]);

 useEffect(()=>{if(props.active&&word&&preferences.autoSpeak)speakWord(word);},[props.active,word,queue.revision,preferences.autoSpeak]);
 useEffect(()=>{if(phase==='ready'&&pending.current){const result=pending.current;pending.current=null;judge(result);}},[phase,queue.revision,judge]);
 useLayoutEffect(()=>{if(card.current){card.current.inert=!props.active;if(phase==='ready'){card.current.style.transform='none';card.current.style.opacity='1';}}if(face.current&&phase==='ready'){face.current.style.transform='none';face.current.style.opacity='1';}},[props.active,phase]);
 useLayoutEffect(()=>{if(!props.active||phase!=='ready')return;const scope=new MotionScope(false,reduce?1:slow);settling.current=scope;void scope.animate(card.current,reduce?[{opacity:.2},{opacity:1}]:[{transform:'scale(.94)',opacity:.5},{transform:'scale(1)',opacity:1}],reduce?150:260);return()=>scope.dispose();},[queue.revision,props.active,phase,reduce,slow]);
 useEffect(()=>{if(!menu)return;menuRoot.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();const outside=(e:Event)=>{if(e.target instanceof Element&&!e.target.closest('.s1-menu,[aria-controls="moonlex-review-menu"]'))setMenu(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[menu]);
 useEffect(()=>{if(editing&&back&&phase==='ready')note.current?.focus({preventScroll:true});},[editing,back,phase]);
 useEffect(()=>{if(!props.active)return;const key=(e:KeyboardEvent)=>{if(e.defaultPrevented||isEditable(e.target)||e.repeat||e.metaKey||e.ctrlKey||e.altKey)return;if(!content.current?.contains(document.activeElement))return;if(menu){if(e.key==='Escape'){e.preventDefault();setMenu(false);menuButton.current?.focus();}return;}if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();judge(e.key==='ArrowRight'?'known':'unknown');}else if((e.key===' '||e.key==='Enter')&&e.target===card.current){e.preventDefault();flip();}};document.addEventListener('keydown',key,true);return()=>document.removeEventListener('keydown',key,true);},[props.active,menu,judge,flip]);
 const down=(e:PointerEvent<HTMLDivElement>)=>{if(!props.active||props.readOnly||phase!=='ready'||e.button!==0||(e.target instanceof Element&&e.target.closest('button,input,textarea,label,a')))return;if(drag.current)return;settling.current?.dispose(true);animation.current?.dispose(true);e.currentTarget.setPointerCapture?.(e.pointerId);drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastT:e.timeStamp,dx:0,velocity:0,axis:null,distance:0};};
 const move=(e:PointerEvent<HTMLDivElement>)=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;d.distance=Math.max(d.distance,Math.hypot(dx,dy));if(!d.axis&&Math.max(Math.abs(dx),Math.abs(dy))>7)d.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';if(d.axis!=='x')return;e.preventDefault();if(!e.currentTarget.hasPointerCapture?.(d.id))e.currentTarget.setPointerCapture?.(d.id);const dt=e.timeStamp-d.lastT;if(dt>0)d.velocity=(e.clientX-d.lastX)/dt*1000;d.lastX=e.clientX;d.lastT=e.timeStamp;d.dx=dx;e.currentTarget.style.transform=`translateX(${reduce?dx*.1:dx}px) rotate(${reduce?0:Math.max(-8,Math.min(8,dx*.05))}deg)`;resetHints(dx);};
 const release=useEventHandler((e:PointerEvent<HTMLDivElement>,cancel=false)=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;drag.current=null;if(e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);if(d.distance>3||cancel)skipClick.current=performance.now()+400;if(d.axis!=='x')return;const result=cancel?null:reviewSwipe(d.dx,e.timeStamp-d.lastT<100?d.velocity:0);if(result){judge(result);return;}const scope=new MotionScope(false,reduce?1:slow);animation.current?.dispose(true);animation.current=scope;resetHints(0);const el=card.current,first=el?getComputedStyle(el).transform:'none';if(el)el.style.transform='none';void scope.animate(el,reduce?[{opacity:.6},{opacity:1}]:[{transform:first},{transform:'none'}],reduce?150:320);});
 const saveNotes=()=>{if(word&&!props.readOnly)setMessage(props.onNotes(word.id,notes)?'筆記已儲存。':'筆記未儲存，請確認儲存狀態。');};
 const toggleAuto=()=>{const next={...preferences,hintSeen:true,autoSpeak:!preferences.autoSpeak};setPreferences(next);if(!savePreferences(next))setMessage('設定僅在本次有效。');};
 const edit=()=>{setMenu(false);setEditing(true);if(!back)flip();else note.current?.focus();};
 const remove=()=>{setMenu(false);card.current?.focus();if(!word||props.readOnly)return;if(window.confirm(`確定刪除「${word.word}」？`)){if(props.onDelete(word.id))setQueue(skipQueue);else setMessage('目前詞庫未開放刪除，資料未變更。');}};
 const skip=()=>{if(phase!=='ready')return;setMenu(false);card.current?.focus();setQueue(skipQueue);setBack(false);};
 const details=word?props.details[word.id]:undefined,position=queue.words.length?Math.min(queue.words.length,queue.words.length-queue.queue.length+1):0,ratio=queue.words.length?(queue.words.length-queue.queue.length)/queue.words.length:0;
 const inspected=props.words.find(item=>item.id===inspectedId)??null,inspectedDetails=inspected?props.details[inspected.id]:undefined;
 return <div ref={content} className="s1-review-content" data-review-state={phase}>
  <header className="s1-review-bar"><button type="button" className="lg-btn s1-icon mlx-back" aria-label="收回文件夾" onClick={props.onExit}>✕</button><div className="s1-review-summary"><strong>{props.folderLabel}</strong><div className="s1-review-progress" role="progressbar" aria-label={`${props.folderLabel} 本輪進度`} aria-valuemin={0} aria-valuemax={queue.words.length} aria-valuenow={queue.words.length-queue.queue.length}><span>{position} / {queue.words.length}</span><i><b style={{transform:`scaleX(${ratio})`}}/></i></div><button type="button" className="s1-view-all" onClick={()=>{setShowAll(true);setInspectedId(null);}}>查看全部</button></div><button type="button" ref={menuButton} className="lg-btn s1-icon" aria-label="更多練習操作" aria-expanded={menu} aria-controls="moonlex-review-menu" disabled={!props.active||!word} onClick={()=>setMenu(v=>!v)}>⋯</button></header>
  {menu&&<div id="moonlex-review-menu" className="s1-menu lg-surface" ref={menuRoot} role="menu" aria-label="練習選單" onKeyDown={e=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));const index=items.findIndex(item=>item===document.activeElement);const next=e.key==='Home'?0:e.key==='End'?items.length-1:(index+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus();}}><button type="button" role="menuitem" disabled={props.readOnly||phase!=='ready'} onClick={edit}>編輯筆記</button><button type="button" role="menuitem" disabled={props.readOnly||phase!=='ready'} data-destructive onClick={remove}>刪除</button><button type="button" role="menuitem" disabled={phase!=='ready'} onClick={skip}>跳過本張</button><button type="button" role="menuitemcheckbox" aria-checked={preferences.autoSpeak} onClick={toggleAuto}>自動朗讀 · {preferences.autoSpeak?'開':'關'}</button><button type="button" role="menuitem" onClick={()=>{card.current?.focus();setHint(true);const next={...preferences,hintSeen:true};setPreferences(next);savePreferences(next);setMenu(false);}}>重新顯示手勢提示</button></div>}
  {showAll&&<section className="s1-all-words lg-surface" aria-label={`${props.folderLabel}全部單詞`}><header><button type="button" className="s1-icon" aria-label="返回單詞卡" onClick={()=>{setShowAll(false);setInspectedId(null);}}>‹</button><strong>{inspected?'單詞詳情':`${props.folderLabel} · ${props.words.length}`}</strong></header>{inspected?<article><h2>{inspected.word}</h2>{(inspected.reading||inspected.phonetic)&&<p>{inspected.reading||inspected.phonetic}</p>}<h3>{inspected.meaning}</h3>{inspected.example&&<blockquote>{inspected.example}<p>{inspected.exampleZh}</p></blockquote>}{inspectedDetails?.notes&&<p>{inspectedDetails.notes}</p>}<button type="button" className="lg-btn" onClick={()=>setInspectedId(null)}>返回列表</button></article>:props.words.length?<ul>{props.words.map(item=><li key={item.id}><button type="button" onClick={()=>setInspectedId(item.id)}><span><strong>{item.word}</strong>{(item.reading||item.phonetic)&&<small>{item.reading||item.phonetic}</small>}</span><span>{item.meaning}</span></button></li>)}</ul>:<p className="s1-empty-list">這個文件夾還沒有單詞。</p>}</section>}
  {!showAll&&word&&<div className="s1-card-area" style={{left:props.layout.card.left-props.layout.frame.left,top:props.layout.card.top-props.layout.frame.top,width:props.layout.card.width,height:props.layout.card.height,right:'auto',bottom:'auto'}}><div className="s1-ghost s1-ghost-two" aria-hidden="true"/><div className="s1-ghost s1-ghost-one" aria-hidden="true"/><div ref={card} className="s1-card" data-draggable={props.active&&!props.readOnly&&phase==='ready'&&!editing} tabIndex={0} role="group" aria-roledescription="單詞卡" aria-label={`${word.word}，${back?'背面':'正面'}`} onDragStart={e=>e.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={e=>release(e)} onPointerCancel={e=>release(e,true)} onLostPointerCapture={e=>{if(drag.current)release(e,true);}} onClick={e=>{if(e.target instanceof Element&&e.target.closest('button,input,textarea,label,a'))return;if(performance.now()>skipClick.current)flip();}}>
   <div ref={face} className="s1-face lg-surface">
    {back?<div className="s1-back"><h2>{word.word}</h2><h3>{word.meaning}</h3>{details?.englishMeaning&&<p>{details.englishMeaning}</p>}{word.example&&<blockquote>{word.example}<p>{word.exampleZh}</p></blockquote>}<label htmlFor={`moonlex-notes-${word.id}`}>筆記</label><textarea ref={note} id={`moonlex-notes-${word.id}`} name="moonlex-notes" value={notes} disabled={props.readOnly} onChange={e=>setNoteDrafts(drafts=>({...drafts,[word.id]:e.target.value}))} placeholder="寫下你的聯想…"/><button type="button" className="lg-btn s1-save" disabled={props.readOnly} onClick={saveNotes}>儲存筆記</button>{details?.source&&<small>來源 · {details.source}</small>}</div>:<div className="s1-front"><span className="s1-part">{details?.partOfSpeech??(word.lang==='en'?'EN':'日本語')}</span><div className="s1-term"><h2>{word.lang==='ja'&&word.reading?<ruby>{word.word}<rt>{word.reading}</rt></ruby>:word.word}</h2>{(word.phonetic||word.lang==='en'&&word.reading)&&<p>{word.phonetic||word.reading}</p>}</div><p className="s1-flip-hint">點擊翻面</p></div>}
   </div>
   <div className="s1-card-tools"><button type="button" className="s1-icon mlx-star" disabled={props.readOnly||phase==='flying'} aria-label={stars[word.id]?'取消收藏':'收藏'} aria-pressed={!!stars[word.id]} onClick={()=>{const starred=!current.current.stars[word.id];if(props.onStar(word.id,starred)!==false)setStars(s=>({...s,[word.id]:starred}));}}>{stars[word.id]?'★':'☆'}</button><button type="button" className="s1-icon" aria-label={`朗讀 ${word.word}`} onClick={()=>{if(!speakWord(word))setMessage('此裝置暫不支援語音朗讀。');}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zm12-1c2 2 2 6 0 8m3-11c4 4 4 10 0 14"/></svg></button></div>
   <div className="s1-judgment s1-unknown" ref={unknown} aria-hidden="true">不認識</div><div className="s1-judgment s1-known" ref={known} aria-hidden="true">認識</div>
  </div></div>}
  {!showAll&&!word&&<div className="s1-empty-folder"><strong>{props.folderLabel}</strong><p>這個文件夾還沒有單詞。</p><button type="button" className="lg-btn" onClick={()=>setShowAll(true)}>查看全部</button></div>}
  {hint&&props.active&&<aside className="s1-gesture-hint" role="note"><span>左滑 不認識 · 右滑 認識 · 點擊翻面</span><button type="button" className="s1-icon" aria-label="關閉手勢提示" onClick={()=>setHint(false)}>✕</button></aside>}
  {!showAll&&<div className="s1-rating" style={{top:props.layout.rating.top-props.layout.frame.top,left:props.layout.rating.left-props.layout.frame.left,width:props.layout.rating.width,bottom:'auto',right:'auto'}}><button type="button" className="lg-btn mlx-action" disabled={!word||!props.active||props.readOnly||phase==='flying'} onClick={()=>judge('unknown')}>不認識</button><button type="button" className="lg-btn s1-icon mlx-undo" aria-label="撤回" disabled={!props.active||props.readOnly||(phase==='ready'&&(!props.undoable||!queue.receipts.length))} onClick={undo}>↶</button><button type="button" className="lg-btn mlx-positive" disabled={!word||!props.active||props.readOnly||phase==='flying'} onClick={()=>judge('known')}>認識</button></div>}
  <p className="s1-review-status" role="status">{props.readOnly?'目前為唯讀，學習寫入已暫停。':message}</p>
 </div>;
}
