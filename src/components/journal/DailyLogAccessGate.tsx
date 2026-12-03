import { useCallback, useEffect, useRef, useState } from 'react';
import { verifyRuneCredential } from '@/features/auth/runeIdentity';
import { requiresRuneAuthGate } from '@/features/auth/authContract';
import { useAppStore } from '@/store/useAppStore';
import { useDailyLogLeaveGuard } from './useDailyLogLeaveGuard';

export function DailyLogAccessGate({ isCurrent, onVerified, onClose }: {
  isCurrent: () => boolean; onVerified: () => void; onClose: () => void;
}) {
  const auth = useAppStore(state => state.auth);
  const [input, setInput] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState(false);
  const recoveryBack = useRef<HTMLButtonElement>(null);
  const recoveryTrigger = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const generation = useRef(0);
  const invalidateGeneration = useCallback(() => { generation.current++; }, []);
  const mounted = useRef(false);
  const root = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const latest = useRef({ isCurrent, onVerified, onClose });
  const cancel = () => { invalidateGeneration(); setInput(''); latest.current.onClose(); };
  // Reuse the editor's navigation seam; leaving the gate never retains a grant.
  useDailyLogLeaveGuard(true, () => cancel());
  useEffect(() => { latest.current = { isCurrent, onVerified, onClose }; }, [isCurrent, onVerified, onClose]);
  useEffect(() => {
    mounted.current = true;
    (field.current ?? root.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); invalidateGeneration(); setInput(''); latest.current.onClose();
      }
      if (event.key === 'Tab') {
        const nodes = Array.from(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)') ?? []);
        if (!nodes.length) return;
        event.preventDefault();
        const i = nodes.indexOf(document.activeElement as HTMLElement);
        nodes[(i + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus();
      }
    };
    window.addEventListener('keydown', escape);
    return () => { mounted.current = false; invalidateGeneration(); window.removeEventListener('keydown', escape); };
  }, [invalidateGeneration]);
  const unavailable = requiresRuneAuthGate(auth) || !auth.passwordHash;
  const submit = async () => {
    if (submitting.current || busy || unavailable || !input.trim() || recovery) return;
    submitting.current = true;
    const request = ++generation.current;
    const snapshot = useAppStore.getState().auth;
    setBusy(true); setError('');
    let valid: boolean;
    try { valid = await verifyRuneCredential(input, snapshot); }
    catch {
      if (mounted.current && request === generation.current) { submitting.current = false; setBusy(false); setError('目前無法完成驗證，請稍後重試。'); }
      return;
    }
    if (!mounted.current || request !== generation.current) return;
    if (!latest.current.isCurrent() || useAppStore.getState().auth !== snapshot || requiresRuneAuthGate(snapshot)) {
      submitting.current = false; setBusy(false); setError('札記或登入狀態已變更，請取消後重新開啟。'); return;
    }
    submitting.current = false; setBusy(false);
    if (!valid) { setError('憑證不正確，請重試。'); return; }
    setInput(''); latest.current.onVerified();
  };
  return <form ref={root} className="daily-log-cover-gate" role="dialog" aria-modal="false" aria-label="日記解鎖"
      onSubmit={event => { event.preventDefault(); void submit(); }}
>
      {recovery ? <section className="daily-log-recovery" aria-labelledby="daily-log-recovery-title">
        <h3 id="daily-log-recovery-title">忘記密碼？</h3>
        <p>日記沿用 Rune Access Key，目前沒有獨立日記密碼。</p>
        <p>Rune 現有恢復方式依本機身份資料運作，Recovery Kit 只是身份識別，不是秘密恢復憑證。此處不提供安全重設或自動解鎖。</p>
        <p>請先尋找你已保存的 Access Key。忘記或輸入錯誤都不會清除日記。</p>
        <button ref={recoveryBack} type="button" onClick={() => { setRecovery(false); requestAnimationFrame(() => recoveryTrigger.current?.focus()); }}>返回解鎖</button>
      </section> : <>
      <p id="daily-log-gate-description">入口驗證不等於資料加密。</p>
      {unavailable ? <p role="status">目前身分沒有可用的驗證憑證，或尚未完成登入。請先處理 Rune 登入狀態。</p> : <>
        <label htmlFor="daily-log-credential">Access Key</label>
        <div className="daily-log-credential"><input ref={field} id="daily-log-credential" aria-describedby={`daily-log-gate-description${error ? ' daily-log-gate-error' : ''}`} aria-invalid={!!error} type={visible ? 'text' : 'password'} name="journal-access-key" autoComplete="current-password" autoCapitalize="none" spellCheck={false} disabled={busy} value={input} onChange={event => setInput(event.target.value)} />
          <button type="button" disabled={busy} aria-label={visible ? '隱藏憑證' : '顯示憑證'} aria-pressed={visible} onClick={() => { setVisible(value => !value); field.current?.focus(); }}>{visible ? '隱藏' : '顯示'}</button></div>
      </>}
      {error && <p id="daily-log-gate-error" role="alert">{error}</p>}
      <footer><button type="button" onClick={cancel}>取消</button><button type="submit" disabled={busy || unavailable || !input.trim()} aria-busy={busy}>{busy ? '驗證中…' : '解鎖日記'}</button></footer>
      <button className="daily-log-forgot" ref={recoveryTrigger} type="button" disabled={busy} onClick={() => { setRecovery(true); requestAnimationFrame(() => recoveryBack.current?.focus()); }}>忘記密碼？</button>
      </>}
    </form>;
}
