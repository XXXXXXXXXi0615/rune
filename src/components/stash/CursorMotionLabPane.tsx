import { useEffect, useRef, useState } from 'react';
import type { CursorMotionFrames } from '@/features/cursor/cursorStudioDraft';
import defaultCursor from '@/assets/rune-cursor/rune-cursor-default.png';

interface Props {
  frames: CursorMotionFrames;
  active: boolean;
}

type CursorKind = 'default' | 'pointer' | 'wait';
type ForceState = 'auto' | CursorKind;

interface Settings {
  follow: number;
  trail: number;
  density: number;
  echo: boolean;
  burst: boolean;
  reduce: boolean;
  systemCursor: boolean;
}

const PRESETS: Record<string, Pick<Settings, 'follow' | 'trail' | 'density' | 'echo' | 'burst'>> = {
  minimal: { follow: 70, trail: 0, density: 0, echo: false, burst: false },
  balanced: { follow: 100, trail: 11, density: 55, echo: true, burst: true },
  cinematic: { follow: 170, trail: 22, density: 95, echo: true, burst: true },
};

const NAMES = { default: 'DEFAULT · 空閒', pointer: 'POINTER · 指向', wait: 'WAIT · 等待' };

interface Particle { x: number; y: number; vx: number; vy: number; age: number; life: number; scale: number; rot: number }
interface Trail { x: number; y: number; age: number; state: CursorKind }

