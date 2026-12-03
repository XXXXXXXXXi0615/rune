import type { RoomStatus } from '@/components/focus/FocusRoomPanel';
import type { FocusTimerMode } from '@/components/focus/types';
import { focusDisplaySeconds, formatFocusClock, isCountupCapped } from '@/features/focus/focusTimerDisplay';

interface FocusRoomStatusOverlayProps {
  status: RoomStatus;
  task?: string;
  remaining: number;
  currentRound: number;
  totalRounds: number;
  elapsed: number;
  timerMode?: FocusTimerMode;
}

const STATUS_ICONS: Record<RoomStatus, string> = {
  idle: '○',
  running: '▶',
  paused: 'Ⅱ',
  break: '◇',
  completed: '✓',
  interrupted: '×',
  sleeping: '–',
};

export function FocusRoomStatusOverlay({
  status,
  task,
  remaining,
  currentRound,
  totalRounds,
  elapsed,
  timerMode = 'countdown',
}: FocusRoomStatusOverlayProps) {
  const clock = formatFocusClock(focusDisplaySeconds({ timerMode, remainingSeconds: remaining, elapsedFocusSeconds: elapsed }));
  const capped = isCountupCapped({ timerMode, elapsedFocusSeconds: elapsed });
  return (
    <div className="focus-room-overlay" data-room-status={status} data-timer-mode={timerMode}>
      <div className="focus-room-overlay-inner">
        <span className="focus-room-overlay-icon">{STATUS_ICONS[status]}</span>
        {task && <span className="focus-room-overlay-task">{task}</span>}
        {(status === 'running' || status === 'break' || status === 'paused') && (
          <span className="focus-room-overlay-timer" data-testid="focus-room-overlay-timer">
            {clock}{' '}
            <small>
              {timerMode === 'countup'
                ? (capped ? '已達 4 小時上限' : '正計時')
                : `第 ${currentRound}/${totalRounds} 輪`}
            </small>
          </span>
        )}
        {(status === 'completed' || status === 'interrupted') && (
          <span className="focus-room-overlay-elapsed">
            已專注 {Math.round(elapsed / 60)} 分鐘
          </span>
        )}
      </div>
    </div>
  );
}
