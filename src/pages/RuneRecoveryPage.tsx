/**
 * Rune Auth — Recovery surface (`/recovery`).
 *
 * Standalone screen (the frozen Login Gate is NOT modified): a locked-out user can
 * rotate the local credential to a new Access Key without losing any Rune data.
 *
 * The flow is deliberately two-handed so nobody can lock themselves out:
 *   1. generate the new Access Key,
 *   2. re-type it to prove it was saved,
 *   3. acknowledge that the old credential retires permanently,
 *   4. only then commit.
 *
 * Nothing is written to storage until step 4, and the new plaintext key is never
 * persisted — only its PBKDF2 verifier is.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '@/store/useAppStore';
import { generateRuneAccessKey } from '@/features/auth/runeIdentity';
import {
  createRuneRecoveryKit,
  isRuneAccessKeyConfirmationMatch,
  maskRuneAccountId,
  runeRecoveryKitFilename,
  serializeRuneRecoveryKit,
  type RuneRecoveryKit,
} from '@/features/auth/runeRecovery';
import './rune-recovery-page.css';

type RecoveryStage = 'unavailable' | 'idle' | 'draft' | 'committing' | 'done';

/** Copy feedback is textual, never colour-only. */
const COPY_LABEL: Record<'idle' | 'copied' | 'failed', string> = {
  idle: '複製',
  copied: '已複製',
  failed: '複製失敗',
};

const FAILURE_COPY: Record<string, string> = {
  'confirmation-required': '需要先確認才能完成恢復。',
  'identity-missing': '本機偵測不到 Rune 身份，無法進行恢復。',
  'ownership-mismatch': 'Recovery Kit 與本機身份不符，已中止。',
  'invalid-access-key': '這不是有效的 Access Key。',
  'commit-failed': '無法在此裝置完成恢復，請再試一次。',
};

function CopyIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" /></svg>;
}

function CheckIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
}

function RefreshIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7" /><path d="M20 4v4.5h-4.5" /></svg>;
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      textarea.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function downloadRecoveryKit(kit: RuneRecoveryKit) {
  const blob = new Blob([serializeRuneRecoveryKit(kit)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = runeRecoveryKitFilename(kit);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function RuneRecoveryPage() {
  const auth = useAppStore((state) => state.auth);
  const recoverRuneIdentity = useAppStore((state) => state.recoverRuneIdentity);
  const navigate = useNavigate();

  const identity = auth.localIdentity;

  const [stage, setStage] = useState<RecoveryStage>(identity ? 'idle' : 'unavailable');
  const [accessKey, setAccessKey] = useState('');
  const [confirmValue, setConfirmValue] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copied = copyState === 'copied';
  const [error, setError] = useState('');
  const [committedKit, setCommittedKit] = useState<RuneRecoveryKit | null>(null);

  const submittingRef = useRef(false);
  const copyTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
  }, []);

  /* The Kit for the identity as it is right now — exportable before committing. */
  const currentKit = useMemo(() => {
    if (!identity) return null;
    return createRuneRecoveryKit(identity, { sequence: (auth.identityHistory?.length ?? 0) + 1 });
  }, [identity, auth.identityHistory]);

  const confirmed = Boolean(accessKey) && isRuneAccessKeyConfirmationMatch(confirmValue, accessKey);
  const canCommit = confirmed && acknowledged && stage !== 'committing' && stage !== 'done';

  /**
   * Regenerate re-rolls the draft only: the re-entry is cleared and the
   * retirement acknowledgement drops back to false, so a previous draft can
   * never be committed. Nothing is persisted at any point.
   */
  const handleGenerate = () => {
    setAccessKey(generateRuneAccessKey());
    setConfirmValue('');
    setAcknowledged(false);
    setError('');
    setCopyState('idle');
    setStage('draft');
  };

  const handleCopy = async () => {
    if (!accessKey) return;
    const ok = await copyText(accessKey);
    /* Clipboard failure is reported, never silent — the user can still select
       the key by hand. Copy never touches credential state. */
    setCopyState(ok ? 'copied' : 'failed');
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    if (ok) copyTimerRef.current = window.setTimeout(() => setCopyState('idle'), 2000);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || !canCommit) return;
    submittingRef.current = true;
    setError('');
    setStage('committing');
    try {
      const outcome = await recoverRuneIdentity({ accessKey, userConfirmed: true });
      if (!outcome.ok) {
        setStage('draft');
        setError(FAILURE_COPY[outcome.reason] ?? '無法完成恢復，請再試一次。');
        return;
      }
      setConfirmValue('');
      setCopyState('idle');
      setCommittedKit(outcome.kit);
      setStage('done');
    } catch {
      setStage('draft');
      setError('無法完成恢復，請再試一次。');
    } finally {
      submittingRef.current = false;
    }
  };

  const accessKeyBlock = accessKey ? (
    <div className="rrp-key-block">
      <div className="rrp-key-head">
        <span className="rrp-identity-label" id="rrp-access-key-label">Access Key</span>
        <button
          type="button"
          className="rrp-key-copy"
          data-testid="rune-recovery-copy"
          aria-label={copyState === 'copied' ? 'Access Key 已複製' : copyState === 'failed' ? '複製失敗' : '複製 Access Key'}
          onClick={() => void handleCopy()}
          disabled={stage === 'committing'}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
          <span data-testid="rune-recovery-copy-label">{COPY_LABEL[copyState]}</span>
        </button>
      </div>
      <output className="rrp-key-value" data-testid="rune-recovery-access-key" aria-labelledby="rrp-access-key-label">
        <code>{accessKey}</code>
      </output>
      <p className="rrp-key-note">Rune 不會替你保存可讀明文，請務必自己保存。</p>
      <p
        className="rrp-key-note rrp-key-note--failed"
        data-testid="rune-recovery-copy-fallback"
        hidden={copyState !== 'failed'}
      >
        無法自動複製，請長按或選取上方 Access Key 手動複製。
      </p>
      <span className="rrp-sr-only" role="status" aria-live="polite" data-testid="rune-recovery-copy-status">
        {copyState === 'idle' ? '' : COPY_LABEL[copyState]}
      </span>
    </div>
  ) : null;


  /* ── No local identity: recovery is impossible here ── */
  if (stage === 'unavailable') {
    return (
      <main className="rune-recovery" data-testid="rune-recovery-page" data-recovery-stage="unavailable">
        <section className="rrp-panel">
          <h1 className="rrp-title">無法恢復</h1>
          <p className="rrp-support">本機偵測不到 Rune 身份。請先建立 Rune，再使用恢復功能。</p>
          <button type="button" className="rrp-cta" onClick={() => navigate('/login', { replace: true })}>
            返回登入
          </button>
        </section>
      </main>
    );
  }

  /* ── Recovery committed ── */
  if (stage === 'done') {
    return (
      <main className="rune-recovery" data-testid="rune-recovery-page" data-recovery-stage="done">
        <section className="rrp-panel">
          <h1 className="rrp-title" data-testid="rune-recovery-done">恢復完成</h1>
          <p className="rrp-support" data-testid="rune-recovery-done-message">
            新的 Rune Access Key 已建立。請保存後，使用新 key 登入。
          </p>
          <p className="rrp-support">
            舊 Access Key 已永久失效，你的 Rune 資料沒有被刪除。
          </p>
          {accessKeyBlock}
          {committedKit ? (
            <button
              type="button"
              className="rrp-secondary"
              data-testid="rune-recovery-export-new"
              onClick={() => downloadRecoveryKit(committedKit)}
            >
              匯出新的 Recovery Kit
            </button>
          ) : null}
          <button
            type="button"
            className="rrp-cta"
            data-testid="rune-recovery-goto-login"
            onClick={() => { setAccessKey(''); setConfirmValue(''); setCommittedKit(null); navigate('/login', { replace: true }); }}
          >
            前往登入
          </button>
          <p className="rrp-limit">
            Recovery Kit 只是身份識別，不是憑證：它無法解鎖 Rune，也無法復原已被瀏覽器刪除的聊天或
            IndexedDB 資料。
          </p>
        </section>
      </main>
    );
  }

  /* ── Main recovery flow ── */
  return (
    <main className="rune-recovery" data-testid="rune-recovery-page" data-recovery-stage={stage}>
      <section className="rrp-panel">
        <button type="button" className="rrp-back" disabled={stage === 'committing'} onClick={() => {
          if (submittingRef.current || stage === 'committing') return;
          if (accessKey && !window.confirm('放棄本次尚未提交的恢復草稿並返回登入？舊憑證不會改變。')) return;
          setAccessKey(''); setConfirmValue('');
          navigate('/login', { replace: true });
        }}>← 返回登入</button>
        <header className="rrp-head">
          <h1 className="rrp-title" id="rune-recovery-title" data-testid="rune-recovery-title">恢復 Rune 身份</h1>
          <p className="rrp-support">這不會刪除你的 Rune 資料。</p>
          <p className="rrp-support">它會替換目前的登入憑證。</p>
        </header>

        <div className="rrp-identity">
          <p className="rrp-identity-lead">目前偵測到本機 Rune 身份</p>
          <div className="rrp-identity-row">
            <span className="rrp-identity-label" id="rrp-account-id-label">Account ID</span>
            <code
              className="rrp-identity-value"
              data-testid="rune-recovery-account-id"
              data-account-id={identity?.accountId ?? ''}
              aria-labelledby="rrp-account-id-label"
            >
              RUNE · {identity ? maskRuneAccountId(identity.accountId) : '--------'}
            </code>
          </div>
        </div>

        <button
          type="button"
          className="rrp-secondary rrp-secondary--generate"
          data-testid="rune-recovery-generate"
          onClick={handleGenerate}
          disabled={stage === 'committing'}
        >
          <RefreshIcon />
          <span>{accessKey ? '重新生成 Access Key' : '生成新的 Access Key'}</span>
        </button>

        {accessKeyBlock}

        <form className="rrp-form" onSubmit={handleSubmit} noValidate>
          <label className="rrp-field" htmlFor="rune-recovery-confirm">
            <span>請重新輸入一次，以確認你已保存：</span>
            <input
              id="rune-recovery-confirm"
              className="rrp-input"
              type="password"
              inputMode="text"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={confirmValue}
              onChange={(event) => { setConfirmValue(event.target.value); setError(''); }}
              placeholder="重新輸入 Access Key"
              aria-describedby="rrp-recovery-feedback"
              disabled={stage === 'committing' || !accessKey}
              data-testid="rune-recovery-confirm-input"
            />
          </label>

          {currentKit ? (
            <button
              type="button"
              className="rrp-secondary"
              data-testid="rune-recovery-export"
              onClick={() => downloadRecoveryKit(currentKit)}
              disabled={stage === 'committing'}
            >
              匯出 Recovery Kit
            </button>
          ) : null}

          <label className="rrp-acknowledge" htmlFor="rune-recovery-acknowledge">
            <input
              id="rune-recovery-acknowledge"
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => { setAcknowledged(event.target.checked); setError(''); }}
              disabled={stage === 'committing'}
              data-testid="rune-recovery-acknowledge"
            />
            <span>我確認舊 Access Key 將永久失效</span>
          </label>

          <div
            id="rrp-recovery-feedback"
            className="rrp-validation-slot"
            role={error ? 'alert' : undefined}
            aria-atomic="true"
            data-has-message={error ? 'true' : 'false'}
          >
            {error ? <p className="rrp-error" data-testid="rune-recovery-error">{error}</p> : null}
          </div>

          <button
            type="submit"
            className="rrp-cta"
            disabled={!canCommit}
            data-testid="rune-recovery-submit"
          >
            {stage === 'committing' ? '恢復中…' : '完成恢復'}
          </button>
        </form>

        <p className="rrp-limit">
          Recovery Kit 只是身份識別，不是憑證：它無法解鎖 Rune，也無法復原已被瀏覽器刪除的聊天或
          IndexedDB 資料。
        </p>
      </section>
    </main>
  );
}
