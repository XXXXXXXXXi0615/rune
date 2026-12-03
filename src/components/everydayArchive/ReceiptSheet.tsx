import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  applyReceiptPrivacy,
  discountLabel,
  formatNumber,
  formatReceiptStamp,
  normalizeReceipt,
  RECEIPT_PRIVACY_NONE,
  type ReceiptModel,
  type ReceiptPrivacy,
} from '@/features/everydayArchive/quickRecord';
import { exportReceiptPng, receiptToText } from '@/features/everydayArchive/receiptCanvas';
import {
  playThermalComplete,
  playThermalFeed,
  thermalSoundEnabled,
  setThermalSoundEnabled,
} from '@/features/everydayArchive/thermalPrinterSound';
import './receipt.css';

/** slot appears (160ms) + paper feeds (720ms) — the whole beat stays under a second */
const PRINT_SEQUENCE_MS = 880;

export type ReceiptMode = 'draft' | 'saved' | 'history';

const MOON_MARK = (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
    <path d="M16.6 3.4a9 9 0 1 0 4 14.9A7.4 7.4 0 0 1 16.6 3.4Z" strokeLinejoin="round" />
  </svg>
);

function safeFileStem(model: ReceiptModel, redacted: boolean): string {
  const stamp = formatReceiptStamp(model.occurredAt).slice(0, 10);
  // a redacted receipt must not leak the merchant through its filename either
  const base = redacted ? 'private' : (model.title || model.merchant);
  const name = base
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `receipt-${stamp}-${name || 'record'}`;
}

