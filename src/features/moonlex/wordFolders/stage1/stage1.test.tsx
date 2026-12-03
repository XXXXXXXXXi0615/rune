import {act} from 'react';import{createRoot,type Root}from'react-dom/client';import{beforeEach,afterEach,it,expect,vi}from'vitest';
import{StageOneStudy}from'./StageOneStudy';import{testWords}from'../testWords';import{PREFERENCES_KEY,loadPreferences,savePreferences}from'./preferences';
let root:Root,host:HTMLDivElement;const onJudge=vi.fn(()=>true),onNotes=vi.fn(()=>true),onDelete=vi.fn(()=>false),onBeforeClose=vi.fn();
const folders=[{id:'today',label:'今日新詞',words:testWords},{id:'starred',label:'收藏',words:[]},{id:'review',label:'待複習',words:testWords},{id:'all',label:'全部詞彙',words:testWords},{id:'en',label:'EN 常用',words:testWords},{id:'ja',label:'日語',words:testWords}];
beforeEach(()=>{vi.useFakeTimers();onJudge.mockClear();onNotes.mockClear();onDelete.mockClear();onBeforeClose.mockClear();history.replaceState({idx:4,usr:{keep:true}},'','/moonlex');localStorage.removeItem(PREFERENCES_KEY);Object.defineProperty(globalThis,'IS_REACT_ACT_ENVIRONMENT',{value:true,configurable:true,writable:true});Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches:false,addEventListener(){},removeEventListener(){}})});vi.spyOn(history,'back').mockImplementation(()=>{const url=new URL(location.href);url.searchParams.delete('mode');url.searchParams.delete('folder');history.replaceState(history.state,'',url);window.dispatchEvent(new PopStateEvent('popstate'));});host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.useRealTimers();});
const mount=async()=>{await act(async()=>root.render(<div onKeyDown={event=>event.stopPropagation()}><StageOneStudy folders={folders} readOnly={false} undoable details={Object.fromEntries(testWords.map(w=>[w.id,{notes:'原筆記'}]))} onNotes={onNotes} onDelete={onDelete} onBeforeClose={onBeforeClose} onFinish={()=>{}} onJudge={onJudge} onStar={()=>true}/></div>));};
const tick=async(ms=1200)=>{for(let i=0;i<ms/50;i++)await act(async()=>{await vi.advanceTimersByTimeAsync(50);});};
const click=async(el:Element|null)=>{if(!el)throw new Error('Missing hit target');await act(async()=>{el.dispatchEvent(new MouseEvent('click',{bubbles:true}));});};
const active=()=>host.querySelector('.mlx-folder:not([aria-hidden="true"])');
const open=async()=>{await mount();await click(active());await tick();};
it('keeps the shelf mounted, restores name/count, creates a body portal and preserves router history state',async()=>{await mount();const shelf=host.querySelector('.mlx-folders');expect(host.textContent).toContain('今日新詞');expect(host.textContent).toContain('3');await click(active());expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('pulling');expect(document.querySelector('.s1-portal')?.parentElement).toBe(document.body);await tick();expect(host.querySelector('.mlx-folders')).toBe(shelf);expect(location.search).toContain('mode=review');expect(history.state.idx).toBe(4);expect(history.state.usr).toEqual({keep:true});await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));await tick();expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('shelf');expect(document.querySelector('.s1-portal')).toBeNull();expect(onBeforeClose).toHaveBeenCalledTimes(1);});
it('direct review URL mounts without pulling and seeds a shelf entry for browser Back',async()=>{history.replaceState(history.state,'','/moonlex?mode=review&folder=ja');const push=vi.spyOn(history,'pushState');await mount();expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('review');expect(host.querySelector('[data-folder-id="ja"]')?.getAttribute('tabindex')).toBe('0');expect(push).toHaveBeenCalledTimes(1);expect(location.search).toContain('mode=review');});

