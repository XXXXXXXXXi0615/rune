/**
 * Extremely quiet UI click for the Selene segmented sliders.
 *
 * A single short triangle blip (~30ms, gain ≈0.02) synthesised on demand.
 * No asset, no second audio system: it reuses nothing from the music graph and
 * never holds a running node. Construction is deferred to the first user
 * gesture; every failure path is silent by design.
 */

type AudioContextCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let lastPlayed = 0;

function contextCtor(): AudioContextCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
}

export function softClick() {
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  // Pointer drags emit many changes; keep the tick sparse and quiet.
  if (now - lastPlayed < 45) return;
  const Ctor = contextCtor();
  if (!Ctor) return;
  try {
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(720, t + 0.016);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.02, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.036);
    lastPlayed = now;
  } catch {
    /* audio is optional feedback; never surface an error */
  }
}
