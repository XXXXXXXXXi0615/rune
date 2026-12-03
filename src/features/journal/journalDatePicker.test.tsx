import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { JournalDatePicker } from '@/components/journal/JournalDatePicker';
let app: HTMLDivElement, root: Root;
const confirmed=vi.fn(), cancelled=vi.fn();
function render(value='2024-01-31'){act(()=>root.render(<JournalDatePicker value={value} onConfirm={confirmed} onCancel={cancelled}/>));}
function key(label:string,key:string){act(()=>app.querySelector(`[aria-label="${label}"]`)!.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true})));}
function button(text:string){return [...app.querySelectorAll('button')].find(e=>e.textContent===text)!;}
beforeEach(()=>{app=document.createElement('div');app.id='app';document.body.append(app);root=createRoot(app);confirmed.mockClear();cancelled.mockClear();vi.useFakeTimers();vi.setSystemTime(new Date(2026,9,12,23,59));});
afterEach(()=>{act(()=>root.unmount());app.remove();vi.useRealTimers();});
it('snapshots opening date, cancels without committing, and ignores prop/midnight changes',()=>{render();vi.setSystemTime(new Date(2026,9,13));render('2026-10-13');expect(app.querySelector('output')!.textContent).toBe('2024-01-31');act(()=>button('取消').click());expect(cancelled).toHaveBeenCalledOnce();expect(confirmed).not.toHaveBeenCalled();});
it('clamps day only within draft for leap/non-leap month changes',()=>{render();key('月','ArrowDown');expect(app.querySelector('output')!.textContent).toBe('2024-02-29');key('年','ArrowDown');expect(app.querySelector('output')!.textContent).toBe('2025-02-28');act(()=>button('確認日期').click());expect(confirmed).toHaveBeenCalledWith('2025-02-28');});
it('preserves a pre-1900 valid opening and rejects future confirmation',()=>{render('1899-12-31');expect(app.querySelector('output')!.textContent).toBe('1899-12-31');key('年','End');act(()=>button('確認日期').click());expect(app.querySelector('[role=alert]')).not.toBeNull();expect(confirmed).not.toHaveBeenCalled();});
it('today is intentional and uses the current local day after midnight',()=>{render();vi.setSystemTime(new Date(2026,9,13));act(()=>button('今天').click());expect(app.querySelector('output')!.textContent).toBe('2026-10-13');act(()=>button('確認日期').click());expect(confirmed).toHaveBeenCalledWith('2026-10-13');});
