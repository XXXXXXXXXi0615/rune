import './RuneBootAwakening.css';

// Moonfall boot scene (v1). Runs before React, draws into the existing
// [data-rune-boot-canvas], and keeps the fallback and stop/dispose contract.
const STAGE_WIDTH = 941;
const STAGE_HEIGHT = 1672;
const WATERLINE_Y = 1306;
const CENTER_X = 470;

// Character box from the Moonfall layout: bottom on the waterline, 59% stage height.
const ACTOR_HEIGHT = 986;
const ACTOR_WIDTH = ACTOR_HEIGHT * 1175 / 1338;
const ACTOR_TOP = WATERLINE_Y + 1 - ACTOR_HEIGHT;
const ACTOR_ORIGIN_Y = ACTOR_TOP + ACTOR_HEIGHT * 0.52;
const VH = STAGE_HEIGHT / 100;

const FALL_DELAY_MS = 550;
const FALL_DURATION_MS = 4350;
const WATER_AT_MS = 3850;
const IDLE_AT_MS = 4950;
const REFLECTION_AT_MS = 5050;
const SIGNATURE_AT_MS = 2850;
const TITLE_AT_MS = 3850;
const SETTLE_START_MS = 8000;
const ANIMATION_END_MS = 9200;
// Boot hold: the splash may wait for the landing (fall settles + first ripple),
// but never longer than LANDING_HOLD_CAP_MS after the splash script starts.
const LANDED_AT_MS = FALL_DELAY_MS + FALL_DURATION_MS + 100;
const LANDING_HOLD_CAP_MS = 5500;

const BACKGROUND_SRC = '/branding/rune/boot/rune-boot-moonfall-background.webp';
const ACTOR_SRC = '/branding/rune/boot/rune-boot-falling-character.webp';
const ACTOR_FALLBACK_SRC = '/branding/rune/boot/rune-boot-falling-character.png';

type Stroke = { element: SVGPathElement; path: Path2D; length: number };
type SignatureStar = { path: Path2D; alpha: number };
type Keyframe = { at: number; y: number; rotate: number; scale: number };

export type RuneBootAwakeningController = {
  stop: () => void;
  dispose: () => void;
  /** Resolves once Rune has landed, or immediately when there is nothing to wait for
   * (reduced motion, asset fallback, hidden page, stopped/disposed), or at the hold cap. */
  whenLanded: () => Promise<void>;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;
const easeOutCubic = (value: number) => 1 - Math.pow(1 - clamp(value), 3);
const easeInOut = (value: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(value));
const wave = (time: number, period: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / period);

function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const axis = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let low = 0;
    let high = 1;
    for (let step = 0; step < 18; step += 1) {
      const mid = (low + high) / 2;
      if (axis(mid, x1, x2) < x) low = mid;
      else high = mid;
    }
    return axis((low + high) / 2, y1, y2);
  };
}

const moonfallEase = cubicBezier(0.18, 0.68, 0.2, 1);
const rippleEase = cubicBezier(0.12, 0.48, 0.22, 1);

const FALL_KEYFRAMES: Keyframe[] = [
  { at: 0, y: -132 * VH, rotate: 11, scale: 0.82 },
  { at: 0.62, y: -3 * VH, rotate: -2, scale: 1.015 },
  { at: 0.76, y: 1.4 * VH, rotate: 1, scale: 0.99 },
  { at: 0.88, y: -0.7 * VH, rotate: -0.7, scale: 1.005 },
  { at: 1, y: 0, rotate: 0, scale: 1 },
];

// [x%, y%, size(css px), opacity, duration(s), delay(s)] from the Moonfall reference.
const STARS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [8, 7, 2, 0.8, 4.3, 0.2], [15, 14, 1.5, 0.6, 3.8, 1.1], [87, 8, 2, 0.85, 5.1, 0.6], [92, 23, 1.5, 0.65, 4.6, 1.5],
  [11, 28, 1.7, 0.72, 5.4, 0.3], [23, 36, 1.3, 0.65, 4.1, 1.8], [78, 31, 1.8, 0.82, 5.7, 0.9], [90, 42, 2, 0.7, 4.8, 0.4],
  [7, 50, 1.4, 0.6, 4.4, 1.2], [18, 60, 1.8, 0.75, 5.2, 0.7], [83, 57, 1.5, 0.65, 4.2, 2], [95, 66, 1.7, 0.7, 5.8, 0.5],
  [12, 71, 2, 0.7, 4.9, 1.4], [29, 83, 1.2, 0.55, 4.3, 0.1], [74, 87, 1.7, 0.66, 5.3, 1.7], [89, 94, 2, 0.7, 4.7, 0.6],
];

