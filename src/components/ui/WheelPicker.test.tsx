import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { WheelPicker } from './WheelPicker';
let host: HTMLDivElement, root: Root, frames: Map<number, FrameRequestCallback>, serial: number;
const changed = vi.fn();
const values = ['50', '100', '150', '200', '250', '300', '350'];
function render(index: number) { act(() => root.render(<WheelPicker columns={[{items: values, selectedIndex: index, onChange: changed, ariaLabel:'Water amount'}]}/>)); }
function wheel() { return host.querySelector<HTMLElement>('[role="listbox"]')!; }
function frame() { const batch=[...frames.values()]; frames.clear(); act(() => batch.forEach(f=>f(0))); }
function scroll(top: number) { act(() => {wheel().scrollTop=top;wheel().dispatchEvent(new Event('scroll'));}); }
beforeEach(() => {
 host=document.createElement('div');document.body.append(host);root=createRoot(host);frames=new Map();serial=0;changed.mockClear();
 vi.stubGlobal('requestAnimationFrame',(callback: FrameRequestCallback)=>{frames.set(++serial,callback);return serial;});
 vi.stubGlobal('cancelAnimationFrame',(id: number)=>frames.delete(id));
});
afterEach(() => { act(()=>root.unmount());host.remove();vi.unstubAllGlobals(); });
it('ignores initial snap before the positioning frame and its later callbacks',()=>{
 render(0);frame();render(4);scroll(2);expect(changed).not.toHaveBeenCalled();frame();expect(wheel().scrollTop).toBe(176);scroll(178);expect(changed).not.toHaveBeenCalled();
});
it('keeps reopen authoritative even if a late initial scroll arrives',()=>{
 render(4);frame();act(()=>root.render(null));render(0);frame();render(4);scroll(2);frame();scroll(178);expect(changed).not.toHaveBeenCalled();expect(wheel().getAttribute('aria-label')).toBe('Water amount');
});
it('accepts user wheel scrolling and preserves momentum across controlled acknowledgements',()=>{
 render(4);frame();act(()=>wheel().dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:44})));scroll(220);expect(changed).toHaveBeenLastCalledWith(5);render(5);expect(frames.size).toBe(0);scroll(264);expect(changed).toHaveBeenLastCalledWith(6);render(6);act(()=>wheel().dispatchEvent(new Event('scrollend')));scroll(0);expect(changed).toHaveBeenCalledTimes(2);
});
it('accepts pointer scrolling, keyboard and option selection without duplicate callbacks',()=>{
 render(4);frame();act(()=>wheel().dispatchEvent(new Event('pointerdown',{bubbles:true})));scroll(132);expect(changed).toHaveBeenLastCalledWith(3);render(3);
 act(()=>wheel().dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})));expect(changed).toHaveBeenLastCalledWith(4);render(4);scroll(176);expect(changed).toHaveBeenCalledTimes(2);
 act(()=>host.querySelectorAll<HTMLElement>('[role="option"]')[5].click());expect(changed).toHaveBeenLastCalledWith(5);render(5);scroll(220);expect(changed).toHaveBeenCalledTimes(3);
});
it('revokes a prior scroll gesture on external value synchronization',()=>{
 render(4);frame();act(()=>wheel().dispatchEvent(new WheelEvent('wheel',{bubbles:true})));scroll(220);render(2);scroll(0);frame();expect(changed).toHaveBeenCalledTimes(1);expect(wheel().scrollTop).toBe(88);
});
it('accepts touch scrolling and keeps Home/End keyboard selection bounded',()=>{
 render(4);frame();act(()=>wheel().dispatchEvent(new Event('touchstart',{bubbles:true})));scroll(132);expect(changed).toHaveBeenLastCalledWith(3);render(3);
 act(()=>wheel().dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true})));expect(changed).toHaveBeenLastCalledWith(0);render(0);
 act(()=>wheel().dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true})));expect(changed).toHaveBeenLastCalledWith(6);render(6);
 act(()=>wheel().dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})));expect(changed).toHaveBeenCalledTimes(3);
});
it('does not let a preceding WebKit scrollend cancel an already moved new gesture',()=>{
 render(4);frame();scroll(178);
 act(()=>wheel().dispatchEvent(new WheelEvent('wheel',{bubbles:true})));scroll(220);render(5);
 act(()=>{wheel().scrollTop=264;wheel().dispatchEvent(new WheelEvent('wheel',{bubbles:true}));wheel().dispatchEvent(new Event('scrollend'));});
 act(()=>wheel().dispatchEvent(new Event('scroll')));expect(changed).toHaveBeenLastCalledWith(6);render(6);
 act(()=>wheel().dispatchEvent(new Event('scrollend')));scroll(0);expect(changed).toHaveBeenCalledTimes(2);
});