it('keeps the review card above the Dock when its host covers the viewport', async () => {
  const dockHost = document.createElement('div');
  dockHost.className = 'mobile-dock-host';
  const dock = document.createElement('nav');
  dock.className = 'mobile-tab-bar';
  dockHost.append(dock);
  host.before(dockHost);
  vi.spyOn(dockHost, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 430, 800));
  vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 700, 430, 64));
  try {
    await open();
    const review = document.querySelector<HTMLElement>('.s1-review-shell')!;
    const card = document.querySelector<HTMLElement>('.s1-card-area')!;
    const rating = document.querySelector<HTMLElement>('.s1-rating')!;
    expect(parseFloat(review.style.height)).toBe(700);
    expect(parseFloat(card.style.height)).toBeGreaterThan(300);
    expect(parseFloat(card.style.top) + parseFloat(card.style.height)).toBeLessThan(parseFloat(rating.style.top));
  } finally {
    dockHost.remove();
  }
});

it('closes the focused review menu before Escape can close the card', async () => {
  await open();
  const menuButton = document.querySelector<HTMLButtonElement>('[aria-label="更多練習操作"]')!;
  await click(menuButton);
  const menuItem = document.querySelector('.s1-menu button')!;
  expect(document.activeElement).toBe(menuItem);
  const escape = (target: Element) => act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true}));
  });
  await escape(menuItem);
  expect(document.querySelector('.s1-menu')).toBeNull();
  expect(document.activeElement).toBe(menuButton);
  expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('review');
  await escape(menuButton);
  await tick();
  expect(document.querySelector('.s1-portal')).toBeNull();
});
it('browser popstate reverses rather than changing page and Escape cancels an early flight',async()=>{await open();history.replaceState(history.state,'','/moonlex');await act(async()=>window.dispatchEvent(new PopStateEvent('popstate')));await tick();expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('shelf');await click(active());await tick(100);await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));await tick();expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('shelf');expect(location.search).not.toContain('mode=review');});
it('unknown requeues locally; known invokes the canonical callback; local skip does not grade',async()=>{await open();await click(document.querySelector('.s1-rating .mlx-action'));await tick(400);expect(onJudge).toHaveBeenLastCalledWith(testWords[0]?.id,'unknown');await click(document.querySelector('.s1-rating .mlx-positive'));await tick(400);expect(onJudge).toHaveBeenLastCalledWith(testWords[1]?.id,'known');const before=onJudge.mock.calls.length;await click(document.querySelector('[aria-label="更多練習操作"]'));await click([...document.querySelectorAll('.s1-menu button')].find(el=>el.textContent==='跳過本張')??null);await tick(100);expect(onJudge).toHaveBeenCalledTimes(before);});
it('uses a non-3D midpoint flip and exposes guarded notes editing; typing arrows is not a judgment',async()=>{await open();await click(document.querySelector('.s1-card'));await tick(190);expect(document.querySelector('.s1-back')).not.toBeNull();await tick(250);expect(document.querySelector('.s1-back textarea')?.getAttribute('name')).toBe('moonlex-notes');const textarea=document.querySelector('textarea');await act(async()=>textarea?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})));expect(onJudge).not.toHaveBeenCalled();await click(document.querySelector('.s1-save'));expect(onNotes).toHaveBeenCalledWith(testWords[0]?.id,'原筆記');});
it('persists default-off speech and a once-only hint, with menu re-show and honest delete refusal',async()=>{expect(loadPreferences()).toEqual({autoSpeak:false,hintSeen:false});await open();expect(document.querySelector('.s1-gesture-hint')).not.toBeNull();expect(loadPreferences().hintSeen).toBe(true);await click(document.querySelector('[aria-label="關閉手勢提示"]'));await click(document.querySelector('[aria-label="更多練習操作"]'));await click([...document.querySelectorAll('.s1-menu button')].find(el=>el.textContent?.includes('自動朗讀'))??null);expect(loadPreferences()).toEqual({autoSpeak:true,hintSeen:true});await click([...document.querySelectorAll('.s1-menu button')].find(el=>el.textContent==='重新顯示手勢提示')??null);expect(document.querySelector('.s1-gesture-hint')).not.toBeNull();savePreferences({autoSpeak:false,hintSeen:true});vi.spyOn(window,'confirm').mockReturnValue(true);await click(document.querySelector('[aria-label="更多練習操作"]'));await click([...document.querySelectorAll('.s1-menu button')].find(el=>el.textContent==='刪除')??null);expect(onDelete).toHaveBeenCalled();expect(document.querySelector('.s1-review-status')?.textContent).toContain('資料未變更');});
it('opens a non-default collage folder and keeps its canonical membership',async()=>{await mount();const all=host.querySelector('[data-folder-id="all"]');await click(all);expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('pulling');await tick();expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('review');expect(location.search).toContain('folder=all');});
it('reduced motion crosses into review at 150ms, not the spatial timeline',async()=>{Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches:true,addEventListener(){},removeEventListener(){}})});await mount();await click(active());await act(async()=>{await vi.advanceTimersByTimeAsync(149);});expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('pulling');await act(async()=>{await vi.advanceTimersByTimeAsync(1);});expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('review');});

