import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import './LoginMessageBoard.css';

const limit = 300;
const messagePrefix = 'rune-login-message-board-v1:';
const artwork = `${import.meta.env.BASE_URL}assets/login-message-board/`;
const skins = {
  moonlight: ['Moonlight', '689 / 347'],
  star: ['Star', '659 / 342'],
  crystal: ['Crystal', '713 / 310'],
  paw: ['Paw', '686 / 317'],
  ribbon: ['Ribbon', '718 / 329'],
  midnight: ['Midnight', '713 / 329'],
} as const;
type SkinId = keyof typeof skins;
const skinIds = Object.keys(skins) as SkinId[];

type Memo = { id: string; title: string; content: string; createdAt: string; skinId: SkinId };

function readMemo(id: string, value: string): Memo {
  try {
    const record = JSON.parse(value);
    if (record?.version === 1 && record.id === id && typeof record.title === 'string'
      && typeof record.content === 'string' && typeof record.createdAt === 'string'
      && skinIds.includes(record.skinId)) {
      return record;
    }
  } catch {
    // Legacy messages are plain text.
  }
  const date = new Date(Number(id.slice(messagePrefix.length).split('-')[0]));
  return { id, title: '', content: value, skinId: 'moonlight', createdAt: Number.isFinite(date.getTime()) ? date.toISOString() : '' };
}

function readMessages(): { memo: Memo; original: string }[] {
  return Object.keys(localStorage)
    .filter(key => key.startsWith(messagePrefix))
    .sort((a, b) => {
      const timestamp = (id: string) => Number(id.slice(messagePrefix.length).split('-')[0]);
      return timestamp(b) - timestamp(a) || b.localeCompare(a);
    })
    .flatMap(id => {
      const original = localStorage.getItem(id);
      return original ? [{ memo: readMemo(id, original), original }] : [];
    });
}

function paperStyle(skinId: SkinId): CSSProperties {
  return {
    backgroundImage: `url("${import.meta.env.BASE_URL}assets/memo/memo_${skinId}.png")`,
    aspectRatio: skins[skinId][1],
  };
}

function MemoDate({ date }: { date: string }) {
  return date && Number.isFinite(Date.parse(date))
    ? <time dateTime={date}>{new Date(date).toLocaleDateString()}</time>
    : <span>日期不詳</span>;
}

interface LoginMessageBoardProps {
  draft: string;
  onDraftChange: (value: string) => void;
  onClose: () => void;
}

