import type { CSSProperties, ReactNode } from 'react';
import { useBubbleSkinUrl } from '@/features/chat/bubbleSkin/bubbleSkinAssets';
import { bubblePresentationStyleVars, resolveMessageBubblePresentation, shouldShowCssTail } from '@/features/chat/bubbleSkin/resolveMessageBubblePresentation';
import { chatThemeStyle, contrastRatio, type ChatTheme } from '@/store/useChatThemeStore';

export const bubbleSceneNames = { theme: '主題背景', moon: '月光', dusk: '暮色', stars: '星塵' };
export interface BubblePreviewSettings {
  backdrop: keyof typeof bubbleSceneNames;
  lighting: 'app' | 'light' | 'dark';
  textScale: number;
}
export const defaultBubblePreview: BubblePreviewSettings = { backdrop: 'theme', lighting: 'app', textScale: 100 };

const samples: { self: boolean; content: ReactNode; receipt?: string }[] = [
  { self: false, content: '你有空的時候，我們再聊。' },
  { self: true, content: '好，我看到了。', receipt: '已讀' },
  { self: false, content: <>這是第二行的排版示範。<br />可以試著選取 <code>hello()</code>，或查看<a href="#cts-link-example" onClick={event => {
    event.preventDefault();
    document.getElementById('cts-link-example')?.focus();
  }}>連結示例</a>。</> },
  { self: true, content: '這是一則長訊息，用來觀察氣泡在手機與桌面如何隨著內容伸縮。即使字體放大，長行也應自然換行：ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789。', receipt: '已送出' },
  { self: true, content: '我再補上一句。', receipt: '傳送中' },
];

function SampleBubble({ theme, sample, index }: { theme: ChatTheme; sample: typeof samples[number]; index: number }) {
  const presentation = resolveMessageBubblePresentation({ theme, isSelf: sample.self, isGroup: false, messageType: 'text', position: 'only' });
  const image = presentation.image;
  const url = useBubbleSkinUrl(image && !image.cssFallback ? image.source : undefined);
  const skin = image && !image.cssFallback && url;
  const vars = skin ? { ...bubblePresentationStyleVars(presentation), '--bubble-skin-image': `url("${url}")` } as CSSProperties : undefined;
  return <div className={`message-row ${sample.self ? 'me' : 'friend'}`}>
    <div className="message-bubble" data-bubble-skin={skin ? 'image' : 'css'}
      data-bubble-skin-orientation={presentation.orientation}
      data-bubble-skin-mirrored={skin && image?.mirrored ? '1' : undefined}
      data-bubble-skin-hide-tail={skin && !shouldShowCssTail(presentation) ? 'true' : undefined} style={vars}>
      <div className="text-bubble-content">{sample.content}</div>
    </div>
    <div className="cts-sample-meta"><time dateTime={`08:0${index}`}>08:0{index}</time>{sample.receipt && <span>{sample.receipt}</span>}</div>
  </div>;
}

export function BubbleStudioPreview({ theme, name, settings, onSettings }: {
  theme: ChatTheme;
  name: string;
  settings: BubblePreviewSettings;
  onSettings: (settings: BubblePreviewSettings) => void;
}) {
  const background = settings.backdrop === 'theme' && theme.background.mode === 'solid' ? theme.background.color : null;
  const metaInk = background && contrastRatio('#e3edf7', background) > contrastRatio('#24344a', background) ? '#e3edf7' : '#24344a';
  const sceneStyle = {
    ...chatThemeStyle({ ...theme, runeDefault: false }),
    fontSize: `${settings.textScale / 100}rem`,
    ...(background ? { '--cts-scene-ink': metaInk } : {}),
  } as CSSProperties;
  return <aside className="cts-preview cts-simulator" aria-label="即時預覽">
    <header><span>即時預覽</span><small>{name}</small></header>
    <div className="cts-scene-options">
      <label>背景<select value={settings.backdrop} onChange={event => onSettings({ ...settings, backdrop: event.target.value as BubblePreviewSettings['backdrop'] })}>
        {Object.entries(bubbleSceneNames).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>
      <label>明暗<select value={settings.lighting} onChange={event => onSettings({ ...settings, lighting: event.target.value as BubblePreviewSettings['lighting'] })}>
        <option value="app">跟隨 Rune</option><option value="light">亮色</option><option value="dark">暗色</option>
      </select></label>
      <label>文字<select value={settings.textScale} onChange={event => onSettings({ ...settings, textScale: Number(event.target.value) })}>
        {[100, 125, 150, 200].map(size => <option key={size} value={size}>{size}%</option>)}
      </select></label>
    </div>
    <div className="cts-preview-messages cts-scene" data-chat-theme-active="true"
      data-backdrop={settings.backdrop} data-lighting={settings.lighting}
      style={sceneStyle}>
      {samples.map((sample, index) => <SampleBubble key={index} sample={sample} index={index} theme={theme} />)}
      <small id="cts-link-example" tabIndex={-1}>連結示例 · 範例訊息僅用於預覽</small>
    </div>
    <p className="cts-ai-disclaimer">AI 生成結果可能有所差異；請確認素材使用權、透明背景與實際顯示效果。</p>
  </aside>;
}