it('folder Enter opens once and capture-level review keys survive the entry propagation boundary',async()=>{await mount();await act(async()=>active()?.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));await tick();const card=document.querySelector<HTMLElement>('.s1-card');expect(card).not.toBeNull();expect(document.querySelector('.s1-portal')?.getAttribute('data-keyboard')).toBe('true');await act(async()=>{card?.focus();card?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));});await tick(400);expect(onJudge).toHaveBeenCalledWith(testWords[0]?.id,'known');});

async function pointer(el:Element|null,type:string,x:number,t:number,kind='touch') {if(!el)throw new Error('Missing pointer target');const event=new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:200});Object.defineProperties(event,{pointerId:{value:7},pointerType:{value:kind},timeStamp:{value:t}});await act(async()=>el.dispatchEvent(event));}
function captureProbe(el:Element|null){if(!el)throw new Error('Missing capture target');let held=false;const set=vi.fn(()=>{held=true;});Object.defineProperties(el,{setPointerCapture:{configurable:true,value:set},hasPointerCapture:{configurable:true,value:()=>held},releasePointerCapture:{configurable:true,value:()=>{held=false;}}});return set;}
it.each(['touch','mouse'])('%s opens the selected collage folder without carousel capture',async kind=>{await mount();const target=host.querySelector('[data-folder-id="review"]');await pointer(target,'pointerdown',250,10,kind);await pointer(target,'pointerup',250,20,kind);await click(target);await tick();expect(host.querySelector('.s1-study')?.getAttribute('data-mode')).toBe('review');expect(document.querySelector('.s1-card')).not.toBeNull();});
it('touch enters collage drag only after the long-press threshold',async()=>{await mount();const target=host.querySelector('[data-folder-id="today"]');captureProbe(target);await pointer(target,'pointerdown',180,10,'touch');await act(async()=>{await vi.advanceTimersByTimeAsync(359);});expect(host.querySelector('.mlx-collage')?.getAttribute('data-dragging')).toBeNull();await act(async()=>{await vi.advanceTimersByTimeAsync(1);});expect(host.querySelector('.mlx-collage')?.getAttribute('data-dragging')).toBe('today');await pointer(target,'pointercancel',180,400,'touch');expect(host.querySelector('.mlx-collage')?.getAttribute('data-dragging')).toBeNull();});
it.each(['touch','mouse'])('%s real review drag follows pointer and grades on release',async kind=>{await open();const el=document.querySelector('.s1-card'),capture=captureProbe(el);await pointer(el,'pointerdown',100,10,kind);expect(capture).toHaveBeenCalledWith(7);await pointer(el,'pointermove',240,210,kind);expect(el?.getAttribute('style')).toContain('translateX(140px)');await pointer(el,'pointerup',240,220,kind);await tick(400);expect(onJudge).toHaveBeenCalledWith(testWords[0]?.id,'known');});
it('pointercancel resets the review card without grading',async()=>{await open();const el=document.querySelector('.s1-card');captureProbe(el);await pointer(el,'pointerdown',100,10);await pointer(el,'pointermove',250,210);await pointer(el,'pointercancel',250,220);await tick(400);expect(onJudge).not.toHaveBeenCalled();expect(el?.getAttribute('style')).toContain('transform: none');});
it('renders all six folders without the legacy position dots and cycles keyboard focus',async()=>{await mount();const folders=host.querySelectorAll('.mlx-folder');expect(folders).toHaveLength(6);expect(host.querySelector('.mlx-position-dots')).toBeNull();const first=folders[0] as HTMLButtonElement;first.focus();await act(async()=>first.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true})));expect(document.activeElement).toBe(folders[5]);await act(async()=>folders[5]?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})));expect(document.activeElement).toBe(folders[0]);});
