import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import { DAILY_CANDIDATES_COUNT, DAILY_CANDIDATES_VERSION, DAILY_SOURCES } from '@/data/lexicon/daily-candidates-v1';
import { DAILY_STORAGE_KEY, type DailyRecordProblem } from './dailyRecord';
import { type DailyPreference } from './policy';
import { useDailyRecommendation, type DailySnapshotProblem, type DailyWord } from './useDailyRecommendation';
import './dailyRecommendation.css';

const PROBLEM_TEXT: Record<string, string> = {
  'corrupt-json': '推薦記錄的內容無法解析。原始資料保持不動，推薦暫時停用。',
  'unknown-field': '推薦記錄含有未知欄位（可能來自較新版本）。原始資料保持不動。',
  'unsupported-version': '推薦記錄版本不受支援。原始資料保持不動。',
  'invalid-model': '推薦記錄的模型版本不符。',
  'invalid-zone': '推薦記錄的學習時區無效。',
  'invalid-revision': '推薦記錄的版本計數無效。',
  'invalid-signature': '推薦記錄缺少資料簽章。',
  'invalid-day': '推薦記錄含有無效的日期資料。',
  'duplicate-day': '推薦記錄含有重複日期。',
  'day-zone-mismatch': '推薦日期與保存的學習時區不一致。',
  'duplicate-identity': '推薦記錄含有重複單字。',
  'quota-exceeded': '推薦記錄單日超過上限。',
  'storage-unavailable': '瀏覽器儲存空間不可用，推薦暫時停用。',
  'storage-write-failed': '推薦記錄寫入失敗；資料未被覆寫。',
  'external-change': '推薦記錄在外部被改動，請重新載入頁面。',
} as const satisfies Partial<Record<DailySnapshotProblem | DailyRecordProblem, string>>;

export interface RecommendationWordbookEntry {
  readonly id: string;
  readonly term: string;
  readonly language: 'en' | 'ja';
  readonly favorite: boolean;
}

interface DailyRecommendationSectionProps {
  readonly preference: DailyPreference;
  readonly entries: readonly RecommendationWordbookEntry[];
  readonly reviewWords: number;
  readonly newWordsToday: number;
  readonly readOnly: boolean;
  readonly onAdopt: (word: DailyWord) => 'added' | 'exists' | 'failed';
  readonly onToggleFavorite: (wordbookId: string, favorite: boolean) => boolean;
}

const normalize = (value: string) => value.trim().toLowerCase();

const SOURCE_LABEL = new Map<string, string>(DAILY_SOURCES.map(source => [source.id, source.label]));

