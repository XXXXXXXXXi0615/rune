import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ANNOTATION_COLORS,
  ANNOTATION_OPACITIES,
  ANNOTATION_SIZES,
  FrameCaptureError,
  captureVideoFrame,
  canvasToPngBlob,
  composeAnnotation,
  containedRect,
  drawStrokes,
  toFramePoint,
  waitForDecodedFrame,
  type AnnotationStroke,
  type AnnotationTool,
} from './annotation';
import { formatTimecode } from './localMedia';

export interface FrameAnnotatorProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  frameRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}

const TOOL_LABELS: Record<AnnotationTool, string> = {
  highlighter: '螢光筆',
  line: '線條',
  rect: '矩形框選',
};

const TOOL_NAMES = Object.keys(TOOL_LABELS) as AnnotationTool[];

/**
 * Pause-frame markup. The captured frame replaces the video inside the 16:9 box
 * while the controls stay in page flow, so nothing is clipped by the frame.
 * Session-only by design: nothing here writes to any store.
 */
export function FrameAnnotator({ videoRef, frameRef, onClose }: FrameAnnotatorProps) {
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<AnnotationStroke | null>(null);
  const resumeRef = useRef({ time: 0, playing: false });
  const [frameElement, setFrameElement] = useState<HTMLElement | null>(null);
  const [strokes, setStrokes] = useState<readonly AnnotationStroke[]>([]);
  const [tool, setTool] = useState<AnnotationTool>('highlighter');
  const [color, setColor] = useState(ANNOTATION_COLORS[0]);
  const [size, setSize] = useState(ANNOTATION_SIZES[1]);
  const [opacity, setOpacity] = useState(ANNOTATION_OPACITIES[0]);
  const [captureError, setCaptureError] = useState('');
  const [exportState, setExportState] = useState('');
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });

  useEffect(() => { setFrameElement(frameRef.current); }, [frameRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    resumeRef.current = { time: video.currentTime, playing: !video.paused };
    video.pause();
    let cancelled = false;
    void waitForDecodedFrame(video).then(decoded => {
      if (cancelled) return;
      if (!decoded) {
        setCaptureError('擷取影格逾時：此瀏覽器目前解不出這一幀畫面。沒有產生任何圖片，影片本身未受影響。');
        return;
      }
      try {
        const frame = captureVideoFrame(video);
        baseRef.current = frame;
        setFrameSize({ width: frame.width, height: frame.height });
      } catch (error) {
        baseRef.current = null;
        setCaptureError(error instanceof FrameCaptureError ? error.message : '影格擷取失敗，無法進入標註。');
      }
    });
    return () => {
      cancelled = true;
      // Closing the annotator hands the exact playback position back.
      const resume = resumeRef.current;
      if (Number.isFinite(resume.time)) video.currentTime = resume.time;
      if (resume.playing) void video.play().catch(() => { /* the frame stays paused; the user resumes manually */ });
    };
  }, [videoRef]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const base = baseRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !base || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(base, 0, 0);
    drawStrokes(context, [...strokes, ...(drawingRef.current ? [drawingRef.current] : [])]);
  }, [strokes]);

  useEffect(() => { redraw(); }, [redraw, frameSize]);

  const pictureRect = (canvas: HTMLCanvasElement) => {
    const box = canvas.getBoundingClientRect();
    return containedRect({ left: box.left, top: box.top, width: box.width, height: box.height }, canvas.width, canvas.height);
  };

  const beginStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!baseRef.current || event.button !== 0) return;
    const canvas = event.currentTarget;
    const point = toFramePoint(event, pictureRect(canvas), canvas.width, canvas.height);
    drawingRef.current = { tool, color, size, opacity, points: [point, point] };
    setExportState('');
    // Capture keeps the stroke alive when the pointer leaves the canvas; a browser
    // that refuses it (synthesized pointers) must not cost the user the stroke.
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch { /* the stroke still follows the pointer while it is over the canvas */ }
    redraw();
  };

  const extendStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const draft = drawingRef.current;
    if (!draft) return;
    const canvas = event.currentTarget;
    const point = toFramePoint(event, pictureRect(canvas), canvas.width, canvas.height);
    const last = draft.points[draft.points.length - 1];
    if (last && last.x === point.x && last.y === point.y) return;
    drawingRef.current = { ...draft, points: [...draft.points, point] };
    redraw();
  };

  const endStroke = () => {
    const draft = drawingRef.current;
    drawingRef.current = null;
    if (!draft || draft.points.length < 2) return;
    setStrokes(current => [...current, draft]);
  };

  const exportPng = async () => {
    const base = baseRef.current;
    if (!base) { setExportState('沒有可匯出的影格。'); return; }
    const composed = composeAnnotation(base, strokes);
    const blob = await canvasToPngBlob(composed);
    if (!blob || !blob.size) {
      setExportState('匯出失敗：瀏覽器沒有回傳 PNG 資料。');
      return;
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `rune-lexicon-frame-${formatTimecode(resumeRef.current.time).replace(':', '-')}.png`;
    // Fixed and off-flow: focusing the download link must never scroll the stage
    // out from under the user's next gesture.
    anchor.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportState(`已匯出 PNG（${composed.width}×${composed.height}，${blob.size} bytes）。`);
  };

  const state = captureError ? 'failed' : frameSize.width ? 'open' : 'capturing';

  return (
    <>
      {frameSize.width > 0 && frameElement && createPortal(
        <div className="lxm-shot-layer" data-lxm-shot-layer data-pet-safe-region="interactive">
          <canvas
            ref={canvasRef}
            className="lxm-shot"
            data-lxm-shot
            width={frameSize.width}
            height={frameSize.height}
            onPointerDown={beginStroke}
            onPointerMove={extendStroke}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            aria-label={`暫停畫面標註層，${frameSize.width}×${frameSize.height}`}
          />
        </div>,
        frameElement,
      )}
      <div className="lxm-annotator" data-lxm-annotator={state} data-pet-safe-region="interactive" role="group" aria-label="暫停畫面標註">
        {captureError ? (
          <>
            <p className="lxm-error" role="alert" data-lxm-capture-error>{captureError}</p>
            <p className="lxm-hint">影片本身未受影響，也沒有匯出任何圖片。</p>
            <button type="button" className="lxm-btn" data-lxm-annotate-close onClick={onClose}>關閉標註</button>
          </>
        ) : !frameSize.width ? (
          <>
            <p className="lxm-hint" role="status">正在擷取目前影格…</p>
            <button type="button" className="lxm-btn" data-lxm-annotate-close onClick={onClose}>關閉標註</button>
          </>
        ) : (
          <>
            <div className="lxm-annotator-bar" data-pet-safe-region="interactive" role="group" aria-label="標註工具">
              {TOOL_NAMES.map(name => (
                <button
                  key={name}
                  type="button"
                  className={`lxm-btn${tool === name ? ' is-on' : ''}`}
                  data-lxm-tool={name}
                  aria-pressed={tool === name}
                  onClick={() => setTool(name)}
                >{TOOL_LABELS[name]}</button>
              ))}
              <span className="lxm-swatch-row" role="group" aria-label="顏色">
                {ANNOTATION_COLORS.map(value => (
                  <button
                    key={value}
                    type="button"
                    className={`lxm-swatch${color === value ? ' is-on' : ''}`}
                    data-lxm-color={value}
                    style={{ background: value }}
                    aria-pressed={color === value}
                    aria-label={`顏色 ${value}`}
                    onClick={() => setColor(value)}
                  />
                ))}
              </span>
              <span className="lxm-swatch-row" role="group" aria-label="粗細">
                {ANNOTATION_SIZES.map(value => (
                  <button
                    key={value}
                    type="button"
                    className={`lxm-btn${size === value ? ' is-on' : ''}`}
                    data-lxm-size={value}
                    aria-pressed={size === value}
                    onClick={() => setSize(value)}
                  >{value}px</button>
                ))}
              </span>
              <span className="lxm-swatch-row" role="group" aria-label="透明度">
                {ANNOTATION_OPACITIES.map(value => (
                  <button
                    key={value}
                    type="button"
                    className={`lxm-btn${opacity === value ? ' is-on' : ''}`}
                    data-lxm-opacity={value}
                    aria-pressed={opacity === value}
                    onClick={() => setOpacity(value)}
                  >{Math.round(value * 100)}%</button>
                ))}
              </span>
              <button type="button" className="lxm-btn" data-lxm-undo disabled={!strokes.length} onClick={() => setStrokes(current => current.slice(0, -1))}>撤銷</button>
              <button type="button" className="lxm-btn" data-lxm-clear disabled={!strokes.length} onClick={() => setStrokes([])}>清除</button>
              <button type="button" className="lxm-btn is-primary" data-lxm-export onClick={() => void exportPng()}>匯出 PNG</button>
              <button type="button" className="lxm-btn" data-lxm-annotate-close onClick={onClose}>關閉標註</button>
            </div>
            <p className="lxm-hint" data-lxm-annotate-count>已標註 {strokes.length} 筆 · 座標以 {frameSize.width}×{frameSize.height} 原始影格對齊 · 僅存在於本次工作階段</p>
            {exportState && <p className="lxm-notice" role="status" data-lxm-export-state>{exportState}</p>}
          </>
        )}
      </div>
    </>
  );
}
