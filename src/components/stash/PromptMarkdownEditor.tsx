import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { RuneSegmentedControl } from '@/components/ui/rune/RuneControls';
import { renderPromptMarkdown } from '@/utils/markdown';
import { formatPrompt, promptSourceOffset, promptTextareaOffset, updatePromptInput, type PromptFormat, type TextEdit } from '@/features/stash/promptFormatting';
import './PromptMarkdownEditor.css';

const tools: [PromptFormat, string, string, string][] = [
  ['bold', 'B', '粗體', 'emphasis'], ['italic', 'I', '斜體', 'emphasis'],
  ['ul', '• ≡', '項目清單', 'paragraph'], ['ol', '1. ≡', '編號清單', 'paragraph'],
  ['quote', '“', '引用', 'paragraph'], ['divider', '—', '分隔線', 'paragraph'],
  ['code', '‹ ›', '行內程式碼', 'code'], ['fence', '‹/›', '程式碼區塊', 'code'],
];
const paragraphFormats: [PromptFormat, string][] = [
  ['h1', '大標題（H1）'], ['h2', '小標題（H2）'], ['h3', '章節標題（H3）'], ['normal', '正文（Normal）'],
];
type Snapshot = TextEdit & { scroll: number; focus?: boolean };

export function PromptMarkdownEditor({ value, onChange, contentRef, error }: {
  value: string; onChange: (value: string) => void; contentRef: RefObject<HTMLTextAreaElement | null>; error: string;
}) {
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState('');
  const [composing, setComposing] = useState(false);
  const composingRef = useRef(false);
  const history = useRef<{ undo: Snapshot[]; redo: Snapshot[] }>({ undo: [], redo: [] });
  const current = useRef(value);
  const selection = useRef({ start: 0, end: 0 });
  const pending = useRef<Snapshot | null>(null);
  const compositionStart = useRef<Snapshot | null>(null);
  const previewSelection = useRef<Snapshot | null>(null);
  const modeKeyboard = useRef(false);
  const [available, setAvailable] = useState({ undo: false, redo: false });
  const showPreview = preview && !error;
  const html = useMemo(() => showPreview ? renderPromptMarkdown(value) : '', [showPreview, value]);
  const snapshot = (): Snapshot => ({ value: current.current, ...selection.current, scroll: contentRef.current?.scrollTop ?? 0 });
  const rememberSelection = () => {
    const node = contentRef.current;
    if (node) selection.current = { start: promptSourceOffset(current.current, node.selectionStart), end: promptSourceOffset(current.current, node.selectionEnd) };
  };
  const push = (before: Snapshot) => {
    history.current.undo.push(before);
    if (history.current.undo.length > 200) history.current.undo.shift();
    history.current.redo = [];
    setAvailable({ undo: true, redo: false });
  };
  const apply = (next: Snapshot) => {
    current.current = next.value;
    selection.current = { start: next.start, end: next.end };
    pending.current = next;
    onChange(next.value);
    setAvailable({ undo: history.current.undo.length > 0, redo: history.current.redo.length > 0 });
  };
  useLayoutEffect(() => {
    const next = pending.current;
    const node = contentRef.current;
    if (next && node && !showPreview) {
      pending.current = null;
      if (next.focus !== false) node.focus({ preventScroll: true });
      node.setSelectionRange(promptTextareaOffset(next.value, next.start), promptTextareaOffset(next.value, next.end));
      node.scrollTop = next.scroll;
    }
  });
  useLayoutEffect(() => {
    if (error) contentRef.current?.focus({ preventScroll: true });
  }, [error, contentRef]);
  const travel = (direction: 'undo' | 'redo') => {
    if (composingRef.current) return;
    const next = history.current[direction].pop();
    if (!next) return;
    history.current[direction === 'undo' ? 'redo' : 'undo'].push(snapshot());
    apply(next);
  };
  const format = (kind: PromptFormat) => {
    if (showPreview || composingRef.current) return;
    // Native selects can dispatch change without React's onSelect notification.
    // Read the retained textarea range at the operation boundary.
    rememberSelection();
    const before = snapshot();
    const next = formatPrompt(current.current, before.start, before.end, kind);
    setNotice(next.reason ?? '');
    if (next.value === before.value) { contentRef.current?.focus({ preventScroll: true }); return; }
    push(before);
    apply({ ...next, scroll: before.scroll });
  };
  return <div className="prompt-md-editor">
    <div className="prompt-md-toolbar" role="group" aria-label="Markdown 格式工具列">
      <label className="prompt-md-format" title="選擇大標題、小標題、章節標題或正文">
        <span aria-hidden="true"><b>Aa</b> 格式 <small>⌄</small></span>
        <select tabIndex={0} aria-label="段落格式" defaultValue="" disabled={showPreview || composing}
          onChange={(event) => { format(event.target.value as PromptFormat); event.currentTarget.value = ''; }}>
          <option value="" disabled>文字樣式</option>
          {paragraphFormats.map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}
        </select>
      </label>
      {tools.map(([kind, label, name, group], index) => <button key={kind} type="button" className={`prompt-md-tool prompt-md-tool--${kind}`} data-separator={index === 0 || group !== tools[index - 1][3] || undefined}
        aria-label={name} title={name} disabled={showPreview || composing} onMouseDown={(e) => e.preventDefault()} onClick={() => format(kind)}><span aria-hidden="true">{label}</span></button>)}
      <button type="button" className="prompt-md-tool" data-separator aria-label="復原" title="復原（⌘/Ctrl Z）" disabled={showPreview || composing || !available.undo} onMouseDown={(e) => e.preventDefault()} onClick={() => travel('undo')}>↶</button>
      <button type="button" className="prompt-md-tool" aria-label="重做" title="重做（⇧ ⌘/Ctrl Z）" disabled={showPreview || composing || !available.redo} onMouseDown={(e) => e.preventDefault()} onClick={() => travel('redo')}>↷</button>
    </div>
    <div className="prompt-md-meta">
      <label htmlFor="prompt-content">內容<span className="sr-only">（Markdown 原文）</span></label>
      <div className="prompt-md-modes" onPointerDownCapture={() => { modeKeyboard.current = false; }} onKeyDownCapture={() => { modeKeyboard.current = true; }}><RuneSegmentedControl label="Markdown 顯示模式" value={showPreview ? 'preview' : 'source'}
        items={[{ value: 'source', label: '原文', disabled: composing }, { value: 'preview', label: '預覽', disabled: composing }]}
        onChange={(mode) => {
          if (mode === 'source') {
            if (showPreview) { pending.current = { ...(previewSelection.current ?? snapshot()), focus: !modeKeyboard.current }; setPreview(false); }
            else contentRef.current?.focus({ preventScroll: true });
          } else if (!showPreview) { rememberSelection(); previewSelection.current = snapshot(); setPreview(true); }
        }} /></div>
    </div>
    <textarea hidden={showPreview} ref={contentRef} id="prompt-content" value={value} spellCheck rows={14}
      placeholder={'# 標題\n\n輸入 Prompt 原文…'} aria-invalid={Boolean(error)} aria-describedby={error ? 'prompt-content-error' : undefined}
      onSelect={rememberSelection} onBlur={rememberSelection}
      onBeforeInput={() => { if (!composingRef.current) rememberSelection(); }}
      onCompositionStart={() => { rememberSelection(); compositionStart.current = snapshot(); composingRef.current = true; setComposing(true); }}
      onCompositionEnd={(event) => {
        composingRef.current = false; setComposing(false);
        const next = updatePromptInput(current.current, event.currentTarget.value);
        if (compositionStart.current && next !== compositionStart.current.value) push(compositionStart.current);
        compositionStart.current = null; current.current = next; onChange(next); rememberSelection();
      }}
      onChange={(event) => {
        setPreview(false);
        setNotice('');
        const next = updatePromptInput(current.current, event.target.value);
        if (!composingRef.current && next !== current.current) push(snapshot());
        current.current = next; onChange(next); rememberSelection();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || composingRef.current || event.keyCode === 229) return;
        if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
        const key = event.key.toLowerCase();
        if (key === 'z' || (key === 'y' && !event.metaKey)) {
          event.preventDefault(); travel(key === 'y' || event.shiftKey ? 'redo' : 'undo');
        } else if (key === 'b' || key === 'i') {
          event.preventDefault(); rememberSelection(); format(key === 'b' ? 'bold' : 'italic');
        }
      }} />
    {showPreview && <div className="prompt-md-preview prompt-markdown" role="region" aria-label="Markdown 預覽" tabIndex={0} dangerouslySetInnerHTML={{ __html: html || '<p>尚無內容</p>' }} />}
    {notice && !error && <small className="prompt-md-notice" role="status">{notice}</small>}
    {error && <small id="prompt-content-error" className="prompt-field-error">{error}</small>}
  </div>;
}