export function ReceiptSheet({
  model,
  mode,
  onClose,
  onBackToEdit,
}: {
  model: ReceiptModel;
  mode: ReceiptMode;
  onClose: () => void;
  onBackToEdit?: () => void;
}) {
  const isSaved = mode === 'saved';
  const reducedMotion = usePrefersReducedMotion();
  const [printState, setPrintState] = useState<'printing' | 'ready'>(isSaved && !reducedMotion ? 'printing' : 'ready');
  const [privacy, setPrivacy] = useState<ReceiptPrivacy>(RECEIPT_PRIVACY_NONE);
  const [soundOn, setSoundOn] = useState(() => thermalSoundEnabled());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const canShare = useMemo(() => typeof navigator !== 'undefined' && typeof navigator.share === 'function', []);
  const effective = useMemo(() => applyReceiptPrivacy(normalizeReceipt(model), privacy), [model, privacy]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKeyDown);
    sheetRef.current?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  /* Sound and paper share one clock: both start only after a committed save.
     The ref keeps the cue single-shot when React re-runs the effect (StrictMode). */
  const printedRef = useRef(false);
  useEffect(() => {
    if (!isSaved) return;
    if (reducedMotion) {
      /* no paper travel, but a confirmed save still gets one short cue */
      if (!printedRef.current) {
        printedRef.current = true;
        playThermalComplete();
      }
      return;
    }
    const timers: number[] = [];
    if (!printedRef.current) {
      printedRef.current = true;
      playThermalFeed();
    }
    timers.push(window.setTimeout(() => {
      playThermalComplete();
      setPrintState('ready');
    }, PRINT_SEQUENCE_MS));
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const printReady = printState === 'ready';

  const download = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      // never export a half-inlined font: the canvas painter uses system CJK, but
      // any web font already requested by the shell should settle first
      await document.fonts?.ready;
      const blob = await exportReceiptPng(effective);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${safeFileStem(effective, privacy.hideMerchant)}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setMessage({ kind: 'ok', text: '小票已匯出。' });
    } catch {
      // the record is already saved; export failure never touches it
      setMessage({ kind: 'error', text: '匯出失敗。已保存的紀錄沒有受影響，可以改存文字版。' });
    } finally {
      setBusy(false);
    }
  }, [effective, privacy.hideMerchant]);

  const share = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      await document.fonts?.ready;
      const blob = await exportReceiptPng(effective);
      const file = new File([blob], `${safeFileStem(effective, privacy.hideMerchant)}.png`, { type: 'image/png' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: effective.merchant });
        setMessage({ kind: 'ok', text: '已開啟系統分享。' });
      } else {
        setMessage({ kind: 'error', text: '這個瀏覽器不支援檔案分享，請改用下載 PNG。' });
      }
    } catch {
      setMessage({ kind: 'error', text: '分享沒有完成，已保存的紀錄不受影響。' });
    } finally {
      setBusy(false);
    }
  }, [effective, privacy.hideMerchant]);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(receiptToText(effective));
      setMessage({ kind: 'ok', text: '文字版已複製。' });
    } catch {
      setMessage({ kind: 'error', text: '無法複製，請長按選取文字。' });
    }
  };

  const togglePrivacy = (key: keyof ReceiptPrivacy) => {
    setPrivacy((current) => ({ ...current, [key]: !current[key] }));
  };

  const toggleSound = () => {
    setSoundOn((current) => {
      setThermalSoundEnabled(!current);
      return !current;
    });
  };

  const paper = (
    <article className="receipt-paper" data-testid="receipt-paper" data-receipt-total={effective.totalMinor} data-receipt-currency={effective.currency}>
      <div className="receipt-paper__brand">
        <div className="receipt-paper__merchant">
          <span className="receipt-paper__moon" aria-hidden="true">{MOON_MARK}</span>
          <strong data-testid="receipt-merchant">{effective.merchant}</strong>
        </div>
        <span className="receipt-paper__badge">私人紀錄</span>
      </div>
      <p className="receipt-paper__meta" data-testid="receipt-meta">
        {formatReceiptStamp(effective.occurredAt)}
        {effective.paymentLabel ? <> · {effective.paymentLabel}</> : null}
      </p>

      <hr className="receipt-paper__rule" />

      <ul className="receipt-paper__lines">
        {effective.lines.map((line, index) => (
          <li key={`${line.name}-${index}`}>
            <span className="receipt-paper__line-name">{line.name}</span>
            <span className="receipt-paper__line-amount">{formatNumber(line.amountMinor, effective.currency)}</span>
            <span className="receipt-paper__line-math">
              <span>×{line.quantity}</span>
              <span className="receipt-paper__unit">單價 {formatNumber(line.unitMinor, effective.currency)}</span>
            </span>
          </li>
        ))}
      </ul>

      <hr className="receipt-paper__rule" />

      <div className="receipt-paper__totals">
        <div><span>小計</span><span>{formatNumber(effective.subtotalMinor, effective.currency)}</span></div>
        {effective.discountMinor !== 0 && (
          <div data-testid="receipt-discount">
            <span>{effective.discountMinor > 0 ? '折扣' : '加價'}</span>
            <span>{discountLabel(effective.discountMinor, effective.currency)}</span>
          </div>
        )}
        {effective.taxMinor !== 0 && (
          <div data-testid="receipt-tax"><span>稅</span><span>{formatNumber(effective.taxMinor, effective.currency)}</span></div>
        )}
        <div className="is-total" data-testid="receipt-total">
          <span>總額</span>
          <span>{effective.currency} {formatNumber(effective.totalMinor, effective.currency)}</span>
        </div>
      </div>

      {effective.note && <p className="receipt-paper__note">{effective.note}</p>}

      <p className="receipt-paper__disclaimer">
        這是你在 Rune 的私人紀錄，不是商家開立的正式交易憑證，沒有發票號碼，也不能用於報帳或退換貨。
      </p>
      <span className="receipt-paper__tear" aria-hidden="true" />
    </article>
  );

  return createPortal(
    <div className="receipt-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className={`receipt-sheet is-${mode}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-title"
        tabIndex={-1}
        ref={sheetRef}
        data-testid="receipt-sheet"
        data-receipt-mode={mode}
        data-receipt-draft={mode === 'draft'}
        data-print-state={isSaved ? printState : 'ready'}
      >
        <header className="receipt-sheet__header">
          <div>
            <span>{mode === 'draft' ? 'DRAFT PREVIEW' : mode === 'saved' ? 'JUST PRINTED' : 'SAVED RECEIPT'}</span>
            <h2 id="receipt-title">{mode === 'draft' ? '小票預覽（尚未保存）' : '小票'}</h2>
          </div>
          <button type="button" className="receipt-sheet__close" aria-label="關閉" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="receipt-sheet__body">
          <div className="thermal" data-testid="receipt-printer">
            {isSaved && (
              <div className="thermal__slot" aria-hidden="true" data-testid="thermal-slot">
                <span className="thermal__mouth" />
                <span className="thermal__led" />
              </div>
            )}
            <div className="thermal__feed">
              <div className="thermal__paper">{paper}</div>
            </div>
          </div>

          {mode === 'draft' && (
            <p className="receipt-sheet__hint" role="status">這張小票還沒保存。按下面的「保存」才會成為正式紀錄。</p>
          )}

          {mode !== 'draft' && (
            <div className="receipt-privacy" data-testid="receipt-privacy">
              <span className="receipt-privacy__label">隱藏</span>
              <button type="button" aria-pressed={privacy.hideMerchant} onClick={() => togglePrivacy('hideMerchant')} data-testid="receipt-privacy-merchant">商家</button>
              <button type="button" aria-pressed={privacy.hidePayment} onClick={() => togglePrivacy('hidePayment')} data-testid="receipt-privacy-payment">付款</button>
              <button type="button" aria-pressed={privacy.hideNote} onClick={() => togglePrivacy('hideNote')} data-testid="receipt-privacy-note">備註</button>
              <button type="button" className="receipt-privacy__sound" aria-pressed={soundOn} onClick={toggleSound} data-testid="receipt-sound">
                {soundOn ? '音效開' : '音效關'}
              </button>
            </div>
          )}

          {message && <p className={`receipt-sheet__message is-${message.kind}`} role="status" data-testid="receipt-message">{message.text}</p>}
        </div>

        <footer
          className="receipt-sheet__footer"
          data-testid="receipt-actions"
          data-revealed={mode === 'draft' || printReady}
          aria-hidden={mode !== 'draft' && !printReady ? true : undefined}
        >
          <button type="button" className="archive-secondary-button" onClick={onClose} disabled={busy}>關閉</button>
          {mode === 'draft' && onBackToEdit
            ? <button type="button" className="archive-primary-button" onClick={onBackToEdit} data-testid="receipt-back-to-edit">回到表單</button>
            : (
              <>
                <button type="button" className="archive-inline-button" onClick={() => void copyText()}>複製文字</button>
                {canShare && <button type="button" className="archive-secondary-button" onClick={() => void share()} disabled={busy}>分享</button>}
                <button type="button" className="archive-primary-button" onClick={() => void download()} disabled={busy} data-testid="receipt-download">
                  {busy ? '匯出中…' : '下載 PNG'}
                </button>
              </>
            )}
        </footer>
      </div>
    </div>
  , document.body);
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  ));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}
