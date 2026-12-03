import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  MOONLIT_ROOM,
  MOONLIT_ROOM_ASPECT,
  MOONLIT_ROOM_FLOORS,
  MOONLIT_ROOM_RUNE,
  ROOM_LINES,
  ROOM_MIN_HIT_PX,
  clampRoomCamera,
  findRoomHotspot,
  focusHotspotCamera,
  focusRoomCamera,
  furnitureLinePool,
  isStairHotspot,
  panRoomCamera,
  pickRoomLine,
  roomBaseScale,
  roomDaySeed,
  roomLinePool,
  roomMaxScale,
  roomMinScale,
  roomPanStep,
  runeHitSize,
  runeVisualSize,
  applyStageOverlayPadding,
  stageEventToRoom,
  zoomRoomCamera,
  type RoomCamera,
  type RoomDialogueAction,
  type RoomFloorId,
  type RoomHotspotId,
  type RoomViewport,
  type RuneMood,
} from '@/features/home/moonlitRoom';
import {
  ROOM_APPROACH_BY_FLOOR,
  ROOM_CELL,
  ROOM_GRID_COLS,
  ROOM_GRID_ROWS,
  ROOM_WALK_ARRIVE,
  ROOM_WALK_FPS,
  ROOM_WALK_FRAMES,
  ROOM_WALK_LINES,
  ROOM_WALK_SPEED,
  idleFrameForFacing,
  listRoomDebugCells,
  planRoomWalk,
  resolveRoomFacing,
  roomHotspotApproach,
  setRoomFloor,
  walkStepToward,
  type RoomPoint,
  type RoomRuneFacing,
} from '@/features/home/moonlitRoomPath';
import './MoonlitRoom.css';

const ASSET_BASE = `${import.meta.env.BASE_URL}assets/home/moonlit-room`;
/**
 * Owner-supplied "dazed pajamas" portrait (1199×1312, de-matted from a black
 * backdrop). `talking` and `headpat` still reuse this one asset and are reported
 * honestly via `data-portrait-asset`; no expression set exists yet.
 * `portrait/rune-neutral.png` is kept on disk as the v0.1.2 rollback asset.
 */
const PORTRAIT_DAZED = `${ASSET_BASE}/portrait/rune-dazed-pajamas.png`;
const ACTOR_BASE = `${import.meta.env.BASE_URL}assets/home/rune-world/actors/rune/v0.1`;
const RUNE_IDLE = `${ACTOR_BASE}/character-rune-idle-4dir.runtime.png`;
const RUNE_GESTURE = `${ACTOR_BASE}/character-rune-wave-down-6f.runtime.png`;
const RUNE_WALK: Record<RoomRuneFacing, string> = {
  down: `${ACTOR_BASE}/character-rune-walk-down-4f.runtime.png`,
  up: `${ACTOR_BASE}/character-rune-walk-up-4f.runtime.png`,
  left: `${ACTOR_BASE}/character-rune-walk-left-4f.runtime.png`,
  right: `${ACTOR_BASE}/character-rune-walk-right-4f.runtime.png`,
};
const GESTURE_FRAMES = 6;
const IDLE_FRAMES = 4;
const GESTURE_FRAME_MS = 90;
const DRAG_THRESHOLD = 8;
const EASE_MS = 280;
const MARKER_GO_MS = 1600;
const MARKER_DENIED_MS = 700;

interface DragSession { id: number; x: number; y: number; camera: RoomCamera }
interface WalkSession {
  path: RoomPoint[]
  seg: number
  traveled: number
  lastTs: number
  frameAcc: number
  onArrive: (() => void) | null
}

const canDebugHotspots = import.meta.env.DEV === true;

function initialDebugHotspots() {
  if (!canDebugHotspots || typeof window === 'undefined') return false;
  return /(?:^|[?&])moonlitRoomDebug=1(?:&|$)/.test(window.location.search);
}

function CloseGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M5.5 5.5 14.5 14.5M14.5 5.5 5.5 14.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ActionGlyph({ kind }: { kind: RoomDialogueAction }) {
  if (kind === 'chat') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5.5h12v7H9.5L6 15.5v-3H4Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>;
  if (kind === 'headpat') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 12.5c0-2 1.7-3.5 4-3.5s4 1.5 4 3.5M4.5 7.5 6 9M15.5 7.5 14 9M10 5.5v2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>;
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 12.5 10 5l6.5 7.5M6 11v5h8v-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function paintRune(element: HTMLButtonElement | null, x: number, y: number) {
  if (!element) return;
  element.style.left = `${x * 100}%`;
  element.style.top = `${y * 100}%`;
  element.dataset.runeX = x.toFixed(4);
  element.dataset.runeY = y.toFixed(4);
}

/**
 * Moonlit Room — Layout C, option C overlay, tap-to-walk v1.
 *
 * The stage uses the loft aspect, so the opening camera shows the whole room.
 * Dialogue, options and the bust sit below the scene. Floor taps pathfind on a
 * coarse grid and play the existing four-direction walk sheets. No new storage.
 */
export function MoonlitRoom() {
  const stageRef = useRef<HTMLDivElement>(null);
  const runeRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<DragSession | null>(null);
  const dragged = useRef(false);
  const skipFloorTap = useRef(false);
  const gestureTimer = useRef(0);
  const speakingTimer = useRef(0);
  const framedFor = useRef('');
  const headpatTimer = useRef(0);
  const easeTimer = useRef(0);
  const markerTimer = useRef(0);
  const walkRaf = useRef(0);
  const walkRef = useRef<WalkSession | null>(null);
  const posRef = useRef<RoomPoint>({ x: MOONLIT_ROOM_RUNE.x, y: MOONLIT_ROOM_RUNE.feetY });
  const facingRef = useRef<RoomRuneFacing>('down');
  const cameraRef = useRef<RoomCamera>({ scale: 0, x: 0, y: 0 });
  const [viewport, setViewport] = useState<RoomViewport>({ width: 0, height: 0 });
  const [camera, setCameraState] = useState<RoomCamera>({ scale: 0, x: 0, y: 0 });
  const [art, setArt] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [mood, setMood] = useState<RuneMood>('idle');
  const [gestureFrame, setGestureFrame] = useState(0);
  const [dialogue, setDialogue] = useState<string | null>(null);
  const [hintSeen, setHintSeen] = useState(false);
  const [lastLine, setLastLine] = useState('');
  const [turn, setTurn] = useState(0);
  const [activeHotspot, setActiveHotspot] = useState<RoomHotspotId | null>(null);
  const [debugHotspots, setDebugHotspots] = useState(initialDebugHotspots);
  const [runePos, setRunePos] = useState<RoomPoint>({ x: MOONLIT_ROOM_RUNE.x, y: MOONLIT_ROOM_RUNE.feetY });
  const [facing, setFacing] = useState<RoomRuneFacing>('down');
  const [motion, setMotion] = useState<'idle' | 'walking'>('idle');
  const [walkFrame, setWalkFrame] = useState(0);
  const [marker, setMarker] = useState<{ x: number; y: number; mode: 'go' | 'denied' } | null>(null);
  const [floor, setFloor] = useState<RoomFloorId>('ground');
  const floorConfig = MOONLIT_ROOM_FLOORS[floor];
  const hotspots = floorConfig.hotspots;

  // The walk grid is module-owned; switch it before the floor paints so a tap
  // on the new artwork resolves against the new layout.
  useLayoutEffect(() => { setRoomFloor(floor); }, [floor]);

  // Warm both bitmaps once so the floor swap does not re-download.
  useEffect(() => {
    for (const config of Object.values(MOONLIT_ROOM_FLOORS)) {
      const image = new Image();
      image.src = config.art;
    }
  }, []);

  const setCamera = useCallback((next: RoomCamera | ((current: RoomCamera) => RoomCamera)) => {
    setCameraState((current) => {
      const resolved = typeof next === 'function' ? next(current) : next;
      cameraRef.current = resolved;
      return resolved;
    });
  }, []);

  const cancelEase = useCallback(() => {
    if (easeTimer.current) {
      cancelAnimationFrame(easeTimer.current);
      easeTimer.current = 0;
    }
  }, []);

  const easeCameraTo = useCallback((target: RoomCamera, duration = EASE_MS) => {
    cancelEase();
    if (prefersReducedMotion() || duration <= 0) {
      setCamera(target);
      return;
    }
    const origin = cameraRef.current;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = t * (2 - t);
      setCamera({
        scale: origin.scale + (target.scale - origin.scale) * eased,
        x: origin.x + (target.x - origin.x) * eased,
        y: origin.y + (target.y - origin.y) * eased,
      });
      if (t < 1) easeTimer.current = requestAnimationFrame(tick);
      else easeTimer.current = 0;
    };
    easeTimer.current = requestAnimationFrame(tick);
  }, [cancelEase, setCamera]);

  const seed = useMemo(() => roomDaySeed(new Date()), []);

  const showMarker = useCallback((next: { x: number; y: number; mode: 'go' | 'denied' }) => {
    setMarker(next);
    window.clearTimeout(markerTimer.current);
    markerTimer.current = window.setTimeout(() => setMarker(null), next.mode === 'denied' ? MARKER_DENIED_MS : MARKER_GO_MS);
  }, []);

  const placeRune = useCallback((point: RoomPoint, nextFacing?: RoomRuneFacing) => {
    posRef.current = point;
    setRunePos(point);
    paintRune(runeRef.current, point.x, point.y);
    if (nextFacing) {
      facingRef.current = nextFacing;
      setFacing(nextFacing);
    }
  }, []);

  const stopWalk = useCallback((arrive = false) => {
    if (walkRaf.current) {
      cancelAnimationFrame(walkRaf.current);
      walkRaf.current = 0;
    }
    const session = walkRef.current;
    walkRef.current = null;
    setMotion('idle');
    setWalkFrame(0);
    if (arrive) session?.onArrive?.();
  }, []);

  const startWalk = useCallback((path: RoomPoint[], onArrive?: () => void) => {
    if (walkRaf.current) cancelAnimationFrame(walkRaf.current);
    walkRef.current = null;
    const start = path[0] ?? posRef.current;
    const end = path[path.length - 1] ?? start;
    const alreadyThere = Math.hypot(end.x - posRef.current.x, end.y - posRef.current.y) <= ROOM_WALK_ARRIVE;
    if (path.length <= 1 || alreadyThere) {
      placeRune(end);
      setMotion('idle');
      onArrive?.();
      return;
    }
    if (prefersReducedMotion()) {
      placeRune(end, resolveRoomFacing(end.x - start.x, end.y - start.y, facingRef.current));
      setMotion('idle');
      onArrive?.();
      return;
    }
    setMotion('walking');
    setWalkFrame(0);
    walkRef.current = { path, seg: 0, traveled: 0, lastTs: performance.now(), frameAcc: 0, onArrive: onArrive ?? null };
    const tick = (now: number) => {
      const session = walkRef.current;
      if (!session) return;
      const dt = Math.min(0.05, (now - session.lastTs) / 1000);
      session.lastTs = now;
      let budget = ROOM_WALK_SPEED * dt;
      while (budget > 0 && session.seg < session.path.length - 1) {
        const a = session.path[session.seg]!;
        const b = session.path[session.seg + 1]!;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length < 1e-6) {
          session.seg += 1;
          session.traveled = 0;
          continue;
        }
        const remain = length - session.traveled;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const nextFacing = resolveRoomFacing(dx, dy, facingRef.current);
        if (budget >= remain) {
          budget -= remain;
          session.seg += 1;
          session.traveled = 0;
          placeRune(b, nextFacing);
        } else {
          session.traveled += budget;
          budget = 0;
          const t = session.traveled / length;
          placeRune({ x: a.x + dx * t, y: a.y + dy * t }, nextFacing);
        }
      }
      session.frameAcc += dt;
      const frameDur = 1 / ROOM_WALK_FPS;
      if (session.frameAcc >= frameDur) {
        const steps = Math.floor(session.frameAcc / frameDur);
        session.frameAcc -= steps * frameDur;
        setWalkFrame((frame) => (frame + steps) % ROOM_WALK_FRAMES);
      }
      if (session.seg >= session.path.length - 1) {
        placeRune(session.path[session.path.length - 1]!);
        stopWalk(true);
        return;
      }
      walkRaf.current = requestAnimationFrame(tick);
    };
    walkRaf.current = requestAnimationFrame(tick);
  }, [placeRune, stopWalk]);

  useLayoutEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => {
      // Layout size, not the animated rect: the overlay scales in with a
      // transform, and a scaled measurement would freeze the camera.
      const width = element.offsetWidth || Math.round(element.getBoundingClientRect().width);
      const height = element.offsetHeight || Math.round(element.getBoundingClientRect().height);
      const next = { width, height };
      setViewport((previous) => previous.width === next.width && previous.height === next.height ? previous : next);
      const inner = element.closest('.map-overlay-inner');
      if (inner instanceof HTMLElement) applyStageOverlayPadding(inner);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // First frame: open at full-fit. Later resizes: keep the visitor's camera, re-clamped.
  useEffect(() => {
    if (!viewport.width || !viewport.height) return;
    const key = `${viewport.width}x${viewport.height}`;
    if (framedFor.current === key) {
      setCamera((current) => current.scale ? clampRoomCamera(current, viewport) : focusRoomCamera(viewport));
      return;
    }
    framedFor.current = key;
    setCamera(focusRoomCamera(viewport));
  }, [setCamera, viewport]);

  useLayoutEffect(() => {
    const inner = stageRef.current?.closest('.map-overlay-inner');
    if (inner instanceof HTMLElement) applyStageOverlayPadding(inner);
  }, [dialogue, art]);

  const playGesture = useCallback(() => {
    window.clearInterval(gestureTimer.current);
    window.clearTimeout(speakingTimer.current);
    setMood((current) => current === 'headpat' ? current : 'talking');
    setGestureFrame(0);
    if (prefersReducedMotion()) {
      speakingTimer.current = window.setTimeout(() => setMood((current) => current === 'headpat' ? current : 'idle'), 450);
      return;
    }
    let frame = 0;
    gestureTimer.current = window.setInterval(() => {
      frame += 1;
      if (frame >= GESTURE_FRAMES) {
        window.clearInterval(gestureTimer.current);
        setMood((current) => current === 'headpat' ? current : 'idle');
        setGestureFrame(GESTURE_FRAMES - 1);
        return;
      }
      setGestureFrame(frame);
    }, GESTURE_FRAME_MS);
  }, []);

  useEffect(() => () => {
    window.clearInterval(gestureTimer.current);
    window.clearTimeout(speakingTimer.current);
    window.clearTimeout(headpatTimer.current);
    window.clearTimeout(markerTimer.current);
    if (easeTimer.current) cancelAnimationFrame(easeTimer.current);
    if (walkRaf.current) cancelAnimationFrame(walkRaf.current);
  }, []);

  const speak = useCallback((pool: readonly string[]) => {
    const line = pickRoomLine(pool, seed + turn, lastLine);
    setLastLine(line);
    setTurn((value) => value + 1);
    setDialogue(line);
    playGesture();
  }, [lastLine, playGesture, seed, turn]);

  const requestWalk = useCallback((target: RoomPoint, onArrive?: () => void) => {
    setHintSeen(true);
    const plan = planRoomWalk(posRef.current, target);
    if (!plan.ok) {
      showMarker({ x: target.x, y: target.y, mode: 'denied' });
      stopWalk(false);
      speak(plan.reason === 'stairs' ? [ROOM_WALK_LINES.stairs] : [ROOM_WALK_LINES.blocked]);
      return;
    }
    const goal = plan.path[plan.path.length - 1] ?? target;
    showMarker({ x: goal.x, y: goal.y, mode: 'go' });
    startWalk(plan.path, onArrive);
  }, [showMarker, speak, startWalk, stopWalk]);

  const openDialogue = useCallback(() => {
    stopWalk(false);
    setHintSeen(true);
    setActiveHotspot(null);
    const line = pickRoomLine(ROOM_LINES.greeting, seed + turn, lastLine);
    setLastLine(line);
    setTurn((value) => value + 1);
    setDialogue(line);
    playGesture();
  }, [lastLine, playGesture, seed, stopWalk, turn]);

  const closeDialogue = useCallback((restoreFocus = true) => {
    window.clearInterval(gestureTimer.current);
    window.clearTimeout(speakingTimer.current);
    window.clearTimeout(headpatTimer.current);
    setMood('idle');
    setGestureFrame(0);
    setDialogue(null);
    setActiveHotspot(null);
    if (restoreFocus) runeRef.current?.focus({ preventScroll: true });
  }, []);

  const resetToFullView = useCallback(() => {
    cancelEase();
    setCamera(focusRoomCamera(viewport));
  }, [cancelEase, setCamera, viewport]);

  const act = useCallback((action: RoomDialogueAction) => {
    if (action === 'room') {
      closeDialogue();
      setHintSeen(true);
      resetToFullView();
      return;
    }
    if (action === 'headpat') {
      stopWalk(false);
      setMood('headpat');
      setActiveHotspot(null);
      speak(ROOM_LINES.headpat);
      window.clearTimeout(headpatTimer.current);
      headpatTimer.current = window.setTimeout(() => setMood((current) => current === 'headpat' ? 'idle' : current), 900);
      return;
    }
    setActiveHotspot(null);
    speak(roomLinePool('chat'));
  }, [closeDialogue, resetToFullView, speak, stopWalk]);

  const triggerFurniture = useCallback((id: RoomHotspotId) => {
    const hotspot = findRoomHotspot(id, hotspots);
    if (!hotspot) return;
    setHintSeen(true);
    setActiveHotspot(id);
    speak(furnitureLinePool(id, hotspots));
    easeCameraTo(focusHotspotCamera(viewport, hotspot));
  }, [easeCameraTo, hotspots, speak, viewport]);

  /** Floor switch: reset the actor, camera and transient UI before repainting. */
  const changeFloor = useCallback((next: RoomFloorId) => {
    if (next === floor) return;
    stopWalk(false);
    closeDialogue(false);
    setActiveHotspot(null);
    setMarker(null);
    setHintSeen(true);
    cancelEase();
    const spawn = MOONLIT_ROOM_FLOORS[next].spawn;
    posRef.current = { x: spawn.x, y: spawn.y };
    setRunePos({ x: spawn.x, y: spawn.y });
    facingRef.current = 'down';
    setFacing('down');
    setCamera(focusRoomCamera(viewport));
    setFloor(next);
  }, [cancelEase, closeDialogue, floor, setCamera, stopWalk, viewport]);

  const openFurniture = useCallback((id: RoomHotspotId) => {
    if (isStairHotspot(id)) {
      changeFloor(floor === 'ground' ? 'upper' : 'ground');
      return;
    }
    const approach = roomHotspotApproach(id, floor);
    if (!approach) return;
    const here = posRef.current;
    if (Math.hypot(here.x - approach.x, here.y - approach.y) <= ROOM_WALK_ARRIVE * 2) {
      triggerFurniture(id);
      return;
    }
    requestWalk(approach, () => triggerFurniture(id));
  }, [changeFloor, floor, requestWalk, triggerFurniture]);

  useEffect(() => {
    if (!dialogue) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Claim Escape so the hosting overlay closes the dialogue, not the scene.
      event.preventDefault();
      closeDialogue();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [closeDialogue, dialogue]);

  const zoomBy = useCallback((factor: number) => {
    cancelEase();
    setCamera((current) => zoomRoomCamera(current, viewport, (current.scale || roomBaseScale(viewport)) * factor));
  }, [cancelEase, setCamera, viewport]);

  // Native wheel listener: React's synthetic wheel is passive, and this zoom owns the gesture.
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      zoomBy(event.deltaY > 0 ? 1 / 1.08 : 1.08);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [zoomBy]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('button, .moonlit-room__dialogue')) {
      dragged.current = false;
      skipFloorTap.current = true;
      return;
    }
    dragged.current = false;
    skipFloorTap.current = false;
    cancelEase();
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, camera: cameraRef.current };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is an optimisation */ }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = drag.current;
    if (!session || session.id !== event.pointerId) return;
    const dx = event.clientX - session.x;
    const dy = event.clientY - session.y;
    if (!dragged.current && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
    dragged.current = true;
    event.preventDefault();
    setCamera(clampRoomCamera({ scale: session.camera.scale, x: session.camera.x + dx, y: session.camera.y + dy }, viewport));
  };

  const tapFloor = (event: ReactPointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage || art !== 'ready') return;
    const rect = stage.getBoundingClientRect();
    const point = stageEventToRoom(
      cameraRef.current,
      event,
      rect,
      { width: stage.offsetWidth, height: stage.offsetHeight },
    );
    requestWalk(point);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) {
      skipFloorTap.current = false;
      return;
    }
    drag.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!dragged.current && !skipFloorTap.current) tapFloor(event);
    skipFloorTap.current = false;
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (dialogue) return;
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    const step = steps[event.key];
    const atFit = cameraRef.current.scale <= roomMinScale(viewport) + 1e-6;
    if (step && atFit) {
      event.preventDefault();
      const plan = walkStepToward(posRef.current, step[0], step[1], 3);
      if (!plan.ok) {
        showMarker({ x: posRef.current.x + step[0] * 0.04, y: posRef.current.y + step[1] * 0.04, mode: 'denied' });
        if (plan.reason === 'stairs') speak([ROOM_WALK_LINES.stairs]);
        return;
      }
      const goal = plan.path[plan.path.length - 1]!;
      showMarker({ x: goal.x, y: goal.y, mode: 'go' });
      startWalk(plan.path);
      return;
    }
    const pan = roomPanStep(viewport);
    const pans: Record<string, [number, number]> = {
      ArrowLeft: [pan, 0], ArrowRight: [-pan, 0], ArrowUp: [0, pan], ArrowDown: [0, -pan],
    };
    const move = pans[event.key];
    if (move) {
      event.preventDefault();
      cancelEase();
      setCamera((current) => panRoomCamera(current, viewport, move[0], move[1]));
      return;
    }
    if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomBy(1.2); }
    if (event.key === '-' || event.key === '_') { event.preventDefault(); zoomBy(1 / 1.2); }
  };

  const sceneWidth = MOONLIT_ROOM.width * camera.scale;
  const sceneHeight = MOONLIT_ROOM.height * camera.scale;
  const walking = motion === 'walking';
  const gesture = mood !== 'idle' && !walking;
  const portraitState = mood === 'headpat' ? 'headpat' : mood === 'talking' ? 'talking' : 'neutral';
  const minScale = roomMinScale(viewport);
  const maxScale = roomMaxScale(viewport);
  const spriteSrc = gesture ? RUNE_GESTURE : walking ? RUNE_WALK[facing] : RUNE_IDLE;
  const spriteFrames = gesture ? GESTURE_FRAMES : walking ? ROOM_WALK_FRAMES : IDLE_FRAMES;
  const spriteFrame = gesture ? gestureFrame : walking ? walkFrame : idleFrameForFacing(facing);
  const debugCells = debugHotspots ? listRoomDebugCells() : [];
  const visual = runeVisualSize(camera.scale || roomBaseScale(viewport));
  const hit = runeHitSize(camera.scale || roomBaseScale(viewport));

  return (
    <section
      className="moonlit-room"
      data-testid="moonlit-room"
      data-layout="c"
      data-art-state={art}
      data-mood={mood}
      data-dialogue={dialogue ? 'open' : 'closed'}
      data-hotspot={activeHotspot ?? ''}
      data-walk={motion}
      data-facing={facing}
      data-floor={floor}
      data-debug-hotspots={debugHotspots ? 'true' : 'false'}
      aria-label="Rune 的月光房間"
    >
      <div
        ref={stageRef}
        className="moonlit-room__stage"
        role="group"
        aria-label="月光房間場景，點地面讓 Rune 走過去，也可拖動或縮放"
        tabIndex={0}
        style={{ aspectRatio: `${MOONLIT_ROOM_ASPECT}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <div
          className="moonlit-room__scene"
          style={{ width: sceneWidth || undefined, height: sceneHeight || undefined, transform: `translate3d(${camera.x}px, ${camera.y}px, 0)` }}
        >
          {art !== 'unavailable' && (
            <img
              key={floor}
              className="moonlit-room__art"
              src={floorConfig.art}
              alt={floorConfig.alt}
              draggable={false}
              decoding="async"
              onLoad={() => setArt('ready')}
              onError={() => setArt('unavailable')}
            />
          )}
          {art === 'ready' && debugHotspots && (
            <svg
              className="moonlit-room__grid"
              viewBox={`0 0 ${ROOM_GRID_COLS} ${ROOM_GRID_ROWS}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              data-testid="moonlit-room-walk-grid"
            >
              {debugCells.map((cell) => (
                <rect
                  key={`${cell.col}-${cell.row}`}
                  x={cell.col}
                  y={cell.row}
                  width={1}
                  height={1}
                  data-kind={cell.kind === ROOM_CELL.stairs ? 'stairs' : 'walkable'}
                />
              ))}
              {Object.entries(ROOM_APPROACH_BY_FLOOR[floor]).map(([id, point]) => point && (
                <circle
                  key={id}
                  cx={point.x * ROOM_GRID_COLS}
                  cy={point.y * ROOM_GRID_ROWS}
                  r={0.35}
                  data-approach={id}
                />
              ))}
            </svg>
          )}
          {art === 'ready' && hotspots.map((hotspot) => (
            <button
              key={hotspot.id}
              type="button"
              className="moonlit-room__hotspot"
              data-testid={`moonlit-room-hotspot-${hotspot.id}`}
              data-hotspot={hotspot.id}
              data-active={activeHotspot === hotspot.id ? 'true' : 'false'}
              aria-label={hotspot.label}
              aria-pressed={activeHotspot === hotspot.id}
              onClick={() => { if (dragged.current) return; openFurniture(hotspot.id); }}
              style={{
                left: `${hotspot.x * 100}%`,
                top: `${hotspot.y * 100}%`,
                width: `${hotspot.width * 100}%`,
                height: `${hotspot.height * 100}%`,
              }}
            >
              <span className="moonlit-room__hotspot-label">{hotspot.label}</span>
            </button>
          ))}
          {art === 'ready' && marker && (
            <span
              className="moonlit-room__marker"
              data-testid="moonlit-room-marker"
              data-marker={marker.mode}
              aria-hidden="true"
              style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }}
            />
          )}
          {art === 'ready' && (
            <button
              ref={runeRef}
              type="button"
              className="moonlit-room__rune"
              data-testid="moonlit-room-rune"
              data-mood={mood}
              data-walk={motion}
              data-facing={facing}
              data-rune-x={runePos.x.toFixed(4)}
              data-rune-y={runePos.y.toFixed(4)}
              aria-label="跟 Rune 說話"
              aria-expanded={Boolean(dialogue)}
              onClick={() => { if (dragged.current) return; openDialogue(); }}
              style={{
                left: `${runePos.x * 100}%`,
                top: `${runePos.y * 100}%`,
                width: Math.max(ROOM_MIN_HIT_PX, Math.ceil(hit.width)),
                height: Math.max(ROOM_MIN_HIT_PX, Math.ceil(hit.height)),
                ['--mr-rune-visual-h' as string]: `${Math.max(1, visual.height)}px`,
              }}
            >
              <span className="moonlit-room__frame">
                <img
                  src={spriteSrc}
                  alt=""
                  draggable={false}
                  style={{ width: `${spriteFrames * 100}%`, left: `${-spriteFrame * 100}%` }}
                />
              </span>
              {mood === 'headpat' && <span className="moonlit-room__sparkle" aria-hidden="true" />}
            </button>
          )}
        </div>

        {art === 'unavailable' && (
          <div className="moonlit-room__fallback" role="status">
            <span className="moonlit-room__fallback-orbit" aria-hidden="true" />
            <p>房間暫時沒有回應。</p>
          </div>
        )}

        {art === 'ready' && !dialogue && !hintSeen && <p className="moonlit-room__hint" aria-hidden="true">點地面走動，或點家具</p>}

        {art === 'ready' && (
          <div className="moonlit-room__camera" role="group" aria-label="場景縮放">
            <button type="button" aria-label="縮小場景" disabled={camera.scale <= minScale + 1e-6} onClick={() => zoomBy(1 / 1.22)}>−</button>
            <button type="button" aria-label="放大場景" disabled={camera.scale >= maxScale - 1e-6} onClick={() => zoomBy(1.22)}>＋</button>
            {canDebugHotspots && (
              <button
                type="button"
                className="moonlit-room__debug-toggle"
                data-testid="moonlit-room-debug-hotspots"
                aria-label="顯示熱區"
                aria-pressed={debugHotspots}
                onClick={() => setDebugHotspots((value) => !value)}
              >
                熱區
              </button>
            )}
          </div>
        )}
      </div>

      <div className="moonlit-room__below" data-open={dialogue ? 'true' : 'false'}>
        {art === 'ready' && (
          <div
            className="moonlit-room__portrait-layer"
            data-testid="moonlit-room-portrait"
            data-open={dialogue ? 'true' : 'false'}
            data-portrait-state={portraitState}
            data-portrait-asset="dazed-pajamas"
            aria-hidden="true"
          >
            <img src={PORTRAIT_DAZED} alt="" draggable={false} />
          </div>
        )}

        {dialogue && (
          <div className="moonlit-room__dialogue" role="group" aria-label="Rune 對話" data-testid="moonlit-room-dialogue">
            <div className="moonlit-room__options" role="group" aria-label="對話選項">
              <button type="button" onClick={() => act('chat')}><ActionGlyph kind="chat" /><span>聊聊天</span></button>
              <button type="button" onClick={() => act('headpat')}><ActionGlyph kind="headpat" /><span>摸摸頭</span></button>
              <button type="button" onClick={() => act('room')}><ActionGlyph kind="room" /><span>先看看房間</span></button>
            </div>
            <div className="moonlit-room__head">
              <span className="moonlit-room__name">Rune</span>
              <button type="button" className="moonlit-room__close" aria-label="結束對話" onClick={() => closeDialogue()}>
                <CloseGlyph />
              </button>
            </div>
            <p className="moonlit-room__line" aria-live="polite" data-testid="moonlit-room-line">{dialogue}</p>
          </div>
        )}
      </div>
    </section>
  );
}
