import { useEffect, useRef, useState } from 'react';
import type { JournalEntry } from '@/types';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import { createDailyLog, updateDailyLog } from '@/features/journal/dailyLogActions';
import { dailyLogIsDurable } from '@/features/journal/dailyLogDurability';
import { useDailyLogLeaveGuard } from './useDailyLogLeaveGuard';
import { useAppStore } from '@/store/useAppStore';
import { lookupDailyLog } from '@/features/journal/dailyLog';

export function DailyLogEditor({ date, entry, onClose, onChooseDate, onSaved }: {
  date: string;
  entry?: JournalEntry;
  onClose: () => void;
  onChooseDate: () => void;
  onSaved: (saved: { id: string; date: string }) => boolean;
}) {
  const [body, setBody] = useState(entry?.content ?? '');
  const [original, setOriginal] = useState(entry?.content ?? '');
  const composing = useRef(false);
  const recordId = useRef(entry?.id);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<null | (() => void)>(null);
  const root = useRef<HTMLElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  const dirty = body !== original;
  const request = (leave: () => void) => { if (dirty) setPending(() => leave); else leave(); };
  const requestRef = useRef(request);
  useEffect(() => { closeRef.current = onClose; requestRef.current = request; });
  useDailyLogLeaveGuard(dirty, request);
  useEffect(() => {
    textarea.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (composing.current || event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (continueButton.current) setPending(null); else requestRef.current(() => closeRef.current()); }
      if (event.key !== 'Tab') return;
      const scope = root.current?.querySelector('[role="alertdialog"]') ?? root.current;
      const nodes = Array.from(scope?.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled)') ?? []);
      if (!nodes.length) return;
      event.preventDefault();
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      nodes[(index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus();
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); };
  }, []);
  useEffect(() => { if (pending) continueButton.current?.focus(); else textarea.current?.focus(); }, [pending]);
  const save = () => {
    if (composing.current || saving) return;
    setSaving(true);
    setError('');
    const beforeIds = new Set(useAppStore.getState().journalWorkspaceEntries.map(item => item.id));
    try {
      const result = recordId.current ? updateDailyLog(recordId.current, { content: body }) : createDailyLog(date, { content: body });
      if (result.status !== 'created' && result.status !== 'updated') {
        setError('這份札記已變更或日期不允許儲存。請保留內容，重新確認札記。');
        setSaving(false);
        return;
      }
      recordId.current = result.id;
      if (!dailyLogIsDurable(result.id, date, body)) {
        setError('尚未確認儲存至此裝置。請保留內容並重試；重新整理可能遺失未儲存變更。');
        setSaving(false);
        return;
      }
      setOriginal(body);
      if (!onSaved({ id: result.id, date })) {
        setError('內容已儲存，但索引驗證失敗。請留在此頁並重新確認。');
        setSaving(false);
      }
    } catch {
      // Zustand may update memory before its synchronous persistence write throws.
      const found = lookupDailyLog(useAppStore.getState().journalWorkspaceEntries, date);
      if (!recordId.current && found.status === 'active' && !beforeIds.has(found.primary.id) && found.primary.content === body) recordId.current = found.primary.id;
      setError('儲存失敗，編輯內容仍保留在這裡。');
      setSaving(false);
    }
  };
  return <MobileShellOverlay variant="sheet" className="daily-log-overlay" onClose={() => request(onClose)}>
    <section ref={root} className="daily-log-editor daily-log-notebook-editor" role="dialog" aria-modal="true" aria-label="札記編輯">
      <div className="daily-log-form" inert={pending ? true : undefined}>
        <div className="daily-log-spiral" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => <span key={index}><svg viewBox="0 0 36 14" fill="none"><ellipse cx="18" cy="7" rx="16" ry="4" stroke="var(--journal-metal-dark)" strokeWidth="3"/><ellipse cx="18" cy="6" rx="16" ry="4" stroke="var(--journal-metal-mid)" strokeWidth="2.5"/><path d="M2 6C2 1 34 1 34 6" stroke="var(--journal-metal-light)" strokeWidth="1.5"/></svg></span>) }
        </div>
        <button className="daily-log-index-control" type="button" aria-label="開啟札記索引" onClick={() => request(onClose)}>
          <span>索引</span>
        </button>
        <header className="daily-log-notebook-toolbar">
          <button type="button" className="daily-log-notebook-date" aria-label="札記日期" aria-haspopup="dialog" onClick={() => request(onChooseDate)}><time dateTime={date}>{date.replaceAll('-', '.')}</time><span aria-hidden="true">⌄</span></button>
          <button className="daily-log-notebook-close" type="button" aria-label="返回札記索引" onClick={() => request(onClose)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
        </header>
        <div className="daily-log-writing-field">
          <textarea aria-label="札記內容" id="daily-log-body" ref={textarea} value={body}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={event => { composing.current = false; setBody(event.currentTarget.value); }}
            onChange={event => setBody(event.currentTarget.value)}/>
        </div>
        {error && <p className="daily-log-notebook-error" role="alert">{error}</p>}
        <footer className="daily-log-notebook-footer">
          <p className="daily-log-private">僅保存在此裝置，不提供 AI 存取。</p>
          <div className="daily-log-notebook-actions"><button type="button" disabled={saving} onClick={() => request(onClose)}>取消</button><button type="button" disabled={saving} aria-busy={saving} onClick={save}>{saving ? '儲存中…' : '儲存'}</button></div>
        </footer>
      </div>
      {pending && <div role="alertdialog" aria-modal="true" aria-labelledby="daily-log-discard-title"><h3 id="daily-log-discard-title">捨棄未儲存變更？</h3><p>尚未儲存的內容將會遺失。</p><div><button ref={continueButton} type="button" onClick={() => setPending(null)}>繼續編輯</button><button type="button" onClick={() => { const leave = pending; setPending(null); leave(); }}>捨棄變更</button></div></div>}
    </section>
  </MobileShellOverlay>;
}
