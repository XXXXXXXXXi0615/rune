import { useId, useRef, useState } from 'react';

type PromptKind = 'image' | 'html';
const referenceStyle = '請以我附上的圖為主。若是角色，保留辨識特徵；若是物件、動物、圖騰或抽象圖案，沿用它的輪廓、色彩和質感。';
const attachAgain = '如果無法取得剛才的圖片，請提醒我重新附上。';

export function avatarFrameImagePrompt(style = '', color = '') {
  return [
    '想請你幫我做一個正方形的透明頭像框。' + referenceStyle,
    '請讓中央有清楚的透明開口，可以放進頭像。框的裝飾留在四周，不要擋住臉。給我一張透明背景的 PNG，不要白底、棋盤格、文字或浮水印。若沒辦法分開輸出，請告訴我。',
    style || color ? '我另外選了' + [style, color].filter(Boolean).join('、') + '。' : '',
  ].filter(Boolean).join('\n\n');
}

export function avatarFrameHtmlPrompt(alias?: string) {
  return [
    '請根據我們剛才生成的圖片，做一個可單獨打開的頭像框試用頁。' + attachAgain,
    '我想把頭像放進框的開口裡，並能調整位置和大小。請給我完整的 HTML 檔案。手機也可以操作。若圖片載不進來，請提示我重新附圖。',
    alias ? '供對照的圖片名稱：「' + alias + '」。' : '',
  ].filter(Boolean).join('\n\n');
}

interface Props {
  uploadedAlias?: string;
  reference: string;
  onReference: (name: string) => void;
  style: string;
  onStyle: (style: string) => void;
  color: string;
  onColor: (color: string) => void;
}

export function AvatarFramePromptActions({ uploadedAlias, reference, onReference, style, onStyle, color, onColor }: Props) {
  const [notice, setNotice] = useState('');
  const [kind, setKind] = useState<PromptKind>('image');
  const [shownText, setShownText] = useState('');
  const [manual, setManual] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef(0);
  const headingId = useId();
  const promptFor = (choice: PromptKind) => choice === 'image' ? avatarFrameImagePrompt(style, color) : avatarFrameHtmlPrompt(uploadedAlias);
  const show = (choice: PromptKind, button: HTMLButtonElement, text: string, failed = false) => {
    setKind(choice);
    setShownText(text);
    setManual(failed);
    if (!dialog.current?.isConnected) return;
    if (!dialog.current.open) {
      trigger.current = button;
      dialog.current.showModal();
    }
    requestAnimationFrame(() => {
      if (!dialog.current?.open) return;
      field.current?.focus({ preventScroll: true });
      if (failed) field.current?.select();
    });
  };
  const copy = async (choice: PromptKind, button: HTMLButtonElement, text = promptFor(choice)) => {
    const current = ++request.current;
    setNotice('');
    try {
      await navigator.clipboard.writeText(text);
      if (current !== request.current) return;
      setManual(false);
      setNotice(choice === 'image' ? '已複製 · 請一併附上原圖' : '已複製');
    } catch {
      if (current === request.current) show(choice, button, text, true);
    }
  };

  return <section className="avatar-frame-prompts" aria-label="AI 創作 Prompt">
    <div className="avatar-frame-prompt-row">
      <button type="button" data-avatar-frame-copy="image" onClick={event => void copy('image', event.currentTarget)}>複製圖片 Prompt</button>
      <button type="button" data-avatar-frame-view="image" aria-haspopup="dialog" aria-label="查看完整圖片 Prompt" onClick={event => show('image', event.currentTarget, promptFor('image'))}>查看全文</button>
    </div>
    <div className="avatar-frame-prompt-row">
      <button type="button" data-avatar-frame-copy="html" onClick={event => void copy('html', event.currentTarget)}>複製 HTML Prompt</button>
      <button type="button" data-avatar-frame-view="html" aria-haspopup="dialog" aria-label="查看完整 HTML Prompt" onClick={event => show('html', event.currentTarget, promptFor('html'))}>查看全文</button>
    </div>
    <p>圖片可直接匯入。HTML 是獨立試用的選做項目。</p>
    <p>{uploadedAlias ? '若換了 AI 或對話，請重新附圖。' : '可接續原本的 AI 對話。若 AI 看不到圖片，請重新附圖。'}</p>
    <details className="avatar-frame-reference">
      <summary tabIndex={0}>參考圖與風格</summary>
      <label className="avatar-frame-upload">選擇參考圖<input aria-label="選擇參考圖" type="file" accept="image/png,image/webp,image/jpeg" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type) || !file.size || file.size > 4 * 1024 * 1024) {
          setNotice('請選擇 4 MB 以內的 PNG、WebP 或 JPEG 圖片。');
          return;
        }
        onReference(file.name);
        setNotice('');
      }} /></label>
      <p>{reference ? `本機已選取 ${reference}。請一併附上原圖。` : '請一併附上原圖。'}</p>
      <label>生成風格<select value={style} onChange={event => onStyle(event.target.value)}>
        <option value="">依參考圖</option><option>細線手繪</option><option>極簡幾何</option><option>月光像素</option>
      </select></label>
      <label>生成配色<input type="color" value={color || '#c9a46a'} onChange={event => onColor(event.target.value)} /></label>
      {color && <button type="button" onClick={() => onColor('')}>依參考圖配色</button>}
    </details>
    <p role="status" aria-label="Prompt 狀態">{notice}</p>
    <dialog ref={dialog} className="avatar-frame-prompt-dialog" aria-labelledby={headingId}
      onKeyDown={event => event.stopPropagation()} onClose={() => {
        if (dialog.current?.open) return;
        setShownText('');
        trigger.current?.focus({ preventScroll: true });
      }}>
      {shownText && <>
        <h3 id={headingId}>完整 Prompt</h3>
        <textarea ref={field} aria-label="完整 Prompt" readOnly value={shownText} />
        <p role="status">{manual ? '複製未成功。請手動複製已選取的文字。' : notice}</p>
        <div className="avatar-frame-prompt-row">
          <button type="button" onClick={event => void copy(kind, event.currentTarget, shownText)}>複製全文</button>
          <button type="button" onClick={() => dialog.current?.close()}>收合文字</button>
        </div>
      </>}
    </dialog>
  </section>;
}
