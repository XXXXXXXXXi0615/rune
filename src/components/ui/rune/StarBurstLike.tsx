import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes } from 'react';
import './StarBurstLike.css';

/** A caller-issued receipt, after its operation succeeds and liked is committed.
 * IDs must increase for this mounted control. Initial/replayed receipts do not animate. */
export interface StarBurstSuccess { id: number; liked: boolean }
export interface StarBurstLikeProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'children' | 'disabled' | 'aria-label' | 'aria-pressed' | 'aria-busy'> {
  liked: boolean;
  label: string;
  disabled?: boolean;
  pending?: boolean;
  onActivate: (nextLiked: boolean) => void;
  confirmedSuccess?: StarBurstSuccess;
}

/** Presentation only: no optimistic liked state, persistence, requests or timers. */
export const StarBurstLike = forwardRef<HTMLButtonElement, StarBurstLikeProps>(function StarBurstLike({ liked, label, disabled = false, pending = false, onActivate, confirmedSuccess, className, type = 'button', ...attributes }, ref) {
  const icon = useRef<SVGSVGElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const animations = useRef<Animation[]>([]);
  const generation = useRef(0);
  const seen = useRef(Number.isFinite(confirmedSuccess?.id) ? confirmedSuccess!.id : -Infinity);
  const stop = () => {
    generation.current++;
    animations.current.forEach(animation => animation.cancel());
    animations.current = [];
    layer.current?.replaceChildren();
  };
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => { if (media.matches || document.hidden) stop(); };
    media.addEventListener('change', changed);
    document.addEventListener('visibilitychange', changed);
    return () => { media.removeEventListener('change', changed); document.removeEventListener('visibilitychange', changed); stop(); };
  }, []);
  useEffect(() => {
    const receipt = confirmedSuccess;
    if (!receipt || !Number.isFinite(receipt.id) || receipt.id <= seen.current) return;
    seen.current = receipt.id;
    stop();
    if (pending || disabled || receipt.liked !== liked || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !icon.current || !layer.current) return;
    const token = generation.current;
    animations.current.push(icon.current.animate(liked
      ? [{ transform: 'scale(1)' }, { transform: 'scale(.88)', offset: .22 }, { transform: 'scale(1.08)', offset: .5 }, { transform: 'scale(1)' }]
      : [{ transform: 'scale(1)' }, { transform: 'scale(.92)', offset: .4 }, { transform: 'scale(1)' }],
    { duration: liked ? 360 : 180, easing: 'cubic-bezier(.2,.7,.2,1)' }));
    if (liked) for (let i = 0; i < 12; i++) {
      const particle = document.createElement('span');
      particle.className = 'rune-star-like__particle';
      layer.current.appendChild(particle);
      const angle = i * Math.PI / 6;
      const distance = i % 2 ? 22 : 26;
      animations.current.push(particle.animate([
        { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
        { opacity: 1, offset: .15 },
        { transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px),calc(-50% + ${Math.sin(angle) * distance}px)) rotate(${i * 30}deg) scale(.3)`, opacity: 0 },
      ], { duration: 420, easing: 'cubic-bezier(.15,.65,.25,1)' }));
    }
    void Promise.all(animations.current.map(animation => animation.finished.catch(() => undefined))).then(() => { if (generation.current === token) stop(); });
    return stop;
  }, [confirmedSuccess?.id, confirmedSuccess?.liked, liked, pending, disabled]);
  return <button {...attributes} ref={ref} type={type} className={`rune-star-like${className ? ` ${className}` : ''}`} aria-label={label} aria-pressed={liked} aria-busy={pending || undefined} disabled={disabled || pending} onClick={() => onActivate(!liked)}>
    <svg ref={icon} className="rune-star-like__icon" viewBox="0 0 32 32" aria-hidden="true"><path d="m16 2 3.8 10.2L30 16l-10.2 3.8L16 30l-3.8-10.2L2 16l10.2-3.8Z"/><path className="rune-star-like__facet" d="m16 2 0 14 14 0M2 16h14v14M12.2 12.2 16 16l3.8 3.8M19.8 12.2 16 16l-3.8 3.8"/></svg>
    <span ref={layer} className="rune-star-like__particles" aria-hidden="true" />
  </button>;
});
