import { t } from '@/i18n';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MutableRefObject, type PointerEvent } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { useDailyMoodStore, type LegacyMoodId, type MoodValence } from '@/store/useDailyMoodStore';
import { MOOD_TRAVEL, PROTOCOL_SPRING, RESPONSE_COPY, moodSnap, resistMoodPosition } from '@/features/home/responseProtocol';

const LEGACY: Record<LegacyMoodId, string> = { calm: '平靜', good: '不錯', neutral: '普通', sad: '難過', angry: '生氣', overwhelmed: '不堪負荷' };
const LABELS = ['極負向', '很負向', '負向', '偏負向', '略偏負向', '略偏正向', '偏正向', '正向', '很正向', '極正向'];

function moodResponse(value?: MoodValence) {
  return { line: value == null ? '選一個接近現在的心境值。' : '心境已選取，確認後儲存。', aside: '心境沒有標準答案，依照當下的感受記錄即可。' };
}
export type MoodLeaveGuard = MutableRefObject<(() => boolean) | null>;

/** One card and one draft. Only its handle owns pointer capture; range/scroll never do. */
export function DailyMoodBar({ dateKey, todayKey, onFocusChange, leaveGuard }: {
  dateKey: string; todayKey: string; onFocusChange: (focus: boolean) => void; leaveGuard: MoodLeaveGuard;
}) {
  const record = useDailyMoodStore(s => s.moods[dateKey]);
  const loadStatus = useDailyMoodStore(s => s.loadStatus);
  const writeStatus = useDailyMoodStore(s => s.writeStatus);
  const [draft, setDraft] = useState<MoodValence | undefined>(record?.valence);
  const [expanded, setExpanded] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [message, setMessage] = useState('');
  const [voiceValue, setVoiceValue] = useState<MoodValence | undefined>(record?.valence);
  const [sliderActive, setSliderActive] = useState(false);
  const [sliderSettling, setSliderSettling] = useState(false);
  const [savedPulse, setSavedPulse] = useState(false);
  const reduced = useReducedMotion();
  const position = useMotionValue(0);
  const y = useTransform(position, value => -Math.max(-20, Math.min(MOOD_TRAVEL + 20, value)) * .08);
  const contentHeight = useMotionValue(280);
  const revealHeight = useTransform(() => Math.max(0, position.get() / MOOD_TRAVEL) * contentHeight.get());
  const editor = useRef<HTMLDivElement>(null);
  const opacity = useTransform(position, [0, MOOD_TRAVEL * .6], [0, 1]);
  const card = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const scrollTop = useRef(0);
  const animation = useRef<ReturnType<typeof animate> | null>(null);
  const voiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gesture = useRef<{ id: number; startY: number; start: number; lastY: number; lastTime: number; velocity: number; moved: boolean; origin: boolean } | null>(null);
  const suppressClick = useRef(false);
  const editable = dateKey === todayKey && loadStatus === 'ready';
  const dirty = draft !== record?.valence;
  const latest = useRef({ dirty, record });
  latest.current = { dirty, record };
  useEffect(() => { if (!expanded) { setDraft(record?.valence); setVoiceValue(record?.valence); } }, [record, expanded]);
  useLayoutEffect(() => {
    const guard = () => {
      if (!latest.current.dirty) return true;
      if (!window.confirm(RESPONSE_COPY.discard)) return false;
      setDraft(latest.current.record?.valence);
      return true;
    };
    leaveGuard.current = guard;
    return () => { if (leaveGuard.current === guard) leaveGuard.current = null; };
  }, [leaveGuard]);
  useLayoutEffect(() => {
    if (!editor.current) return;
    const update = () => contentHeight.set(editor.current?.offsetHeight ?? 280);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(editor.current);
    return () => observer.disconnect();
  }, [contentHeight]);
  useEffect(() => () => {
    animation.current?.stop();
    if (voiceTimer.current) clearTimeout(voiceTimer.current);
    if (settleTimer.current) clearTimeout(settleTimer.current);
    if (savedTimer.current) clearTimeout(savedTimer.current);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [dirty]);
  const settle = (next: boolean, velocity = 0, discard = false) => {
    if (!next && !discard && leaveGuard.current?.() === false) next = true;
    const body = card.current?.closest<HTMLElement>('.dt-dock-body');
    if (next && !expanded) scrollTop.current = body?.scrollTop ?? 0;
    setExpanded(next);
    onFocusChange(next);
    setClearing(false);
    animation.current?.stop();
    if (reduced) position.set(next ? MOOD_TRAVEL : 0);
    else animation.current = animate(position, next ? MOOD_TRAVEL : 0, { ...PROTOCOL_SPRING, velocity });
    requestAnimationFrame(() => {
      if (body) body.scrollTop = next ? 0 : scrollTop.current;
      if (!next) toggle.current?.focus({ preventScroll: true });
    });
  };
  const end = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const session = gesture.current;
    if (!session || session.id !== event.pointerId) return;
    gesture.current = null;
    suppressClick.current = session.moved;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!session.moved && !cancelled) {
      animation.current = animate(position, expanded ? MOOD_TRAVEL : 0, reduced ? { duration: 0 } : PROTOCOL_SPRING);
      return;
    }
    const velocity = performance.now() - session.lastTime > 100 ? 0 : session.velocity;
    settle(cancelled ? session.origin : moodSnap(position.get(), velocity) === MOOD_TRAVEL, cancelled ? 0 : velocity);
  };
  const value = expanded ? draft : record?.valence;
  const summary = loadStatus !== 'ready' ? '暫不可用' : dateKey > todayKey ? '尚未到來' : value != null ? `${value} / 10` : record?.legacyMood ? LEGACY[record.legacyMood] : '尚未記錄';
  const response = moodResponse(voiceValue);
  const scheduleVoice = (next: MoodValence, delay = 180) => {
    if (voiceTimer.current) clearTimeout(voiceTimer.current);
    voiceTimer.current = setTimeout(() => setVoiceValue(next), reduced ? 0 : delay);
  };
  const releaseSlider = (next: MoodValence) => {
    setSliderActive(false);
    setVoiceValue(next);
    setSliderSettling(true);
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => setSliderSettling(false), reduced ? 0 : 220);
  };
  return <motion.section layout="position" transition={reduced ? { duration: 0 } : PROTOCOL_SPRING} ref={card} className="rp-mood" style={{ y }} data-expanded={expanded} data-testid="daily-mood-summary" data-mood-date-key={dateKey}
    onKeyDown={event => { if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); settle(false); } }}>
    <button type="button" className="rp-mood-handle" aria-label={expanded ? '向下拖曳收合心境，或點擊收合' : '向上拖曳展開心境，或點擊展開'} aria-expanded={expanded}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        animation.current?.stop(); suppressClick.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { id: event.pointerId, startY: event.clientY, start: position.get(), lastY: event.clientY, lastTime: performance.now(), velocity: 0, moved: false, origin: expanded };
      }}
      onPointerMove={event => {
        const session = gesture.current;
        if (!session || session.id !== event.pointerId) return;
        const now = performance.now();
        session.velocity = (session.lastY - event.clientY) / Math.max(1, now - session.lastTime) * 1000;
        session.lastY = event.clientY; session.lastTime = now;
        if (!session.moved && Math.abs(session.startY - event.clientY) > 3) {
          session.moved = true;
          if (!session.origin) {
            scrollTop.current = card.current?.closest<HTMLElement>('.dt-dock-body')?.scrollTop ?? 0;
            setExpanded(true);
          }
        }
        if (session.moved) position.set(resistMoodPosition(session.start + session.startY - event.clientY));
      }} onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)}
      onLostPointerCapture={event => { if (gesture.current) end(event, true); }}
      onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } settle(!expanded); }}><span /></button>
    <div className="rp-mood-heading">
      <div><small>{dateKey === todayKey ? t('checkin.moodToday', 'zh-TW') : `${dateKey} 心境`}</small><strong>{summary}</strong><span>{value != null ? LABELS[value - 1] : record?.legacyMood ? '舊版紀錄' : ''}</span></div>
      <button ref={toggle} type="button" aria-expanded={expanded} aria-controls="daily-mood-editor" onClick={() => settle(!expanded)}>{expanded ? '收合心境' : editable ? '編輯心境' : '查看心境'}</button>
    </div>
    <motion.div style={{ height: revealHeight, opacity }} className="rp-mood-reveal" inert={!expanded} aria-hidden={!expanded}>
      <div ref={editor} id="daily-mood-editor" data-testid="daily-mood" className="rp-mood-editor">
        <p>{editable ? '調整當下的心境。確認後才會寫入紀錄。' : '歷史紀錄僅供查看。'}</p>
        {editable && <>
          <div className="dt-mood-spectrum" data-recorded={draft != null} data-active={sliderActive} data-settling={sliderSettling} style={{ '--mood-fill': ((draft ?? 5) - 1) / 9 * 100 } as CSSProperties}>
            <span className="dt-mood-spectrum__label">負向</span>
            <input type="range" min={1} max={10} step={1} value={draft ?? 5} aria-label="今日心境" aria-valuemin={1} aria-valuemax={10} aria-valuenow={draft ?? 5} aria-valuetext={`${LABELS[(draft ?? 5) - 1]}，${draft ?? 5} / 10${draft == null ? '，尚未記錄' : ''}`}
              onPointerDown={() => { setSliderActive(true); setSliderSettling(false); }}
              onPointerUp={event => releaseSlider(Number(event.currentTarget.value) as MoodValence)}
              onPointerCancel={event => releaseSlider(Number(event.currentTarget.value) as MoodValence)}
              onChange={event => {
                const next = Number(event.target.value) as MoodValence;
                setDraft(next);
                if (!sliderActive) scheduleVoice(next);
              }} />
            <span className="dt-mood-spectrum__label">正向</span>
          </div>
          <div className="rp-mood-response" data-testid="mood-rune-response" aria-live="polite">
            <p>{response.line}</p>
            <details><summary>Rune 的內心戲</summary><p>{response.aside}</p></details>
          </div>
          <div className="rp-mood-actions"><button type="button" onClick={() => { setDraft(record?.valence); settle(false, 0, true); }}>取消</button><button type="button" className="rp-primary" disabled={draft == null} onClick={() => {
            if (draft == null) return;
            useDailyMoodStore.getState().setValence(dateKey, draft);
            if (useDailyMoodStore.getState().writeStatus === 'failed') { setMessage('未能寫入儲存空間，請保留此頁並重試。'); return; }
            setVoiceValue(draft);
            setMessage('心境已儲存');
            setSavedPulse(true);
            if (savedTimer.current) clearTimeout(savedTimer.current);
            savedTimer.current = setTimeout(() => setSavedPulse(false), reduced ? 0 : 440);
            settle(false, 0, true);
          }}>確認心境</button></div>
          {clearing ? <div className="rp-clear-confirm" role="group" aria-label="確認清除心境"><p>{RESPONSE_COPY.clear}</p><button type="button" onClick={() => setClearing(false)}>保留紀錄</button><button type="button" onClick={() => { useDailyMoodStore.getState().clearMood(dateKey); setDraft(undefined); setClearing(false); setMessage(useDailyMoodStore.getState().writeStatus === 'failed' ? '清除未能儲存，請重試。' : '心境已清除'); }}>確認清除</button></div>
            : <button type="button" className="rp-clear" disabled={!record} onClick={() => setClearing(true)}>清除紀錄</button>}
        </>}
        {!editable && <p data-testid="daily-mood-readonly">{summary}</p>}
      </div>
    </motion.div>
    <span className="rp-mood-message" data-saved={savedPulse} role="status">{writeStatus === 'failed' ? '變更尚未儲存，請重試。' : message}</span>
  </motion.section>;
}
