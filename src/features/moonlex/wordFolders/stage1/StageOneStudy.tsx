import {useEffect,useLayoutEffect,useReducer,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import type {Folder,Word,FinishSummary,StudyCallbacks} from '../types';
import {WordFolders} from '../components/WordFolders/WordFolders';
import {MotionScope} from '../core/motion';
import {useMotion} from '../hooks/useMotion';
import {useLatest} from '../hooks/useLatest';
import {useEventHandler} from '../hooks/useEventHandler';
import {shelfReducer,pullProgress,shouldCompletePull,pullRect,flipTransform,portalFlight,type ShelfState,type ShelfAction,type StudyMode,type Rect} from './flow';
import type {WordDetails} from './details';
import {ReviewCard} from './ReviewCard';
import {reviewLayout,viewportFrame} from './layout';
import {browserStudyNavigation,type StudyNavigation} from './navigation';
export interface StageOneStudyProps extends StudyCallbacks {navigation?:StudyNavigation;folders:readonly Folder[];readOnly:boolean;undoable:boolean;details:Readonly<Record<string,WordDetails>>;onNotes:(id:string,notes:string)=>boolean;onDelete:(id:string)=>boolean;onBeforeClose:()=>void;onFinish:(summary:FinishSummary)=>void;scopeKey?:string;onModeChange?:(mode:StudyMode)=>void}
function initial(folders:readonly Folder[],navigation:StudyNavigation):ShelfState {const url=navigation.read(),id=url.searchParams.get('folder');return {mode:url.searchParams.get('mode')==='review'?'review':'shelf',folderId:folders.find(f=>f.id===id)?.id??folders.find(f=>f.words.length)?.id??folders[0]?.id??'today',epoch:0};}
const defaultRect:Rect={left:0,top:0,width:320,height:400};
export function StageOneStudy(props:StageOneStudyProps){
 const navigation=props.navigation??browserStudyNavigation;
 const [flow,dispatch]=useReducer(shelfReducer,props.folders,folders=>initial(folders,navigation)),[words,setWords]=useState<readonly Word[]>(()=>props.folders.find(f=>f.id===flow.folderId)?.words.map(w=>({...w}))??[]);
 const [geometry,setGeometry]=useState(()=>reviewLayout(defaultRect)),[remaining,setRemaining]=useState(words.length),[notice,setNotice]=useState('');
 const routePath=useRef(navigation.read().pathname);
 const [keyboard,setKeyboard]=useState(false);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(['Tab','Enter',' ','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))setKeyboard(true);},pointer=()=>setKeyboard(false);document.addEventListener('keydown',key,true);document.addEventListener('pointerdown',pointer,true);return()=>{document.removeEventListener('keydown',key,true);document.removeEventListener('pointerdown',pointer,true);};},[]);
 const root=useRef<HTMLDivElement>(null),book=useRef<HTMLDivElement>(null),portal=useRef<HTMLDivElement>(null),source=useRef<Rect>(defaultRect),trayMotion=useRef({transform:'none',opacity:0}),direct=useRef(flow.mode==='review'),initialLink=useRef(flow.mode==='review'),seededLink=useRef(false),pushed=useRef(false),closeLock=useRef(false),returnFocus=useRef(false);
 const latest=useLatest(props),currentRef=useLatest(flow),layout=useLatest(geometry),scope=useRef<MotionScope|null>(null),scopeKey=useRef(props.scopeKey);
 const send=useEventHandler((action:ShelfAction)=>{currentRef.current=shelfReducer(currentRef.current,action);dispatch(action);});
 const {reduce,slow}=useMotion();
 const selectedButton=useEventHandler((id?:string)=>id ? root.current?.querySelector<HTMLButtonElement>(`.mlx-folder[data-folder-id="${id}"]`)??root.current?.querySelector<HTMLButtonElement>('.mlx-folder[tabindex="0"]')??null : root.current?.querySelector<HTMLButtonElement>('.mlx-folder[tabindex="0"]')??root.current?.querySelector<HTMLButtonElement>('.mlx-folder:not([aria-hidden="true"])')??null);
 const measure=useEventHandler((id?:string)=>{
  const owner=root.current?.closest<HTMLElement>('.app-main')??root.current?.closest<HTMLElement>('.app-shell');const a=owner?.getBoundingClientRect();const vw=window.innerWidth||390,vh=window.visualViewport?.height||window.innerHeight||844;
  const left=a&&a.width>0?a.left:Math.max(0,(vw-430)/2),width=a&&a.width>0?a.width:Math.min(vw,430),top=a?Math.max(0,a.top):0;
  // The Dock host spans the frame. Measure the visible navigation or its collapsed button.
  const dock=document.querySelector('.mobile-dock-host :is(.mobile-tab-bar,.mobile-dock-reveal)');
  const dockRect=dock?.getBoundingClientRect();
  const reserve=Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-dock-height'))||88;
  const dockTop=dockRect && dockRect.height>0 && dockRect.top>top && dockRect.top<vh ? dockRect.top : vh-reserve;
  const next=reviewLayout(viewportFrame({left,width,top,viewportHeight:vh,dockTop}));setGeometry(next);
  const layer=book.current,previous=layer?.style.transform;if(layer)layer.style.transform='none';const layerRect=layer?.getBoundingClientRect();if(layer)layer.style.transform=previous??'';
  const selected=id ? latest.current.folders.find(folder=>folder.id===id) : undefined;
  const selectedElement=selected ? root.current?.querySelector<HTMLButtonElement>(`.mlx-folder[data-folder-id="${selected.id}"]`) : selectedButton();
  const selectedRect=selectedElement?.getBoundingClientRect();
  const scale=selectedRect&&selectedRect.width>0?next.tray.width/selectedRect.width:.25;
  const x=next.tray.left-(layerRect?.left??0)-scale*((selectedRect?.left??0)-(layerRect?.left??0)),y=next.tray.top-(layerRect?.top??0)-scale*((selectedRect?.top??0)-(layerRect?.top??0));
  trayMotion.current={transform:`translate3d(${x}px,${y}px,0) scale(${scale})`,opacity:next.showTray ? .85 : 0};
 });
 useLayoutEffect(()=>{measure();const resize=()=>measure();window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);return()=>{window.removeEventListener('resize',resize);window.visualViewport?.removeEventListener('resize',resize);};},[measure]);
 const captureSource=useEventHandler((id?:string)=>{
  const el=id ? root.current?.querySelector<HTMLButtonElement>(`.mlx-folder[data-folder-id="${id}"]`) : selectedButton();if(!el)return;const layer=book.current,transform=layer?.style.transform;if(layer)layer.style.transform='none';const rect=el.querySelector('.word-peeks rect')?.getBoundingClientRect()??el.getBoundingClientRect();if(layer)layer.style.transform=transform??'';
  source.current=rect.width>0?{left:rect.left,top:rect.top,width:rect.width,height:rect.height}:{left:layout.current.card.left+70,top:layout.current.card.top+160,width:140,height:170};
 });
 const syncUrl=useEventHandler(()=>{const url=navigation.read();url.searchParams.set('mode','review');url.searchParams.set('folder',currentRef.current.folderId);try{navigation.push(url);pushed.current=true;}catch{setNotice('此環境無法同步練習網址。');}});
 useEffect(()=>{if(!initialLink.current||seededLink.current||currentRef.current.mode!=='review')return;seededLink.current=true;const review=navigation.read(),shelf=new URL(review);shelf.searchParams.delete('mode');shelf.searchParams.delete('folder');try{navigation.replace(shelf);navigation.push(review);pushed.current=true;}catch{pushed.current=false;}},[currentRef,navigation]);
 const returnToShelf=useEventHandler((fromHistory=false)=>{
  if(closeLock.current||currentRef.current.mode==='shelf'||currentRef.current.mode==='returning')return;
  closeLock.current=true;
  latest.current.onBeforeClose();captureSource();returnFocus.current=true;send({type:'return'});
  if(!fromHistory){const url=navigation.read();if(url.searchParams.get('mode')==='review'){if(pushed.current){pushed.current=false;navigation.back();}else{url.searchParams.delete('mode');url.searchParams.delete('folder');navigation.replace(url);}}}
 });
 useEffect(()=>{
  const escape=(e:KeyboardEvent)=>{
   if(e.key!=='Escape'||e.defaultPrevented||currentRef.current.mode==='shelf')return;
   // ReviewCard owns Escape and focus return while its menu has focus.
   if(portal.current?.querySelector('.s1-menu')?.contains(document.activeElement))return;
   e.preventDefault();
   returnToShelf();
  };
  const pop=()=>{const url=navigation.read();if(url.pathname!==routePath.current)return;if(url.searchParams.get('mode')!=='review'){pushed.current=false;returnToShelf(true);}else if(currentRef.current.mode==='shelf'){const id=url.searchParams.get('folder'),f=latest.current.folders.find(x=>x.id===id)??latest.current.folders[0];if(f?.words.length){send({type:'select',id:f.id});setWords(f.words.map(w=>({...w})));direct.current=true;send({type:'pull',auto:true});}}};
  document.addEventListener('keydown',escape,true);
  const unsubscribe=navigation.listen(pop);
  return()=>{document.removeEventListener('keydown',escape,true);unsubscribe();};
 },[currentRef,latest,returnToShelf,send,navigation]);
 useEffect(()=>{if(scopeKey.current!==props.scopeKey){scopeKey.current=props.scopeKey;returnToShelf();}},[props.scopeKey,returnToShelf]);
 useEffect(()=>{latest.current.onModeChange?.(flow.mode);},[flow.mode,latest]);
 useLayoutEffect(()=>{if(root.current)root.current.dataset.animating=String(flow.mode==='pulling'||flow.mode==='returning');if(book.current)book.current.inert=flow.mode==='review'||flow.mode==='returning';},[flow.mode]);
 const begin=useEventHandler((id:string,auto:boolean,rect?:Rect)=>{
  if(currentRef.current.mode!=='shelf')return;const f=latest.current.folders.find(x=>x.id===id);if(!f)return;
  captureSource(id);if(rect&&rect.width>0)source.current=rect;measure(id);setWords(f.words.map(w=>({...w})));setRemaining(f.words.length);send({type:'pull',auto});
 });
 const pull=useEventHandler((id:string,phase:'start'|'move'|'end'|'cancel',dy:number,velocity:number,rect:Rect)=>{
  if(phase==='start'){begin(id,false,rect);return;}if(phase==='move'){send({type:'progress',progress:pullProgress(dy)});return;}if(phase==='cancel'||!shouldCompletePull(pullProgress(dy),velocity)){returnToShelf();return;}send({type:'complete'});
 });
 const p=flow.mode==='pulling'?flow.progress:flow.mode==='review'?1:0,settle=flow.mode==='pulling'?flow.settle:null;
 useLayoutEffect(()=>{
  scope.current?.dispose(true);const job=new MotionScope(false,reduce?1:slow);scope.current=job;const el=portal.current?.querySelector<HTMLElement>('.s1-card-area')??null,layer=book.current,target=geometry.card;
  const pocket=selectedButton()?.querySelector<SVGElement>('.pocket')??null;
  const front=portal.current?.querySelector<HTMLElement>('.s1-front')??null;
  const style=el?getComputedStyle(el):null,bookStyle=layer?getComputedStyle(layer):null;
  if(flow.mode==='shelf'){closeLock.current=false;pocket?.style.removeProperty('transform');if(layer){layer.style.transform='none';layer.style.opacity='1';}if(returnFocus.current){selectedButton()?.focus({preventScroll:true});returnFocus.current=false;}return()=>job.dispose();}
  if(flow.mode==='review'){
   direct.current=false;
   if(el){el.style.transform='none';el.style.opacity='1';}
   // A resize can preserve the interrupted entrance frame as inline styles.
   front?.style.removeProperty('opacity');
   front?.style.removeProperty('transform');
   if(layer){layer.style.transform=trayMotion.current.transform;layer.style.opacity=String(trayMotion.current.opacity);}
   return()=>job.dispose();
  }
  if(flow.mode==='pulling'&&settle==='tracking'){
   const rect=pullRect(p,source.current,target);if(el){el.style.transform=reduce?'none':flipTransform(rect,target);el.style.opacity=reduce?String(p):'1';}if(layer){layer.style.transform=reduce?'none':`translateY(${(geometry.tray.top-source.current.top)*p}px) scale(${1-.72*p})`;layer.style.opacity=String(1-p*(1-trayMotion.current.opacity));}return()=>job.dispose(true);
  }
  if(flow.mode==='pulling'){
   const epoch=flow.epoch,flight=portalFlight(p,source.current,target),instant=direct.current;direct.current=false;
   if(el){el.style.transform='none';el.style.opacity='1';}if(layer){layer.style.transform=reduce?'none':trayMotion.current.transform;layer.style.opacity=String(trayMotion.current.opacity);}
   const duration=instant?0:reduce?150:flight.duration;
   if(pocket&&!reduce){const first=getComputedStyle(pocket).transform;pocket.style.transform='translateY(16px) scaleY(.98)';void job.animate(pocket,[{transform:first},{transform:'translateY(16px) scaleY(.98)'}],Math.max(0,120*(.22-p)/.22));}
   const animate=Promise.all([job.animate(front,[{opacity:Math.max(0,(p-.2)*1.25)},{opacity:1}],duration),job.animate(el,reduce?[{opacity:0},{opacity:1}]:flight.frames,duration,'linear'),job.animate(layer,reduce?[{opacity:1},{opacity:trayMotion.current.opacity}]:[{transform:bookStyle?.transform??'none',opacity:bookStyle?.opacity??1},{transform:trayMotion.current.transform,opacity:trayMotion.current.opacity}],duration),job.wait(duration)]);
   void animate.then(()=>{if(job.active&&!closeLock.current){if(!instant)syncUrl();send({type:'opened',epoch});}});return()=>job.dispose(true);
  }
  const epoch=flow.epoch,to=flipTransform(source.current,target),duration=reduce?150:440;
  if(pocket&&!reduce){const first=getComputedStyle(pocket).transform;pocket.style.transform='translateY(0px) scaleY(1)';void job.animate(pocket,[{transform:first},{transform:first,offset:.7},{transform:'translateY(0px) scaleY(1)'}],duration);}
  if(el){el.style.transform=to;el.style.opacity='0';}if(layer){layer.style.transform='none';layer.style.opacity='1';}
  void Promise.all([job.animate(el,reduce?[{opacity:1},{opacity:0}]:[{transform:style?.transform??'none',opacity:style?.opacity??1},{transform:to,opacity:0}],duration),job.animate(layer,reduce?[{opacity:.7},{opacity:1}]:[{transform:bookStyle?.transform??'none',opacity:bookStyle?.opacity??.7},{transform:'none',opacity:1}],duration),job.wait(duration)]).then(()=>{if(job.active)send({type:'rest',epoch});});return()=>job.dispose(true);
 },[flow.mode,flow.epoch,p,settle,geometry,reduce,slow,selectedButton,syncUrl,send]);
 const complete=useEventHandler((summary:FinishSummary)=>{latest.current.onFinish(summary);setNotice(`本輪完成，認識 ${summary.known}，不認識 ${summary.unknown}。`);returnToShelf();});
 const css:CSSProperties&{'--pull-progress':number;'--pocket-progress':number}={'--pull-progress':p,'--pocket-progress':Math.min(1,p/.22)};
 const frameStyle:CSSProperties={left:geometry.frame.left,top:geometry.frame.top,width:geometry.frame.width,height:geometry.frame.height};
 return <div ref={root} className="s1-study" data-keyboard={keyboard} data-mode={flow.mode} data-source-hidden={flow.mode!=='shelf'} style={css}>
  <div className="s1-book" ref={book}><WordFolders stageOne variant="collage" folders={props.folders} showLabels tint="var(--s1-folder-blue)" state={{kind:'peeking',folderId:flow.folderId,epoch:flow.epoch}} onOpen={id=>begin(id,true)} onEnterFocus={id=>begin(id,true)} onClose={()=>returnToShelf()} onSelect={id=>send({type:'select',id})} onPull={pull}/></div>

  <span className="mlx-sr" role="status">{notice}</span>
  {flow.mode!=='shelf'&&createPortal(<div className="moonlex-word-folders-root s1-portal" data-mode={flow.mode} data-reduced={reduce} data-keyboard={keyboard} ref={portal} style={css}><div className="s1-review-shell" style={frameStyle} role="region" aria-label="單詞複習">
   <ReviewCard layout={geometry} folderLabel={props.folders.find(folder=>folder.id===flow.folderId)?.label??''} key={flow.folderId} words={words} active={flow.mode==='review'} readOnly={props.readOnly} undoable={props.undoable} details={props.details} onNotes={props.onNotes} onDelete={props.onDelete} onJudge={props.onJudge} onStar={props.onStar} {...(props.onUndo?{onUndo:props.onUndo}:{})} onExit={()=>returnToShelf()} onFinish={complete} onRemaining={setRemaining} tray={geometry.tray}/>
   <span hidden={!geometry.showTray} className="s1-tray-count" style={{left:geometry.tray.left-geometry.frame.left+48,top:geometry.tray.top-geometry.frame.top+10,bottom:'auto'}} aria-label={`剩餘 ${remaining} 個詞彙`}>{remaining}</span>
  </div></div>,document.body)}
 </div>;
}
