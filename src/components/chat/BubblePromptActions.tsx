import { useId, useRef, useState } from 'react';
import type { ChatBubbleFill, ChatTheme } from '@/store/useChatThemeStore';
import { bubbleSceneNames, type BubblePreviewSettings } from './BubbleStudioPreview';
import { BubbleStaticHtmlPreview } from './BubbleStaticHtmlPreview';

type Kind = 'image' | 'html';
const referenceStyle = '請以我附上的圖為主。若是角色，保留辨識特徵；若是物件、動物、圖騰或抽象圖案，沿用它的輪廓、色彩和質感。';
const attachAgain = '如果無法取得剛才的圖片，請提醒我重新附上。';
const materials = { solid: '純色', gradient: '漸層', glass: '玻璃' };
const fillColors = (fill: ChatBubbleFill) => fill.kind === 'solid' ? fill.color : fill.kind === 'glass' ? fill.baseColor : `${fill.colorA} / ${fill.colorB}`;

export function bubblePrompt(kind: Kind, theme: ChatTheme, preview: BubblePreviewSettings, includeStyle: boolean, includeColors: boolean) {
  const { myBubble, agentBubble, bubbleSkin } = theme;
  const choices = [];
  if (includeStyle) choices.push(`我方${materials[myBubble.fill.kind]}、對方${materials[agentBubble.fill.kind]}`);
  if (includeColors) choices.push('我的氣泡 ' + fillColors(myBubble.fill) + '、對方氣泡 ' + fillColors(agentBubble.fill));
  const chosenStyle = choices.length ? '我另外選了 ' + choices.join('，') + '。請在保留參考圖特色的前提下使用。' : '';
  if (kind === 'image') return [
    '想請你幫我做兩張空白聊天氣泡，一張是我的，一張是對方的。' + referenceStyle,
    '請讓兩邊容易分辨，中央留出放長文字的空間。分別給我透明背景的 PNG，別加文字、人物或聊天截圖。若有裝飾，請另外給我，讓我能選擇是否使用。',
    chosenStyle,
  ].filter(Boolean).join('\n\n');

  const names = [];
  if (bubbleSkin?.mode === 'image') {
    const self = bubbleSkin.mirror.rightAsset || bubbleSkin.source;
    const other = bubbleSkin.mirror.leftAsset;
    if (self.kind === 'asset' && self.assetId) names.push('我的氣泡「bubble-self」');
    if (other?.kind === 'asset' && other.assetId) names.push('對方的氣泡「bubble-other」');
  }
  return [
    '請根據我們剛才生成的圖片，做一個可以單獨打開的聊天氣泡示範。' + attachAgain,
    '圖片用來參考外觀或做裝飾，文字和連結請用網頁本身呈現。請讓我的氣泡和對方的氣泡都能跟著文字伸縮，長文會換行，連結可以點，程式碼可以選取。請放幾句虛構訊息示範時間、傳送和已讀，讓手機、桌面及明暗背景都看得清楚。請給我完整的 HTML 檔案。',
    [chosenStyle, preview.backdrop !== 'theme' ? '想試「' + bubbleSceneNames[preview.backdrop] + '」背景。' : '', preview.textScale !== 100 ? '文字請放大到 ' + preview.textScale + '%。' : ''].join(''),
    names.length ? '供對照的圖片名稱：' + names.join('、') + '。' : '',
  ].filter(Boolean).join('\n\n');
}

export function BubblePromptActions({ theme, preview }: { theme: ChatTheme; preview: BubblePreviewSettings }) {
  const [includeStyle, setIncludeStyle] = useState(false);
  const [includeColors, setIncludeColors] = useState(false);
  const [notice, setNotice] = useState('');
  const [shownText, setShownText] = useState('');
  const [manual, setManual] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef(0);
  const title = useId();

  const show = (text: string, button: HTMLButtonElement, failed = false) => {
    const element = dialog.current;
    if (!element?.isConnected) return;
    setShownText(text);
    setManual(failed);
    if (!element.open) {
      trigger.current = button;
      element.showModal();
    }
    requestAnimationFrame(() => {
      if (!element.open) return;
      field.current?.focus();
      if (failed) field.current?.select();
    });
  };
  const copy = async (text: string, button: HTMLButtonElement, attach = false) => {
    const token = ++request.current;
    setNotice('');
    try {
      await navigator.clipboard.writeText(text);
      if (token !== request.current) return;
      setManual(false);
      setNotice(attach ? '已複製 · 請一併附上原圖' : '已複製');
    } catch {
      if (token === request.current) show(text, button, true);
    }
  };

  return <section className="cts-prompt-actions" aria-label="AI 創作 Prompt">
    {(['image', 'html'] as const).map(kind => {
      const label = kind === 'image' ? '圖片' : 'HTML';
      const text = bubblePrompt(kind, theme, preview, includeStyle, includeColors);
      return <div className="cts-prompt-row" key={kind}>
        <button type="button" onClick={event => void copy(text, event.currentTarget, kind === 'image')}>{kind === 'image' ? '複製圖片 Prompt' : '複製 HTML Prompt'}</button>
        <button type="button" aria-haspopup="dialog" aria-label={`查看完整${label} Prompt`} onClick={event => show(text, event.currentTarget)}>查看全文</button>
      </div>;
    })}
    <p>圖片可匯入「氣泡外觀」。HTML 是獨立示範的選用項目。</p>
    <p>若 AI 看不到參考圖或剛才生成的圖片，請一併附上。</p>
    <details>
      <summary tabIndex={0}>加入目前風格或配色</summary>
      <label><input type="checkbox" checked={includeStyle} onChange={event => setIncludeStyle(event.target.checked)} />目前材質</label>
      <label><input type="checkbox" checked={includeColors} onChange={event => setIncludeColors(event.target.checked)} />目前配色</label>
    </details>
    <BubbleStaticHtmlPreview />
    <p role="status">{notice}</p>
    <dialog className="cts-prompt-dialog" ref={dialog} aria-labelledby={title} onKeyDown={event => event.stopPropagation()} onClose={() => {
      if (dialog.current?.open) return;
      setShownText('');
      trigger.current?.focus({ preventScroll: true });
    }}>
      {shownText && <>
        <h3 id={title}>完整 Prompt</h3>
        <textarea ref={field} aria-label="完整 Prompt" readOnly value={shownText} />
        <p role="status">{manual ? '複製未成功。請手動複製已選取的文字。' : notice}</p>
        <div className="cts-prompt-row">
          <button type="button" onClick={event => void copy(shownText, event.currentTarget)}>複製全文</button>
          <button type="button" onClick={() => dialog.current?.close()}>收合文字</button>
        </div>
      </>}
    </dialog>
  </section>;
}
