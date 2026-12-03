import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { DanmakuMessage } from '@/types/danmaku';
import './DanmakuStrip.css';

/** Each lane travels at a slightly different pixel speed (px/s). */
const ROW_SPEED = [78, 92, 68];
const ROW_TOP = [2, 36, 70];

function estimateWidth(content: string, size: DanmakuMessage['size']): number {
  return Math.max(28, content.length * (size === 'sm' ? 11.5 : 14));
}

/** Constant pixel speed: duration grows with distance, not with a fixed time window. */
function durationFor(message: DanmakuMessage, stageWidth: number): number {
  const row = message.row ?? 0;
  const distance = stageWidth + estimateWidth(message.content, message.size);
  return Math.max(6, distance / ROW_SPEED[row]);
}

interface DanmakuStripProps {
  messages: DanmakuMessage[];
  isPaused: boolean;
  onTogglePause: () => void;
  onAddClick: () => void;
}

export function DanmakuStrip({ messages, isPaused, onTogglePause, onAddClick }: DanmakuStripProps) {
  const stage = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(0);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    let frame = 0;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0].contentRect.width;
      if (!next) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setStageWidth(next));
    });
    observer.observe(node);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  const placed = useMemo(() => {
    const seen = new Map<number, number>();
    const width = stageWidth || window.innerWidth;
    return messages.map((message) => {
      const row = (message.row ?? 0) as 0 | 1 | 2;
      const index = seen.get(row) ?? 0;
      seen.set(row, index + 1);
      return {
        message, row,
        delay: Math.min(9, index * 1.7 + row * 0.5),
        duration: durationFor(message, width),
        from: width,
        to: -(estimateWidth(message.content, message.size) + 8),
      };
    });
  }, [messages, stageWidth]);

  return <section className={`danmaku-strip${messages.length === 0 ? ' is-empty' : ''}`} aria-label="留言">
    <div className="danmaku-header">
      {messages.length > 0 && <button type="button" className="danmaku-toggle" onClick={onTogglePause} aria-label={isPaused ? '繼續' : '暫停'} aria-pressed={isPaused} title={isPaused ? '繼續' : '暫停'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{isPaused ? <path d="M8 5.5v13l11-6.5Z" /> : <path d="M9 5.5v13M15 5.5v13" />}</svg>
      </button>}
      <button type="button" className="danmaku-add-btn" onClick={onAddClick}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>留言
      </button>
    </div>
    {messages.length > 0 && <div className={`danmaku-stage${isPaused ? ' is-paused' : ''}`} ref={stage} data-message-count={messages.length}>
      {placed.map(({ message, row, delay, duration, from, to }) => <span
        key={message.id}
        className={`danmaku-item is-${message.size}`}
        data-danmaku-id={message.id}
        data-row={row}
        style={{
          '--dm-size': message.size === 'sm' ? '11.5px' : '13px',
          '--dm-duration': `${duration}s`,
          '--dm-delay': `${delay}s`,
          '--dm-top': `${ROW_TOP[row]}px`,
          '--dm-from': `${from}px`,
          '--dm-to': `${to}px`,
          color: message.color,
        } as CSSProperties}
      >{message.content}</span>)}
    </div>}
  </section>;
}
