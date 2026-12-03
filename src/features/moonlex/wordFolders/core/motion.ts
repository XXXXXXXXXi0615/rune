export class MotionScope {
  active = true;
  private animations = new Map<Animation, HTMLElement | SVGElement>();
  private timers = new Map<ReturnType<typeof setTimeout>, () => void>();
  private readonly reduce: boolean;
  private readonly slow: number;
  constructor(reduce: boolean, slow: number) { this.reduce = reduce; this.slow = slow; }
  async animate(el: HTMLElement | SVGElement | null, frames: Keyframe[], duration: number, easing = 'cubic-bezier(.2,.82,.2,1.02)'): Promise<void> {
    if (!el || !this.active || typeof el.animate !== 'function') return;
    const animation = el.animate(frames, { duration: this.reduce ? Math.min(duration, 110) : duration * this.slow, easing });
    this.animations.set(animation, el);
    await animation.finished.catch(() => undefined);
    this.animations.delete(animation);
  }
  wait(ms: number): Promise<void> {
    if (!this.active) return Promise.resolve();
    return new Promise(resolve => { const timer = setTimeout(() => { this.timers.delete(timer); resolve(); }, this.reduce ? 60 : ms * this.slow); this.timers.set(timer, resolve); });
  }
  dispose(preserve = false): void {
    this.active = false;
    for (const [animation, el] of this.animations) {
      if (preserve) { const style = getComputedStyle(el); el.style.transform = style.transform; el.style.opacity = style.opacity; }
      animation.cancel();
    }
    this.animations.clear();
    for (const [timer, resolve] of this.timers) { clearTimeout(timer); resolve(); }
    this.timers.clear();
  }
}