export function LoginMessageBoard({ draft, onDraftChange, onClose }: LoginMessageBoardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const memoDialog = useRef<HTMLDialogElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const [messages, setMessages] = useState<ReturnType<typeof readMessages>>([]);
  const [wallError, setWallError] = useState('');
  const [error, setError] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [skinId, setSkinId] = useState<SkinId>('moonlight');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const sync = () => {
      try {
        setMessages(readMessages());
        setWallError('');
      } catch {
        setWallError('無法讀取此瀏覽器的留言。');
      }
    };
    sync();
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith(messagePrefix)) sync();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      element?.close();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const element = memoDialog.current;
    element?.showModal();
    return () => element?.close();
  }, [isOpen]);

  function closeMemo() {
    memoDialog.current?.close();
    composing.current = false;
    setIsOpen(false);
    setError('');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (composing.current || !isOpen) return;
    if (!draft.trim() || draft.length > limit) {
      setError('請輸入 1 至 300 字元的留言。');
      return;
    }
    try {
      const id = `${messagePrefix}${Date.now()}-${crypto.randomUUID()}`;
      const memo = { version: 1, id, createdAt: new Date().toISOString(), title: title.trim(), content: draft.trim(), skinId };
      localStorage.setItem(id, JSON.stringify(memo));
      setMessages(readMessages());
    } catch {
      setError('無法保存便箋，文字已保留。請再試一次。');
      return;
    }
    onDraftChange('');
    closeMemo();
  }

  function deleteMemo(id: string, original: string) {
    if (!window.confirm('確定刪除這張便箋？')) return;
    try {
      if (localStorage.getItem(id) !== original) {
        setMessages(readMessages());
        setWallError('這張便箋已在其他分頁變更，請重新確認。');
        return;
      }
      localStorage.removeItem(id);
      setMessages(readMessages());
      setWallError('');
      addButton.current?.focus();
    } catch {
      setWallError('無法刪除便箋。請再試一次。');
    }
  }

  return (
    <dialog
      ref={dialog}
      className="login-message-board"
      aria-label="留言板"
      data-testid="login-message-board"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="login-message-board__frame">
        <img className="login-message-board__rune" src={`${artwork}rune.png`} alt="" draggable={false} />
        <img className="login-message-board__moon" src={`${artwork}moon-frame.png`} alt="" draggable={false} />
        <img className="login-message-board__envelope" src={`${artwork}envelope-frame.png`} alt="" draggable={false} />
        <img className="login-message-board__ribbon" src={`${artwork}ribbon-frame.png`} alt="" draggable={false} />
        <button type="button" className="login-message-board__close" aria-label="關閉留言板" onClick={onClose}>×</button>
        <div className="login-message-board__content">
          <div className="login-message-board__toolbar">
            <button ref={addButton} type="button" className="login-message-board__add" aria-label="新增便箋" onClick={() => {
              setTitle('');
              setSkinId('moonlight');
              setIsOpen(true);
            }}><span aria-hidden="true">(╬ Ò ‸ Ó)</span></button>
          </div>
          {wallError && <p role="status">{wallError}</p>}
          {!messages.length && !wallError && <p>此瀏覽器還沒有便箋。</p>}
          <ul className="login-message-board__grid">
            {messages.map(({ memo, original }) => (
              <li key={memo.id} className="login-message-board__memo" style={paperStyle(memo.skinId)}>
                <div className="login-message-board__memo-text" tabIndex={0} aria-label="便箋內容" role="group">
                  {memo.title && <strong>{memo.title}</strong>}
                  <div>{memo.content}</div>
                </div>
                <MemoDate date={memo.createdAt} />
                <button type="button" className="login-message-board__delete" aria-label="刪除便箋"
                  onClick={() => deleteMemo(memo.id, original)}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {isOpen && (
        <dialog ref={memoDialog} className="login-message-board__modal" aria-labelledby="rune-memo-modal-title"
          onCancel={event => { event.preventDefault(); event.stopPropagation(); closeMemo(); }}>
          <h3 id="rune-memo-modal-title">新增便箋</h3>
          <form onSubmit={save}>
            <label htmlFor="rune-memo-title">標題（選填）</label>
            <input type="text" autoFocus id="rune-memo-title" maxLength={60} value={title} onChange={event => setTitle(event.target.value)} />
            <div className="login-message-board__field-label">
              <label htmlFor="rune-memo-content">留言</label>
              <span id="rune-memo-count">{draft.length} / {limit}</span>
            </div>
            <textarea id="rune-memo-content" aria-describedby="rune-memo-count" maxLength={limit} required rows={4}
              value={draft} onChange={event => {
                onDraftChange(event.target.value);
                setError('');
              }}
              onCompositionStart={() => { composing.current = true; }}
              onCompositionEnd={() => { composing.current = false; }} />
            <fieldset className="login-message-board__skins">
              <legend>便箋樣式</legend>
              {skinIds.map(id => (
                <label key={id}>
                  <input type="radio" name="rune-memo-skin" value={id} checked={id === skinId} onChange={() => setSkinId(id)} />
                  <span className="login-message-board__swatch" style={paperStyle(id)} aria-hidden="true" />
                  {skins[id][0]}
                </label>
              ))}
            </fieldset>
            <div className="login-message-board__actions">
              <p>便箋只保存在此瀏覽器。</p>
              <button type="button" onClick={closeMemo}>取消</button>
              <button type="submit">保存</button>
            </div>
          </form>
          {error && <p className="login-message-board__error" role="alert">{error}</p>}
        </dialog>
      )}
    </dialog>
  );
}