const RIPPLES: ReadonlyArray<readonly [number, number, number]> = [
  [0.34, 0.14, 0], [0.48, 0.2, 720], [0.63, 0.25, 1420], [0.77, 0.3, 2080],
];

function fallPose(time: number) {
  const progress = clamp((time - FALL_DELAY_MS) / FALL_DURATION_MS);
  let index = 0;
  while (index < FALL_KEYFRAMES.length - 2 && progress > FALL_KEYFRAMES[index + 1].at) index += 1;
  const from = FALL_KEYFRAMES[index];
  const to = FALL_KEYFRAMES[index + 1];
  const local = moonfallEase(clamp((progress - from.at) / (to.at - from.at)));
  const opacity = progress <= 0 ? 0 : moonfallEase(clamp(progress / 0.12));
  return {
    y: lerp(from.y, to.y, local),
    rotate: lerp(from.rotate, to.rotate, local),
    scale: lerp(from.scale, to.scale, local),
    opacity,
  };
}

function loadImage(source: string) {
  const image = new Image();
  image.decoding = 'async';
  image.src = source;
  return new Promise<HTMLImageElement>((resolve, reject) => {
    if (image.complete && image.naturalWidth > 0) {
      resolve(image);
      return;
    }
    image.addEventListener('load', () => resolve(image), { once: true });
    image.addEventListener('error', () => reject(new Error(`Boot asset failed: ${source}`)), { once: true });
  });
}

function createLayer(width: number, height: number) {
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  return { layer, context: layer.getContext('2d') };
}

