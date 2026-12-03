import { useUsageStore } from '@/store/useUsageStore';
/** UI entry fence. Unknown actions are denied during stop; owner APIs remain responsible for submissions. */
export function installBoundaryInteractionFence() {
  const guard = (event: Event) => {
    const store = useUsageStore.getState();
    if (!store.getEnforcement().blocked || !(event.target instanceof Element)) return;
    if (event instanceof KeyboardEvent) {
      if (['Escape', 'Tab', 'Shift', 'Control', 'Meta', 'Alt'].includes(event.key)) return;
      if ((event.metaKey || event.ctrlKey) && ['c', 'w', 'r', 'l', 'q'].includes(event.key.toLowerCase())) return;
      if (event.key === 'F5') return;
    }
    const element = event.type === 'submit' ? event.target : event.target.closest('button, a, [role="button"], [role="menuitem"]') ?? event.target;
    const capability = element.getAttribute('data-boundary-action');
    const id = element.getAttribute('data-boundary-operation') ?? undefined;
    if (capability && ['save','finalize','close','exit','inspect'].includes(capability) && store.allowsBoundaryAction(capability as 'save', id)) return;
    // Focus/selection and scrolling are not a new operation; text mutations remain fenced below.
    if (['pointerdown','mousedown','touchstart'].includes(event.type) && element.matches('input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="color"]), textarea')) return;
    event.preventDefault(); event.stopImmediatePropagation();
  };
  const events = ['click','pointerdown','mousedown','touchstart','submit','keydown','beforeinput','change','paste','drop','cut'];
  events.forEach(type => document.addEventListener(type, guard, {capture:true, passive:false}));
  return () => events.forEach(type => document.removeEventListener(type, guard, true));
}