function makeSparkle(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(12, 12);
  ctx.fillStyle = '#d7f6ff';
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(2, 0, 0, 10);
    ctx.quadraticCurveTo(-2, 0, 0, -10);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.fillStyle = '#fff';
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

export function CursorMotionLabPane({ frames, active }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitRef = useRef<HTMLSpanElement>(null);
  const framesRef = useRef(frames);
  framesRef.current = frames;
  const settingsRef = useRef<Settings>({
    follow: 100,
    trail: 11,
    density: 55,
    echo: true,
    burst: true,
    reduce: typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    systemCursor: false,
  });
  const [settings, setSettings] = useState(settingsRef.current);
  const [force, setForce] = useState<ForceState>('auto');
  const [actual, setActual] = useState<CursorKind>('default');
  const [preset, setPreset] = useState('balanced');
  const [fps, setFps] = useState(0);
  const [particleCount, setParticleCount] = useState(0);
  const [clicks, setClicks] = useState(0);
  const [busy, setBusy] = useState(false);
  const forceRef = useRef(force);
  forceRef.current = force;
  const sparkle = useRef<HTMLCanvasElement | null>(null);
  const images = useRef<Record<string, HTMLImageElement>>({});

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    sparkle.current ??= makeSparkle();
    const next: Record<string, HTMLImageElement> = {};
    for (const key of ['default', 'pointer', 'wait'] as const) {
      const image = new Image();
      image.src = frames[key].url;
      next[key] = image;
    }
    images.current = next;
  }, [frames]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setSettings((current) => ({ ...current, reduce: media.matches }));
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let raf = 0;
    let lastTime = 0;
    let lastTrail = 0;
    let lastMoveAt = 0;
    let frameCount = 0;
    let frameSample = 0;
    let lastFps = 0;
    const pointer = { x: 0, y: 0, inside: false };
    const follow = { x: 0, y: 0 };
    const particles: Particle[] = [];
    const trail: Trail[] = [];
    let lastTarget: EventTarget | null = null;
    let dpr = 1;

    const spawnBurst = (x: number, y: number, n: number) => {
      const cfg = settingsRef.current;
      lastMoveAt = performance.now();
      if (cfg.reduce || !cfg.burst || cfg.density === 0) return;
      const max = 52;
      const actualN = Math.min(n, max - particles.length);
      for (let i = 0; i < actualN; i++) {
        const angle = Math.PI * 2 * (i / Math.max(actualN, 1)) + Math.random() * 0.35;
        const r = 90 + Math.random() * 95;
        particles.push({ x, y, vx: Math.cos(angle) * r, vy: Math.sin(angle) * r - 30, age: 0, life: 0.38 + Math.random() * 0.35, scale: 0.18 + Math.random() * 0.26, rot: Math.random() * 6.28 });
      }
    };

    const resolveState = (target: EventTarget | null): CursorKind => {
      const forced = forceRef.current;
      if (forced !== 'auto') return forced;
      if (target instanceof Element) {
        if (stage.dataset.busy === 'true' && target.closest('[data-motion="wait"]')) return 'wait';
        if (target.closest('button:not(:disabled), a[href]')) return 'pointer';
      }
      return 'default';
    };

    const applyCursor = (state: CursorKind) => {
      const cfg = settingsRef.current;
      const pack = framesRef.current;
      for (const kind of ['default', 'pointer', 'wait'] as const) {
        if (cfg.systemCursor) {
          stage.style.setProperty(`--cursor-${kind}`, kind === 'default' ? 'auto' : kind);
        } else {
          const frame = pack[kind];
          const x = Math.max(0, Math.min(frame.width - 1, Math.round(frame.hotspotX)));
          const y = Math.max(0, Math.min(frame.height - 1, Math.round(frame.hotspotY)));
          const fallback = kind === 'pointer' ? 'pointer' : kind === 'wait' ? 'wait' : 'auto';
          stage.style.setProperty(`--cursor-${kind}`, `url("${frame.url}") ${x} ${y}, ${fallback}`);
        }
      }
      setActual(state);
    };

    const resize = () => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    const clear = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    const drawFrame = (kind: 'default' | 'pointer' | 'wait', x: number, y: number, alpha = 1, scale = 1) => {
      const image = images.current[kind];
      const frame = framesRef.current[kind];
      if (!image || !image.complete || !image.naturalWidth) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = false;
      const w = frame.width * scale;
      const h = frame.height * scale;
      ctx.drawImage(image, x - frame.hotspotX * scale, y - frame.hotspotY * scale, w, h);
      ctx.restore();
    };

    const render = (time: number) => {
      raf = 0;
      if (!active || document.hidden) { clear(); return; }
      const cfg = settingsRef.current;
      const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.05) : 1 / 60;
      lastTime = time;
      if (!pointer.inside) { clear(); return; }
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const state = resolveState(lastTarget);
      if (!cfg.reduce) {
        const smoothing = 1 - Math.exp(-dt / Math.max(cfg.follow / 1000, 0.001));
        follow.x += (pointer.x - follow.x) * smoothing;
        follow.y += (pointer.y - follow.y) * smoothing;
        if (cfg.trail > 0 && time - lastTrail > 16) {
          trail.push({ x: follow.x, y: follow.y, age: 0, state });
          lastTrail = time;
          while (trail.length > cfg.trail) trail.shift();
        }
        for (const item of trail) item.age += dt;
        for (let i = trail.length - 1; i >= 0; i--) if (trail[i].age > 0.35) trail.splice(i, 1);
        trail.forEach((item, index) => {
          const fade = (1 - item.age / 0.35) * (0.18 + index / Math.max(trail.length, 1) * 0.2);
          drawFrame(item.state, item.x, item.y, fade, 0.92);
        });
        for (const particle of particles) {
          particle.age += dt;
          particle.x += particle.vx * dt;
          particle.y += particle.vy * dt;
          particle.vy += 80 * dt;
          particle.rot += dt * 6;
        }
        for (let i = particles.length - 1; i >= 0; i--) if (particles[i].age >= particles[i].life) particles.splice(i, 1);
        const spark = sparkle.current;
        if (spark) {
          for (const particle of particles) {
            const fade = 1 - particle.age / particle.life;
            ctx.save();
            ctx.globalAlpha = fade;
            ctx.translate(particle.x, particle.y);
            ctx.rotate(particle.rot);
            const size = 24 * particle.scale;
            ctx.drawImage(spark, -size / 2, -size / 2, size, size);
            ctx.restore();
          }
        }
        if (cfg.echo) drawFrame(state, follow.x, follow.y, 0.55);
      }
      frameCount++;
      if (time - frameSample > 500) {
        lastFps = Math.round((frameCount * 1000) / Math.max(time - frameSample, 1));
        frameSample = time;
        frameCount = 0;
        setFps(lastFps);
        setParticleCount(particles.length);
      }
      if (pointer.inside && !document.hidden && active) raf = requestAnimationFrame(render);
    };

    const start = () => { if (!raf && active && !document.hidden) raf = requestAnimationFrame(render); };

    const onMove = (event: PointerEvent) => {
      const bounds = stage.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      const moved = Math.hypot(x - pointer.x, y - pointer.y);
      pointer.x = x;
      pointer.y = y;
      pointer.inside = true;
      lastTarget = event.target;
      applyCursor(resolveState(event.target));
      if (moved > 2 && settingsRef.current.density > 0 && !settingsRef.current.reduce) {
        const n = Math.round((settingsRef.current.density / 100) * (performance.now() - lastMoveAt > 80 ? 3 : 1));
        if (n > 0) spawnBurst(x, y, n);
      }
      start();
    };
    const onEnter = (event: PointerEvent) => { pointer.inside = true; follow.x = event.clientX - stage.getBoundingClientRect().left; follow.y = event.clientY - stage.getBoundingClientRect().top; onMove(event); };
    const onLeave = () => { pointer.inside = false; clear(); };
    const onClick = (event: PointerEvent) => {
      const bounds = stage.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      spawnBurst(x, y, 14);
      const mark = hitRef.current;
      if (mark) {
        mark.style.left = `${x}px`;
        mark.style.top = `${y}px`;
        mark.dataset.on = 'true';
        window.setTimeout(() => { mark.dataset.on = 'false'; }, 350);
      }
      setClicks((count) => count + 1);
      start();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerenter', onEnter);
    stage.addEventListener('pointerleave', onLeave);
    stage.addEventListener('pointerdown', onClick);
    applyCursor('default');
    const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; clear(); } else if (pointer.inside) start(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerenter', onEnter);
      stage.removeEventListener('pointerleave', onLeave);
      stage.removeEventListener('pointerdown', onClick);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [active]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const cfg = settings;
    const pack = frames;
    for (const kind of ['default', 'pointer', 'wait'] as const) {
      if (cfg.systemCursor) {
        stage.style.setProperty(`--cursor-${kind}`, kind === 'default' ? 'auto' : kind);
      } else {
        const frame = pack[kind];
        const x = Math.max(0, Math.min(frame.width - 1, Math.round(frame.hotspotX)));
        const y = Math.max(0, Math.min(frame.height - 1, Math.round(frame.hotspotY)));
        const fallback = kind === 'pointer' ? 'pointer' : kind === 'wait' ? 'wait' : 'auto';
        stage.style.setProperty(`--cursor-${kind}`, `url("${frame.url}") ${x} ${y}, ${fallback}`);
      }
    }
  }, [settings.systemCursor, frames]);

  const patch = (update: Partial<Settings>) => {
    setPreset('custom');
    setSettings((current) => ({ ...current, ...update }));
  };

  const simulateWait = () => {
    setBusy(true);
    window.setTimeout(() => setBusy(false), 1400);
  };

  const state: CursorKind = force === 'auto' ? actual : force;
  const frame = frames[state];

  return (
    <div className="cursor-motion">
      <div className="cursor-motion-controls">
        <div className="cursor-motion-states" role="group" aria-label="指針狀態">
          {(['auto', 'default', 'pointer', 'wait'] as const).map((value, index) => (
            <button type="button" key={value} aria-pressed={force === value} onClick={() => setForce(value)}>{['自動', '箭頭', '指向', '等待'][index]}</button>
          ))}
        </div>
        <div className="cursor-motion-presets" role="group" aria-label="動效預設">
          {([['minimal', '克制'], ['balanced', '絲滑'], ['cinematic', '演出']] as const).map(([id, label]) => (
            <button type="button" key={id} aria-pressed={preset === id} onClick={() => { setPreset(id); setSettings((current) => ({ ...current, ...PRESETS[id] })); }}>{label}</button>
          ))}
        </div>
        <label>跟隨柔度 {settings.follow}ms<input type="range" min={40} max={240} value={settings.follow} onChange={(event) => patch({ follow: Number(event.target.value) })} /></label>
        <label>尾跡密度 {settings.trail}<input type="range" min={0} max={28} value={settings.trail} onChange={(event) => patch({ trail: Number(event.target.value) })} /></label>
        <label>粒子強度 {settings.density}%<input type="range" min={0} max={100} value={settings.density} onChange={(event) => patch({ density: Number(event.target.value) })} /></label>
        <label className="cursor-cutter-check"><input type="checkbox" checked={settings.echo} onChange={(event) => patch({ echo: event.target.checked })} />殘影跟隨</label>
        <label className="cursor-cutter-check"><input type="checkbox" checked={settings.burst} onChange={(event) => patch({ burst: event.target.checked })} />粒子爆發</label>
        <label className="cursor-cutter-check"><input type="checkbox" checked={settings.reduce} onChange={(event) => patch({ reduce: event.target.checked })} />降低動效</label>
        <label className="cursor-cutter-check"><input type="checkbox" checked={settings.systemCursor} onChange={(event) => patch({ systemCursor: event.target.checked })} />系統指針</label>
        <p className="cursor-motion-meta">{settings.reduce ? 'Reduced motion' : 'Motion ready'} · FPS {fps || '—'} · 粒子 {particleCount}</p>
      </div>
      <div ref={stageRef} className="cursor-motion-stage" data-force={force === 'auto' ? '' : force} data-busy={busy ? 'true' : 'false'} data-rune-cursor="native">
        <canvas ref={canvasRef} className="cursor-motion-canvas" aria-hidden="true" />
        <span ref={hitRef} className="cursor-motion-hit" />
        <div className="cursor-motion-copy">
          <p className="cursor-motion-kicker">移動指針，預覽跟隨與粒子。實際點擊由 CSS 指針負責。</p>
          <p className="cursor-motion-title">每一次移動，都帶著一點餘韻。</p>
          <div className="cursor-motion-actions">
            <button type="button" onClick={(event) => {
              const stage = stageRef.current;
              if (!stage) return;
              const bounds = stage.getBoundingClientRect();
              const box = (event.currentTarget as HTMLButtonElement).getBoundingClientRect();
              stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true }));
              void bounds;
            }}>觸發能量爆發</button>
            <button type="button" data-motion="wait" onClick={simulateWait}>{busy ? '載入中…' : '模擬 1.4 秒載入'}</button>
          </div>
          <p className="cursor-motion-current">{NAMES[state]} · {frame.width}×{frame.height} · Hotspot {frame.hotspotX}, {frame.hotspotY}</p>
          <button type="button" className="cursor-motion-target" aria-label="點擊命中測試區">點擊命中測試區 · {clicks}</button>
          <label className="cursor-motion-text">這裡仍是原生 I-beam 文字光標<input type="text" placeholder="輸入文字以測試 I-beam" /></label>
        </div>
        <img className="cursor-motion-hero" src={frame.url || defaultCursor} alt="" />
      </div>
    </div>
  );
}