// Built once from the loaded character: flipped, faded toward the bottom.
function buildReflection(actor: HTMLImageElement) {
  const width = Math.round(STAGE_WIDTH * 1.06 / 2);
  const height = Math.round(width * 1338 / 1175);
  const visible = Math.ceil((STAGE_HEIGHT - WATERLINE_Y) / 2);
  const { layer, context } = createLayer(width, visible);
  if (!context) return null;
  context.save();
  context.translate(0, height);
  context.scale(1, -1);
  context.drawImage(actor, 0, 0, width, height);
  context.restore();
  context.globalCompositeOperation = 'destination-in';
  const mask = context.createLinearGradient(0, 0, 0, visible);
  mask.addColorStop(0, 'rgba(0,0,0,0.62)');
  mask.addColorStop(0.48, 'rgba(0,0,0,0.12)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = mask;
  context.fillRect(0, 0, width, visible);
  return layer;
}

function buildStarSprite() {
  const size = 64;
  const { layer, context } = createLayer(size, size);
  if (!context) return null;
  const middle = size / 2;
  const glow = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
  glow.addColorStop(0, 'rgba(239,247,255,1)');
  glow.addColorStop(0.09, 'rgba(239,247,255,1)');
  glow.addColorStop(0.2, 'rgba(190,218,255,0.55)');
  glow.addColorStop(0.5, 'rgba(127,171,255,0.16)');
  glow.addColorStop(1, 'rgba(127,171,255,0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, size, size);
  const flare = context.createLinearGradient(0, 0, 0, size);
  flare.addColorStop(0, 'rgba(221,239,255,0)');
  flare.addColorStop(0.5, 'rgba(221,239,255,0.5)');
  flare.addColorStop(1, 'rgba(221,239,255,0)');
  context.fillStyle = flare;
  context.fillRect(middle - 0.5, 0, 1, size);
  const flareX = context.createLinearGradient(0, 0, size, 0);
  flareX.addColorStop(0, 'rgba(221,239,255,0)');
  flareX.addColorStop(0.5, 'rgba(221,239,255,0.5)');
  flareX.addColorStop(1, 'rgba(221,239,255,0)');
  context.fillStyle = flareX;
  context.fillRect(0, middle - 0.5, size, 1);
  return layer;
}

function createTitle(splash: HTMLElement) {
  const title = document.createElement('div');
  title.className = 'rune-boot-moonfall-title';
  title.setAttribute('aria-hidden', 'true');
  const label = document.createElement('div');
  label.className = 'rune-boot-moonfall-title__label';
  label.textContent = 'AWAKENING...';
  const mark = document.createElement('div');
  mark.className = 'rune-boot-moonfall-title__mark';
  const crescent = document.createElement('span');
  crescent.className = 'rune-boot-moonfall-title__crescent';
  mark.append(crescent);
  title.append(label, mark);
  splash.append(title);
  return title;
}

export function createRuneBootAwakening(
  splash: HTMLElement | null,
): RuneBootAwakeningController | null {
  const canvas = splash?.querySelector<HTMLCanvasElement>('[data-rune-boot-canvas]');
  const signature = splash?.querySelector<SVGSVGElement>('[data-rune-boot-signature]');
  const context = canvas?.getContext('2d', { alpha: false });
  if (!splash || !canvas || !signature || !context) return null;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const strokeDelays = [0, 480, 700, 940, 1540, 1820, 1820];
  const strokeDurations = [480, 220, 240, 600, 280, 220, 220];
  const strokes: Stroke[] = Array.from(signature.querySelectorAll<SVGPathElement>('.ink')).map((element) => ({
    element,
    path: new Path2D(element.getAttribute('d') ?? ''),
    length: element.getTotalLength(),
  }));
  const signatureStars: SignatureStar[] = Array.from(
    signature.querySelectorAll<SVGGraphicsElement>('.signature-stars > *'),
  ).map((element) => {
    const path = new Path2D(element.getAttribute('d') ?? '');
    if (element instanceof SVGCircleElement) {
      path.arc(
        Number(element.getAttribute('cx')),
        Number(element.getAttribute('cy')),
        Number(element.getAttribute('r')),
        0,
        Math.PI * 2,
      );
    }
    return { path, alpha: Number(element.getAttribute('opacity') ?? 1) };
  });

  let background: HTMLImageElement | null = null;
  let actor: HTMLImageElement | null = null;
  let reflection: HTMLCanvasElement | null = null;
  let starSprite: HTMLCanvasElement | null = null;
  let title: HTMLElement | null = null;
  let frame = 0;
  let stopped = false;
  let disposed = false;
  let startedAt = performance.now();
  let pausedAt: number | null = null;
  let lastTime = 0;
  let releaseLanding: (() => void) | null = null;
  const landed = new Promise<void>((resolve) => { releaseLanding = resolve; });
  const landingCap = window.setTimeout(() => releaseHold(), LANDING_HOLD_CAP_MS);
  function releaseHold() {
    window.clearTimeout(landingCap);
    releaseLanding?.();
    releaseLanding = null;
  }
  // Automated browsers (Playwright/WebDriver) skip the hold so existing e2e waits keep
  // their timing; a test can opt back in with window.__RUNE_BOOT_HOLD__ = true.
  const automatedWithoutHold = navigator.webdriver === true
    && (window as typeof window & { __RUNE_BOOT_HOLD__?: boolean }).__RUNE_BOOT_HOLD__ !== true;
  if (reducedMotion.matches || document.visibilityState === 'hidden' || automatedWithoutHold) releaseHold();

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  };

  const setTitleVisible = (visible: boolean) => {
    splash.classList.toggle('rune-boot-awakening--title', visible);
  };

  const settleCss = () => splash.classList.add('rune-boot-awakening--settled');

  const drawSignature = (time: number) => {
    if (time <= 0) return;
    context.save();
    context.translate(250, 1318);
    context.scale(0.5, 0.5);
    context.translate(0, 9);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#d5e6ff';
    context.fillStyle = '#d5e6ff';
    context.shadowColor = 'rgba(179,211,255,0.55)';
    context.shadowBlur = 14;
    strokes.forEach(({ element, path, length }, index) => {
      const progress = clamp((time - strokeDelays[index]) / strokeDurations[index]);
      if (progress <= 0) return;
      context.lineWidth = Number(element.getAttribute('stroke-width'));
      context.globalAlpha = Number(element.getAttribute('opacity') ?? 1);
      context.setLineDash([length, length]);
      context.lineDashOffset = length * (1 - progress);
      context.stroke(path);
    });
    context.setLineDash([]);
    const starProgress = clamp((time - 1960) / 240);
    signatureStars.forEach((star) => {
      context.globalAlpha = starProgress * star.alpha;
      context.fill(star.path);
    });
    context.restore();
  };

  const drawEllipseGlow = (
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    stops: Array<[number, string]>,
    alpha: number,
  ) => {
    if (alpha <= 0) return;
    context.save();
    context.globalAlpha = alpha;
    context.translate(x, y);
    context.scale(1, radiusY / radiusX);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radiusX);
    stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
    context.fillStyle = gradient;
    context.fillRect(-radiusX, -radiusX, radiusX * 2, radiusX * 2);
    context.restore();
  };

  const draw = (rawTime: number) => {
    if (!background || !actor || disposed) return;
    resize();
    const time = reducedMotion.matches ? ANIMATION_END_MS : Math.min(rawTime, ANIMATION_END_MS);
    lastTime = time;
    const cssWidth = canvas.clientWidth || 1;
    const cssHeight = canvas.clientHeight || 1;
    const pixelRatio = canvas.width / cssWidth;
    // Height-fit portrait stage (like the Moonfall reference); phones crop the sides.
    const scale = cssHeight / STAGE_HEIGHT;
    const offsetX = (cssWidth - STAGE_WIDTH * scale) / 2;
    const cssPx = 1 / scale;
    const settle = easeInOut((time - SETTLE_START_MS) / (ANIMATION_END_MS - SETTLE_START_MS));
    const live = 1 - settle;

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#050b20';
    context.fillRect(0, 0, cssWidth, cssHeight);
    if (offsetX > 0) {
      // Desktop side fill: dimmed cover copy of the background.
      const coverScale = Math.max(cssWidth / STAGE_WIDTH, cssHeight / STAGE_HEIGHT);
      context.globalAlpha = 0.34;
      context.drawImage(
        background,
        (cssWidth - STAGE_WIDTH * coverScale) / 2,
        (cssHeight - STAGE_HEIGHT * coverScale) / 2,
        STAGE_WIDTH * coverScale,
        STAGE_HEIGHT * coverScale,
      );
      context.globalAlpha = 1;
    }

    context.setTransform(pixelRatio * scale, 0, 0, pixelRatio * scale, pixelRatio * offsetX, 0);
    context.save();
    context.beginPath();
    context.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    context.clip();

    // Breathing background (15 s alternate, scale 1.025 -> 1.065, frozen after settle).
    const breathe = easeInOut(time / 15000);
    const bgScale = lerp(1.025, 1.065, breathe);
    const illuminated = easeOutCubic(time / 700);
    context.globalAlpha = 0.5 + 0.5 * illuminated;
    context.drawImage(
      background,
      CENTER_X - (STAGE_WIDTH * bgScale) / 2,
      STAGE_HEIGHT / 2 - (STAGE_HEIGHT * bgScale) / 2,
      STAGE_WIDTH * bgScale,
      STAGE_HEIGHT * bgScale,
    );
    context.globalAlpha = 1;
    const dim = lerp(0.07, 0, breathe);
    if (dim > 0) {
      context.fillStyle = `rgba(2,6,20,${dim})`;
      context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    // Moon halo pulse (5.5 s).
    const haloPhase = wave(time, 5500);
    const haloOpacity = lerp(0.58, 1, lerp(haloPhase, 0.5, settle));
    const haloScale = lerp(0.94, 1.06, lerp(haloPhase, 0.5, settle));
    context.globalCompositeOperation = 'screen';
    drawEllipseGlow(CENTER_X, 264, 414 * haloScale * 1.08, 414 * haloScale * 1.08, [
      [0, 'rgba(183,208,255,0.14)'],
      [0.4, 'rgba(119,155,255,0.065)'],
      [0.7, 'rgba(119,155,255,0)'],
    ], haloOpacity * illuminated);
    context.globalCompositeOperation = 'source-over';

    // Atmosphere: soft bottom shade and vignette.
    const shade = context.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    shade.addColorStop(0, 'rgba(2,7,24,0.04)');
    shade.addColorStop(0.32, 'rgba(2,7,24,0)');
    shade.addColorStop(0.6, 'rgba(3,9,28,0.03)');
    shade.addColorStop(1, 'rgba(3,9,24,0.28)');
    context.fillStyle = shade;
    context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    drawEllipseGlow(CENTER_X, STAGE_HEIGHT * 0.43, STAGE_HEIGHT * 0.62, STAGE_HEIGHT * 0.62, [
      [0, 'rgba(1,5,20,0)'],
      [0.34, 'rgba(1,5,20,0)'],
      [1, 'rgba(1,5,20,0.23)'],
    ], 1);

    // Twinkling stars.
    if (starSprite) {
      STARS.forEach(([x, y, size, opacity, duration, delay]) => {
        const local = Math.max(0, time / 1000 - delay);
        const cycle = (local % (duration * 2)) / duration;
        const raw = local <= 0 ? 0 : easeInOut(cycle <= 1 ? cycle : 2 - cycle);
        const phase = lerp(raw, 0.6, settle);
        const alpha = opacity * lerp(0.38, 1, phase) * illuminated;
        const spriteSize = size * 7 * lerp(0.65, 1.35, phase) * cssPx;
        context.globalAlpha = alpha;
        context.drawImage(
          starSprite!,
          (x / 100) * STAGE_WIDTH - spriteSize / 2,
          (y / 100) * STAGE_HEIGHT - spriteSize / 2,
          spriteSize,
          spriteSize,
        );
      });
      context.globalAlpha = 1;
    }

    // Reflection: the loaded character, flipped once, fading in after landing.
    const reflectionAlpha = 0.72 * easeInOut((time - REFLECTION_AT_MS) / 1800);
    if (reflection && reflectionAlpha > 0) {
      const width = STAGE_WIDTH * 1.06;
      context.globalCompositeOperation = 'screen';
      context.globalAlpha = reflectionAlpha;
      context.drawImage(reflection, CENTER_X - width / 2, WATERLINE_Y, width, STAGE_HEIGHT - WATERLINE_Y);
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
    }

    // Water sheen (4 s breathe).
    const waterIn = easeOutCubic((time - WATER_AT_MS) / 1100);
    if (waterIn > 0) {
      const sheenOpacity = lerp(0.16, 0.75, lerp(wave(time - WATER_AT_MS, 4000), 0, settle)) * waterIn;
      const sheenTop = WATERLINE_Y - STAGE_HEIGHT * 0.012;
      const sheenHeight = STAGE_HEIGHT * 0.05;
      const sheen = context.createLinearGradient(0, sheenTop, 0, sheenTop + sheenHeight);
      sheen.addColorStop(0, 'rgba(161,202,255,0)');
      sheen.addColorStop(0.5, `rgba(161,202,255,${0.09 * sheenOpacity})`);
      sheen.addColorStop(1, 'rgba(161,202,255,0)');
      context.fillStyle = sheen;
      context.fillRect(0, sheenTop, STAGE_WIDTH, sheenHeight);
    }

    // Character: Moonfall keyframes, then a gentle hover that eases to rest.
    const pose = fallPose(time);
    const hoverPhase = time > IDLE_AT_MS ? wave(time - IDLE_AT_MS, 5200) * live : 0;
    context.save();
    context.globalAlpha = pose.opacity;
    context.translate(CENTER_X, ACTOR_ORIGIN_Y + pose.y - 0.8 * VH * hoverPhase);
    context.rotate(((pose.rotate + 0.25 * hoverPhase) * Math.PI) / 180);
    context.scale(pose.scale, pose.scale);
    context.drawImage(actor, -ACTOR_WIDTH / 2, ACTOR_TOP - ACTOR_ORIGIN_Y, ACTOR_WIDTH, ACTOR_HEIGHT);
    context.restore();

    // Water effects: impact glow, four ripples, waterline glimmer.
    if (waterIn > 0) {
      const effectsHeight = STAGE_HEIGHT * 0.18;
      const glowPhase = lerp(wave(time - WATER_AT_MS, 4600), 0, settle);
      const glowScale = lerp(0.8, 1.08, glowPhase);
      context.globalCompositeOperation = 'screen';
      drawEllipseGlow(CENTER_X, WATERLINE_Y, STAGE_WIDTH * 0.38 * glowScale, effectsHeight * 0.19 * glowScale, [
        [0, 'rgba(239,249,255,0.68)'],
        [0.2, 'rgba(130,183,255,0.26)'],
        [0.48, 'rgba(64,128,255,0.08)'],
        [0.72, 'rgba(64,128,255,0)'],
      ], lerp(0.36, 0.85, glowPhase) * waterIn);
      context.globalCompositeOperation = 'source-over';

      RIPPLES.forEach(([widthRatio, heightRatio, delay]) => {
        const local = time - WATER_AT_MS - delay;
        if (local <= 0) return;
        const progress = (local % 4800) / 4800;
        const eased = rippleEase(progress);
        const opacity = progress < 0.12
          ? lerp(0, 0.72, rippleEase(progress / 0.12))
          : progress < 0.68
            ? lerp(0.72, 0.22, rippleEase((progress - 0.12) / 0.56))
            : lerp(0.22, 0, rippleEase((progress - 0.68) / 0.32));
        const alpha = opacity * waterIn * live;
        if (alpha <= 0.002) return;
        const radiusX = (STAGE_WIDTH * widthRatio * lerp(0.1, 2.85, eased)) / 2;
        const radiusY = (effectsHeight * heightRatio * lerp(0.12, 2.35, eased)) / 2;
        context.beginPath();
        context.ellipse(CENTER_X, WATERLINE_Y, radiusX, radiusY, 0, 0, Math.PI * 2);
        context.strokeStyle = `rgba(139,190,255,${0.33 * alpha})`;
        context.lineWidth = 6 * cssPx;
        context.stroke();
        context.strokeStyle = `rgba(215,238,255,${0.78 * alpha})`;
        context.lineWidth = 1.1 * cssPx;
        context.stroke();
      });

      const flashLocal = time - WATER_AT_MS - 1200;
      let flash = 0.12;
      if (flashLocal > 0) {
        const p = (flashLocal % 5000) / 5000;
        const raw = p < 0.45 ? lerp(0.12, 0.8, easeInOut(p / 0.45))
          : p < 0.65 ? lerp(0.8, 0.28, easeInOut((p - 0.45) / 0.2))
            : lerp(0.28, 0.12, easeInOut((p - 0.65) / 0.35));
        flash = lerp(raw, 0.12, settle);
      }
      const lineWidth = STAGE_WIDTH * 0.92;
      const line = context.createLinearGradient(CENTER_X - lineWidth / 2, 0, CENTER_X + lineWidth / 2, 0);
      line.addColorStop(0, 'rgba(205,231,255,0)');
      line.addColorStop(0.5, `rgba(205,231,255,${0.75 * flash * waterIn})`);
      line.addColorStop(1, 'rgba(205,231,255,0)');
      context.fillStyle = line;
      context.fillRect(CENTER_X - lineWidth / 2, WATERLINE_Y - 0.6 * cssPx, lineWidth, 1.2 * cssPx);
      drawEllipseGlow(CENTER_X, WATERLINE_Y, lineWidth / 2, 7 * cssPx, [
        [0, 'rgba(160,204,255,0.38)'],
        [1, 'rgba(160,204,255,0)'],
      ], flash * waterIn);
    }

    drawSignature(time - SIGNATURE_AT_MS);
    if (offsetX > 0) {
      // Desktop: soften the portrait stage edges into the dimmed side fill.
      const edge = 90;
      const left = context.createLinearGradient(0, 0, edge, 0);
      left.addColorStop(0, 'rgba(5,11,32,0.6)');
      left.addColorStop(1, 'rgba(5,11,32,0)');
      context.fillStyle = left;
      context.fillRect(0, 0, edge, STAGE_HEIGHT);
      const right = context.createLinearGradient(STAGE_WIDTH, 0, STAGE_WIDTH - edge, 0);
      right.addColorStop(0, 'rgba(5,11,32,0.6)');
      right.addColorStop(1, 'rgba(5,11,32,0)');
      context.fillStyle = right;
      context.fillRect(STAGE_WIDTH - edge, 0, edge, STAGE_HEIGHT);
    }
    context.restore();

    setTitleVisible(time >= TITLE_AT_MS);
  };

  const halt = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };

  const tick = (now: number) => {
    if (stopped || disposed || pausedAt !== null) return;
    const elapsed = now - startedAt;
    draw(elapsed);
    if (elapsed >= LANDED_AT_MS) releaseHold();
    if (!reducedMotion.matches && elapsed < ANIMATION_END_MS) {
      frame = requestAnimationFrame(tick);
    } else {
      halt();
      settleCss();
    }
  };

  const start = () => {
    if (stopped || disposed || !background || !actor) return;
    halt();
    if (reducedMotion.matches || document.visibilityState === 'hidden') {
      draw(reducedMotion.matches ? ANIMATION_END_MS : 0);
      if (reducedMotion.matches) {
        settleCss();
      } else {
        pausedAt = performance.now();
        splash.classList.add('rune-boot-awakening--paused');
      }
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') releaseHold();
    if (stopped || disposed || !background || !actor || reducedMotion.matches) return;
    if (document.visibilityState === 'hidden') {
      releaseHold();
      if (pausedAt === null) pausedAt = performance.now();
      halt();
      splash.classList.add('rune-boot-awakening--paused');
    } else if (pausedAt !== null) {
      startedAt += performance.now() - pausedAt;
      pausedAt = null;
      splash.classList.remove('rune-boot-awakening--paused');
      if (lastTime < ANIMATION_END_MS) start();
    }
  };

  const restartForMotionPreference = () => {
    if (reducedMotion.matches) releaseHold();
    if (stopped || disposed) return;
    splash.classList.remove('rune-boot-awakening--settled');
    startedAt = performance.now();
    pausedAt = null;
    start();
  };

  const observer = new ResizeObserver(() => draw(lastTime));
  observer.observe(canvas);
  reducedMotion.addEventListener('change', restartForMotionPreference);
  document.addEventListener('visibilitychange', onVisibility);

  const actorRequest = loadImage(ACTOR_SRC).catch(() => {
    if (disposed) throw new Error('Boot disposed');
    return loadImage(ACTOR_FALLBACK_SRC);
  });

  void Promise.all([loadImage(BACKGROUND_SRC), actorRequest]).then(([loadedBackground, loadedActor]) => {
    if (disposed) return;
    background = loadedBackground;
    actor = loadedActor;
    reflection = buildReflection(loadedActor);
    starSprite = buildStarSprite();
    title = createTitle(splash);
    splash.classList.add('rune-boot-awakening--ready');
    if (reducedMotion.matches) splash.classList.add('rune-boot-awakening--reduced');
    startedAt = performance.now();
    start();
  }).catch((error: unknown) => {
    if (disposed) {
      releaseHold();
      return;
    }
    console.warn('[rune] Falling into Moonlight unavailable; using Boot Logo fallback', error);
    splash.classList.add('rune-boot-awakening--fallback');
    releaseHold();
  });

  return {
    whenLanded: () => landed,
    stop: () => {
      releaseHold();
      stopped = true;
      halt();
      settleCss();
    },
    dispose: () => {
      releaseHold();
      disposed = true;
      stopped = true;
      halt();
      observer.disconnect();
      reducedMotion.removeEventListener('change', restartForMotionPreference);
      document.removeEventListener('visibilitychange', onVisibility);
      title?.remove();
      title = null;
      reflection = null;
      starSprite = null;
    },
  };
}