export function DailyRecommendationSection(props: DailyRecommendationSectionProps) {
  const { snapshot, exportRecord, importRecord, resetRecord } = useDailyRecommendation(props.preference);
  const [openIdentity, setOpenIdentity] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const pillRefs = useRef(new Map<string, HTMLButtonElement>());
  const originRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const word = useMemo(() => snapshot.words.find(item => item.identity === openIdentity) ?? null, [snapshot.words, openIdentity]);
  const wordbookEntry = useMemo(() => {
    if (!word) return null;
    return props.entries.find(entry => entry.language === word.language && normalize(entry.term) === normalize(word.term)) ?? null;
  }, [props.entries, word]);

  const closeDetail = useCallback(() => {
    const identity = openIdentity;
    setOpenIdentity(null);
    setStatus('');
    window.requestAnimationFrame(() => {
      const target = identity ? pillRefs.current.get(identity) : originRef.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
    });
  }, [openIdentity]);

  useEffect(() => {
    if (openIdentity) panelRef.current?.focus({ preventScroll: true });
  }, [openIdentity]);

  useEffect(() => {
    if (!openIdentity) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      closeDetail();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [openIdentity, closeDetail]);

  const openWord = (identity: string) => {
    originRef.current = pillRefs.current.get(identity) ?? null;
    setStatus('');
    setOpenIdentity(identity);
  };

  const adopt = () => {
    if (!word) return;
    if (props.readOnly) { setStatus('目前為唯讀，無法寫入詞冊。'); return; }
    const result = props.onAdopt(word);
    if (result === 'added') setStatus('已加入你的詞冊並設為收藏。');
    else if (result === 'exists') setStatus('已在你的詞冊中，已設為收藏。');
    else setStatus('寫入失敗，詞冊資料未被變更。');
  };

  const toggleFavorite = () => {
    if (!wordbookEntry) return;
    if (props.readOnly) { setStatus('目前為唯讀，無法變更收藏。'); return; }
    const next = !wordbookEntry.favorite;
    setStatus(props.onToggleFavorite(wordbookEntry.id, next) ? (next ? '已加入收藏。' : '已取消收藏。') : '操作失敗，詞冊資料未被變更。');
  };

  const doExport = () => {
    const bytes = exportRecord();
    if (!bytes) { setStatus('目前沒有可匯出的推薦記錄。'); return; }
    const blob = new Blob([bytes], { type: 'application/json' });
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(blob);
    anchor.download = `lunartide-daily-${snapshot.day?.dayKey ?? 'record'}.json`;
    anchor.style.position = 'fixed';
    anchor.style.opacity = '0';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1_000);
    setStatus('已匯出推薦記錄。');
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const result = importRecord(text);
    setStatus(result.ok ? '已匯入推薦記錄。' : `匯入被拒絕：${PROBLEM_TEXT[result.problem ?? ''] ?? '格式不符'}原始資料未被覆寫。`);
  };

  const doReset = () => {
    resetRecord();
    setConfirmReset(false);
    setStatus('推薦記錄已清除（僅此一筆記錄，Wordbook 未受影響）。頁面重新載入後會建立新的推薦。');
  };

  const supply = snapshot.supply;
  const supplyNote = snapshot.notice === 'partial'
    ? `候選不足：本批資料只剩 ${snapshot.words.length} 個新詞可推薦。`
    : snapshot.notice === 'exhausted'
      ? `本批候選已用盡（${DAILY_CANDIDATES_COUNT} 詞）。不會重複推薦，也不會以虛構內容填充。`
      : snapshot.notice === 'clock-rollback'
        ? '偵測到時鐘回退，沿用最近一次的推薦，不重新抽詞。'
        : snapshot.notice === 'catalog-updated'
          ? '候選資料版本已更新；已推薦過的詞不會重複。'
          : '';

  return (
    <section className="daily-rec" data-daily-recommendation data-daily-status={snapshot.status} data-daily-supply={supply ?? 'none'}>
      <header className="daily-rec-head">
        <div className="daily-rec-titles">
          <h2 className="daily-rec-title">今日推薦</h2>
          <p className="daily-rec-sub">
            每日最多 5 詞 · 預設 EN 3／JA 2 · 同日固定、跨日不重複
          </p>
          <p className="daily-rec-meta" data-daily-meta>
            <span>今日新增 {props.newWordsToday}</span>
            <span aria-hidden="true">·</span>
            <span>待複習 {props.reviewWords}</span>
            <span aria-hidden="true">·</span>
            <span>首批候選 {DAILY_CANDIDATES_COUNT} 詞（{DAILY_CANDIDATES_VERSION}）</span>
          </p>
        </div>
        <button type="button" className="daily-rec-sources-toggle" aria-expanded={sourcesOpen} onClick={() => setSourcesOpen(value => !value)}>
          資料來源
        </button>
      </header>

      {sourcesOpen && (
        <div className="daily-rec-sources" data-daily-sources>
          <p className="daily-rec-sources-note">推薦詞取自下列授權詞庫；這是首批 {DAILY_CANDIDATES_COUNT} 詞的驗證規模，不代表無限天數的新詞。日語難度為常用度代理，不是 JLPT 等級。</p>
          <ul>
            {DAILY_SOURCES.map(source => (
              <li key={source.id}>
                <strong>{source.label}</strong> · {source.license}
                <span className="daily-rec-source-text">{source.attribution}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {snapshot.status === 'degraded' && (
        <p className="daily-rec-notice" role="status" data-daily-problem={snapshot.problem}>
          {PROBLEM_TEXT[snapshot.problem ?? ''] ?? '推薦記錄無法使用。'}
        </p>
      )}
      {snapshot.status === 'absent' && (
        <p className="daily-rec-notice" role="status">推薦記錄已清除。重新載入頁面即可建立新的每日推薦。</p>
      )}
      {snapshot.status === 'ready' && snapshot.words.length > 0 && (
        <ul className="daily-rec-grid" data-daily-grid>
          {snapshot.words.map(item => (
            <li key={item.identity} className="daily-rec-item">
              <button
                type="button"
                ref={element => { if (element) pillRefs.current.set(item.identity, element); else pillRefs.current.delete(item.identity); }}
                className="daily-rec-pill"
                data-daily-word={item.identity}
                onClick={() => openWord(item.identity)}
                aria-label={`${item.term}${item.reading ? `，${item.reading}` : ''}，推薦詞，開啟詳情`}
              >
                <span className="daily-rec-pill-term">{item.term}</span>
                {item.reading && <span className="daily-rec-pill-reading">{item.reading}</span>}
                <span className="daily-rec-pill-badge" aria-hidden="true">{item.sourceId === 'jmdict' ? 'JA' : 'EN'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {snapshot.status === 'ready' && snapshot.words.length === 0 && (
        <p className="daily-rec-notice" data-daily-empty={supply}>目前沒有可推薦的新詞。</p>
      )}
      {supplyNote && <p className="daily-rec-note" data-daily-supply-note>{supplyNote}</p>}
      {snapshot.missing > 0 && <p className="daily-rec-note">{snapshot.missing} 個曾推薦的詞已不在目前資料批次；它們仍不會被重複推薦。</p>}

      <details className="daily-rec-manage">
        <summary>推薦記錄管理</summary>
        <div className="daily-rec-manage-body">
          <div className="daily-rec-manage-actions">
            <button type="button" onClick={doExport}>匯出記錄</button>
            <button type="button" onClick={() => fileRef.current?.click()}>匯入記錄</button>
            {confirmReset ? (
              <>
                <button type="button" className="daily-rec-danger" onClick={doReset}>確定清除</button>
                <button type="button" onClick={() => setConfirmReset(false)}>取消</button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmReset(true)}>重設推薦</button>
            )}
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => { void doImport(event.target.files?.[0]); event.target.value = ''; }} />
          </div>
          <p className="daily-rec-manage-note">記錄只保存推薦過的單字識別碼與來源版本，不保存釋義或成績；清除此記錄不會影響你的詞冊與複習資料。鍵名 <code>{DAILY_STORAGE_KEY}</code>。</p>
        </div>
      </details>

      {word && (
        <MobileShellOverlay variant="dialog" onClose={closeDetail} className="daily-rec-detail-layer">
          <div
            ref={panelRef}
            className="daily-rec-detail"
            role="dialog"
            aria-modal="true"
            aria-labelledby="daily-rec-detail-term"
            data-daily-detail
            tabIndex={-1}
          >
            <div className="daily-rec-detail-head">
              <span className="daily-rec-detail-kicker">今日推薦 · 單字詳情</span>
              <button type="button" className="daily-rec-detail-close" aria-label="關閉單字詳情" onClick={closeDetail}>×</button>
            </div>
            <h3 id="daily-rec-detail-term" className="daily-rec-detail-term" data-daily-detail-term>{word.term}</h3>
            {word.reading && <p className="daily-rec-detail-reading">{word.reading}</p>}
            <p className="daily-rec-detail-meaning">{word.meanings.join('；')}</p>
            <p className="daily-rec-detail-meta">
              {word.level ? `CEFR ${word.level}` : `常用度代理 ${word.difficulty}/5`} · 來源 {SOURCE_LABEL.get(word.sourceId) ?? word.sourceId}（{word.sourceVersion}）
            </p>
            <p className="daily-rec-detail-hint" data-daily-detail-hint>推薦詞只供閱讀，不會記錄成績、也不會標成已掌握或自動加入收藏。</p>
            <div className="daily-rec-detail-actions">
              {wordbookEntry ? (
                <button type="button" className="daily-rec-primary" aria-pressed={wordbookEntry.favorite} onClick={toggleFavorite} data-daily-favorite>
                  {wordbookEntry.favorite ? '已收藏（取消）' : '已在詞冊 · 收藏'}
                </button>
              ) : (
                <button type="button" className="daily-rec-primary" onClick={adopt} disabled={props.readOnly} data-daily-adopt>
                  收藏到詞冊
                </button>
              )}
              <button type="button" onClick={closeDetail}>返回推薦</button>
            </div>
            {status && <p className="daily-rec-detail-status" role="status">{status}</p>}
          </div>
        </MobileShellOverlay>
      )}
      {status && !word && <p className="daily-rec-note" role="status">{status}</p>}
    </section>
  );
}