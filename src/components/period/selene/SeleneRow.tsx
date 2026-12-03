import { useRef, useState, type PointerEvent } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import { PERIOD_MOODS, isOngoingPeriod, periodDisplayRange, type PeriodRecord } from '@/utils/periodStorage';

const OPEN_OFFSET = -84;
const TRAVEL_LIMIT = 96;
const DISTANCE_THRESHOLD = 56;
const FLICK_DISTANCE = 40;
const FLICK_VELOCITY = 0.5;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function SeleneRow({ record, onEdit, onEnd, onDelete }: {
  record: PeriodRecord;
  onEdit: (record: PeriodRecord) => void;
  onEnd: (record: PeriodRecord) => void;
  onDelete: (record: PeriodRecord) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [leftOpen, setLeftOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; t: number; dx: number; v: number; captured: boolean } | null>(null);
  const suppressClick = useRef(false);
  const mainRef = useRef<HTMLButtonElement>(null);
  const dates = periodDisplayRange(record);
  const mood = PERIOD_MOODS.find(item => item.key === record.mood);
  const ongoing = isOngoingPeriod(record);

  const handleDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('.selene-delete-btn, .selene-end-btn')) return;
    drag.current = { x: event.clientX, t: event.timeStamp, dx: 0, v: 0, captured: false };
    suppressClick.current = false;
    setDragging(true);
  };
  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.x;
    const dt = event.timeStamp - state.t;
    if (dt > 0) state.v = (dx - state.dx) / dt;
    state.dx = dx;
    state.t = event.timeStamp;
    if (!state.captured && Math.abs(dx) > 6) {
      event.currentTarget.setPointerCapture(event.pointerId);
      state.captured = true;
    }
    setOffset(clamp(dx, -TRAVEL_LIMIT, TRAVEL_LIMIT));
  };
  const handleUp = () => {
    const state = drag.current;
    drag.current = null;
    setDragging(false);
    if (!state) return;
    const { dx, v } = state;
    if (Math.abs(dx) < 6) {
      setLeftOpen(false);
      setOffset(0);
      return;
    }
    suppressClick.current = true;
    if (dx <= -DISTANCE_THRESHOLD || (dx <= -FLICK_DISTANCE && v < -FLICK_VELOCITY)) {
      setLeftOpen(true);
      setOffset(OPEN_OFFSET);
      return;
    }
    if (dx >= DISTANCE_THRESHOLD || (dx >= FLICK_DISTANCE && v > FLICK_VELOCITY)) {
      setLeftOpen(false);
      setOffset(0);
      mainRef.current?.focus({ preventScroll: true });
      onEdit(record);
      return;
    }
    setOffset(leftOpen ? OPEN_OFFSET : 0);
  };

  return (
    <li className="selene-row-wrap" data-ongoing={ongoing || undefined} data-swipe={dragging || leftOpen || undefined}>
      <div className="selene-row-zone">
        <button
          type="button"
          className="selene-delete-btn"
          tabIndex={leftOpen ? 0 : -1}
          aria-label={`刪除紀錄 ${dates}`}
          onClick={() => onDelete(record)}
        >
          <AppIcon name="trash" size={15} />刪除
        </button>
      </div>
      <div
        className={`selene-row${dragging ? ' is-dragging' : ''}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onClickCapture={event => {
          if (suppressClick.current) {
            suppressClick.current = false;
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <button
          ref={mainRef}
          type="button"
          className="selene-row-main"
          data-testid={`cycle-studio-edit-${record.id}`}
          aria-label={`編輯紀錄 ${dates}`}
          onClick={event => { event.currentTarget.focus({ preventScroll: true }); onEdit(record); }}
        >
          <span className="selene-row-dates selene-mask"><strong>{dates}</strong></span>
          <span className="selene-row-edit" aria-hidden="true">編輯</span>
          <span className="selene-row-chips selene-mask">
            <i className={`selene-chip selene-chip--status${ongoing ? ' is-ongoing' : ''}`}>{ongoing ? '進行中' : '已結束'}</i>
            {record.flowLevel && <i className="selene-chip">{record.flowLevel}</i>}
            {mood && <i className="selene-chip selene-chip--mood" style={{ '--selene-mood': mood.color } as React.CSSProperties}>{mood.label}</i>}
          </span>
        </button>
        {ongoing && (
          <button
            type="button"
            className="selene-end-btn"
            data-testid={`cycle-studio-end-${record.id}`}
            onClick={event => { event.currentTarget.focus({ preventScroll: true }); onEnd(record); }}
          >
            結束這次
          </button>
        )}
      </div>
    </li>
  );
}