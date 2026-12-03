import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
/** Clip after two rows, removing clipped controls from keyboard navigation. */
export function CalendarAllDay({children}:{children:ReactNode}) {
 const [expanded,setExpanded]=useState(false),[hidden,setHidden]=useState(0);const content=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const node=content.current!;let frame=0;
  const measure=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const top=node.getBoundingClientRect().top;const controls=[...node.querySelectorAll<HTMLElement>('.ct-all-day-chips > *, .calendar-todo-row')];let count=0;for(const el of controls){const clipped=el.getBoundingClientRect().bottom>top+70;count+=Number(clipped);el.toggleAttribute('inert',clipped&&!expanded);if(clipped&&!expanded)el.setAttribute('aria-hidden','true');else el.removeAttribute('aria-hidden');}setHidden(count);});};
  measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>{observer.disconnect();cancelAnimationFrame(frame);};
 },[children,expanded]);
 return <div className={`ct-all-day ${expanded?'is-expanded':''}`}><span>全天</span><div className="ct-all-day-content" ref={content}>{children}</div>{hidden>0&&<button tabIndex={0} className="ct-expand-all" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'收起':`+${hidden}`}</button>}</div>;
}
