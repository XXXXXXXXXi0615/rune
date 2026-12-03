import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BubbleStudioPreview, defaultBubblePreview } from './BubbleStudioPreview';
import { BubblePromptActions } from './BubblePromptActions';
import { BubbleSkinStudioSection, type BubbleSkinStudioHandle } from '@/components/chat/BubbleSkinStudioSection';
import type { ChatBubbleSkin } from '@/features/chat/bubbleSkin/types';
import { useRuneStashStore, type RuneStashPaletteItem } from '@/features/stash/useRuneStashStore';
import type { ChatThemeDraftSeed } from '@/features/stash/chatThemeDraftBridge';
import { approximateBubbleColor, contrastRatio, CURATED_CHAT_THEME_PRESETS, type ChatBubbleFill, type ChatBubbleStyle, type ChatTheme, useChatThemeStore } from '@/store/useChatThemeStore';
import { useCompanionPetStore } from '@/store/useCompanionPetStore';
import './ChatThemeStudio.css';

interface Props { open: boolean; onClose: () => void; seed?: ChatThemeDraftSeed | null; openPaletteMapping?: boolean }
type Target = 'myBubble' | 'agentBubble';
type ColorField = 'solid' | 'gradientA' | 'gradientB' | 'glassBase' | 'border' | 'text' | 'background' | 'accent';

const themeDisplayName = (name: string) => ({ 'Rune Default': 'Rune 預設', 'Custom Theme': '自訂主題', 'Rune Stash Draft': '素材庫配色草稿', 'Moonmilk Glass': '月乳玻璃', 'Ice Current': '冰藍流光', 'Quiet Gradient': '靜謐漸層' }[name] ?? name);

const validHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value.trim());
const colorInput = (value: string) => validHex(value) ? value : '#000000';

function fillColor(fill: ChatBubbleFill, field: ColorField): string {
  if (field === 'text' || field === 'border') return '#000000';
  if (fill.kind === 'solid') return fill.color;
  if (fill.kind === 'gradient') return field === 'gradientB' ? fill.colorB : fill.colorA;
  return fill.baseColor;
}

function BubbleControls({ label, value, onChange, onChoose }: { label: string; value: ChatBubbleStyle; onChange: (value: ChatBubbleStyle) => void; onChoose: (field: ColorField) => void }) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const updateFill = (patch: Partial<ChatBubbleFill>) => onChange({ ...value, fill: { ...value.fill, ...patch } as ChatBubbleFill });
  const setKind = (kind: ChatBubbleFill['kind']) => {
    if (kind === 'solid') updateFill({ kind, color: fillColor(value.fill, 'solid'), alpha: .82 });
    if (kind === 'gradient') updateFill({ kind, colorA: fillColor(value.fill, 'gradientA'), colorB: '#89B8C2', angle: 135, stopA: 0, stopB: 100, alphaA: .9, alphaB: .9 });
    if (kind === 'glass') updateFill({ kind, baseColor: fillColor(value.fill, 'glassBase'), alpha: .52, blur: 18, saturation: 1.06, borderColor: value.borderColor, borderAlpha: .45, borderWidth: 1 });
  };
  const colorControl = (labelText: string, field: ColorField, valueText: string, onValue: (next: string) => void) => <div className="cts-color-control"><label><span>{labelText}</span><span><input type="color" value={colorInput(valueText)} onChange={(event) => onValue(event.target.value.toUpperCase())}/><input aria-label={`${label} ${labelText} HEX`} value={valueText} onChange={(event) => onValue(event.target.value.toUpperCase())}/></span></label><button type="button" onClick={() => onChoose(field)}>從素材庫選色</button></div>;
  const range = (labelText: string, valueNumber: number, min: number, max: number, step: number, onValue: (next: number) => void) => <label className="cts-range"><span>{labelText}<output>{valueNumber}</output></span><input aria-label={`${label} ${labelText}`} type="range" min={min} max={max} step={step} value={valueNumber} onChange={(event) => onValue(Number(event.target.value))}/></label>;
  const approximate = approximateBubbleColor(value.fill);
  const ratio = contrastRatio(value.textColor, approximate);
  const opacityValue = value.fill.kind === 'gradient' ? value.fill.alphaA : value.fill.alpha;
  const setOpacity = (next: number) => {
    if (value.fill.kind === 'gradient') updateFill({ alphaA: next });
    else updateFill({ alpha: next });
  };
  return <section className="cts-bubble-section" aria-label={label}>
    <header><h3>{label}</h3><span className={ratio >= 4.5 ? 'is-good' : 'is-low'}>{ratio >= 4.5 ? '對比清晰' : '對比不足'} · {ratio.toFixed(1)}:1</span></header>
    <div className="cts-segments" role="group" aria-label={`${label}填色方式`}>
      {(['solid', 'gradient', 'glass'] as const).map((kind) => <button type="button" key={kind} className={value.fill.kind === kind ? 'is-active' : ''} onClick={() => setKind(kind)}>{{ solid: '純色', gradient: '漸層', glass: '玻璃' }[kind]}</button>)}
    </div>
    {value.fill.kind === 'solid' && <>{colorControl('顏色', 'solid', value.fill.color, (color) => updateFill({ color }))}{range('背景透明度', value.fill.alpha, .14, 1, .01, setOpacity)}</>}
    {value.fill.kind === 'gradient' && <>{colorControl('起始顏色', 'gradientA', value.fill.colorA, (colorA) => updateFill({ colorA }))}{colorControl('結束顏色', 'gradientB', value.fill.colorB, (colorB) => updateFill({ colorB }))}{range('透明度', opacityValue, 0, 1, .01, setOpacity)}</>}
    {value.fill.kind === 'glass' && <>{colorControl('底色', 'glassBase', value.fill.baseColor, (baseColor) => updateFill({ baseColor }))}{range('背景透明度', value.fill.alpha, .14, .82, .01, setOpacity)}</>}
    <button type="button" className="cts-advanced-toggle" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((openState) => !openState)}>{advancedOpen ? '收起進階調整' : '更多外觀調整'}</button>
    {advancedOpen && <div className="cts-advanced">
      {value.fill.kind === 'gradient' && <>{range('角度', value.fill.angle, 0, 360, 1, (angle) => updateFill({ angle }))}{range('起始色位置', value.fill.stopA, 0, 100, 1, (stopA) => updateFill({ stopA }))}{range('結束色位置', value.fill.stopB, 0, 100, 1, (stopB) => updateFill({ stopB }))}{range('結束色透明度', value.fill.alphaB, 0, 1, .01, (alphaB) => updateFill({ alphaB }))}</>}
      {value.fill.kind === 'glass' && <>{range('背景模糊', value.fill.blur, 0, 28, 1, (blur) => updateFill({ blur }))}{range('飽和度', value.fill.saturation, .8, 1.25, .01, (saturation) => updateFill({ saturation }))}{colorControl('玻璃邊框顏色', 'border', value.fill.borderColor, (borderColor) => updateFill({ borderColor }))}{range('玻璃邊框透明度', value.fill.borderAlpha, 0, 1, .01, (borderAlpha) => updateFill({ borderAlpha }))}{range('玻璃邊框寬度', value.fill.borderWidth, 0, 4, .5, (borderWidth) => updateFill({ borderWidth }))}</>}
      {colorControl('文字顏色', 'text', value.textColor, (textColor) => onChange({ ...value, textColor }))}
      <button type="button" className="cts-auto-contrast" onClick={() => onChange({ ...value, textColor: contrastRatio('#FFFFFF', approximate) >= contrastRatio('#171515', approximate) ? '#FFFFFF' : '#171515' })}>自動調整文字對比</button>
      {colorControl('邊框顏色', 'border', value.borderColor, (borderColor) => onChange({ ...value, borderColor }))}
      {range('邊框透明度', value.borderAlpha, 0, 1, .01, (borderAlpha) => onChange({ ...value, borderAlpha }))}
      {range('邊框寬度', value.borderWidth, 0, 4, .5, (borderWidth) => onChange({ ...value, borderWidth }))}
      {range('圓角', value.radius, 4, 28, 1, (radius) => onChange({ ...value, radius }))}
    </div>}
  </section>;
}

export function ChatThemeStudio({ open, onClose, seed = null, openPaletteMapping = false }: Props) {
  const currentTheme = useChatThemeStore((state) => state.currentTheme);
  const savedThemes = useChatThemeStore((state) => state.savedThemes);
  const recentColors = useChatThemeStore((state) => state.recentColors);
  const updateCurrent = useChatThemeStore((state) => state.updateCurrent);
  const setCurrent = useChatThemeStore((state) => state.setCurrent);
  const rememberColor = useChatThemeStore((state) => state.rememberColor);
  const stashItems = useRuneStashStore((state) => state.items);
  const [tab, setTab] = useState<'myBubble' | 'agentBubble' | 'background' | 'saved' | 'skin'>('myBubble');
  const [picker, setPicker] = useState<{ target: Target | 'theme'; field: ColorField } | null>(null);
  const [search, setSearch] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mapping, setMapping] = useState<string[]>([]);
  const [draftTheme, setDraftTheme] = useState<ChatTheme | null>(null);
  const [seedCleared, setSeedCleared] = useState(false);
  const skinEditor = useRef<BubbleSkinStudioHandle>(null);
  const [controlWidth, setControlWidth] = useState(380);
  const [previewSettings, setPreviewSettings] = useState(defaultBubblePreview);
  const splitStart = useRef(380);
  const [useError, setUseError] = useState('');
  const [skinDraft, setSkinDraft] = useState<ChatBubbleSkin>({ mode: 'css' });
  const [skinBaseline, setSkinBaseline] = useState<ChatBubbleSkin | undefined>();
  const studioRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    // The blocking Studio consumes the entire canonical app canvas, so there
    // is no legal relocation target. Use the existing transient overlay seam;
    // persisted position and page-level visibility policy remain untouched.
    useCompanionPetStore.getState().setTransientHidden(true);
    return () => useCompanionPetStore.getState().setTransientHidden(false);
  }, [open]);
  useEffect(() => {
    if (!open || !seed) { setDraftTheme(null); return; }
    const colors = seed.colors.filter(validHex).map((color) => color.toUpperCase());
    if (!colors.length) { setDraftTheme(null); return; }
    const draft = structuredClone(useChatThemeStore.getState().currentTheme);
    draft.id = crypto.randomUUID();
    draft.name = 'Rune Stash Draft';
    draft.runeDefault = false;
    draft.updatedAt = Date.now();
    draft.myBubble = { ...draft.myBubble, fill: colors.length === 1
      ? { kind: 'solid', color: colors[0], alpha: 1 }
      : { kind: 'gradient', colorA: colors[0], colorB: colors[1], angle: 135, stopA: 0, stopB: 100, alphaA: .9, alphaB: .9 } };
    setDraftTheme(draft);
    setSeedCleared(false);
    setTab('myBubble');
    setMapping(colors);
    setPaletteOpen(openPaletteMapping);
  }, [open, seed, openPaletteMapping]);
  useEffect(() => {
    if (!open) return;
    setPreviewSettings(defaultBubblePreview);
    const canonical = useChatThemeStore.getState().currentTheme.bubbleSkin;
    setSkinBaseline(canonical ? structuredClone(canonical) : undefined);
    setSkinDraft(canonical ? structuredClone(canonical) : { mode: 'css' });
  }, [open]);
  useEffect(() => { if (!open) return; studioRef.current?.querySelector<HTMLElement>('button,input,select')?.focus(); const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { picker ? setPicker(null) : closeRef.current(); return; } if (event.key !== 'Tab') return; const focusable=Array.from(studioRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]')||[]).filter((node)=>node.getClientRects().length>0); if (!focusable.length) return; const first=focusable[0],last=focusable[focusable.length-1]; if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();} }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, [open, picker]);
  const colors = useMemo(() => stashItems.filter((item) => item.type === 'color'), [stashItems]);
  const palettes = useMemo(() => stashItems.filter((item): item is RuneStashPaletteItem => item.type === 'palette'), [stashItems]);
  const filteredColors = colors.filter((item) => `${item.title || ''} ${item.value} ${item.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  if (!open) return null;
  const baseTheme = draftTheme ?? currentTheme;
  const theme = tab === 'skin' ? { ...baseTheme, bubbleSkin: skinDraft } : baseTheme;
  const patchTheme = (patch: Partial<Pick<ChatTheme, 'myBubble' | 'agentBubble' | 'background' | 'accent'>>) => {
    if (!seed) { updateCurrent(patch); return; }
    setDraftTheme((value) => value ? { ...value, ...patch, updatedAt: Date.now() } : value);
  };
  const applyColor = (color: string) => {
    rememberColor(color);
    if (!picker) return;
    if (picker.target === 'theme') {
      if (picker.field === 'background') patchTheme({ background: { mode: 'solid', color } });
      if (picker.field === 'accent') patchTheme({ accent: color });
    } else {
      const style = theme[picker.target];
      if (picker.field === 'text') patchTheme({ [picker.target]: { ...style, textColor: color } });
      else if (picker.field === 'border') patchTheme({ [picker.target]: { ...style, borderColor: color } });
      else if (style.fill.kind === 'solid') patchTheme({ [picker.target]: { ...style, fill: { ...style.fill, color } } });
      else if (style.fill.kind === 'gradient') patchTheme({ [picker.target]: { ...style, fill: { ...style.fill, [picker.field === 'gradientB' ? 'colorB' : 'colorA']: color } } });
      else patchTheme({ [picker.target]: { ...style, fill: { ...style.fill, baseColor: color } } });
    }
    setPicker(null);
  };
  const choosePalette = (item: RuneStashPaletteItem) => { setPaletteOpen(true); setMapping(item.colorIds.map((id) => colors.find((color) => color.id === id)?.value).filter(Boolean) as string[]); };
  const applyPalette = () => {
    if (!mapping.length) return;
    const at = (index: number) => mapping[index % mapping.length];
    patchTheme({ background: { mode: 'solid', color: at(0) }, myBubble: { ...theme.myBubble, fill: { kind: 'gradient', colorA: at(1), colorB: at(2), angle: 135, stopA: 0, stopB: 100, alphaA: .9, alphaB: .9 } }, agentBubble: { ...theme.agentBubble, fill: { kind: 'solid', color: at(3), alpha: .82 } }, accent: at(4) });
    setPaletteOpen(false);
  };
  const applyTheme = () => {
    setUseError('');
    try {
      const changedSkin = JSON.stringify(skinDraft) !== JSON.stringify(skinBaseline ?? { mode: 'css' });
      if ((changedSkin || skinEditor.current?.hasPending()) && !skinEditor.current?.save()) { setTab('skin'); return; }
      if (seed && draftTheme) setCurrent({ ...draftTheme, ...(changedSkin ? { bubbleSkin: structuredClone(skinDraft) } : {}) });
      onClose();
    } catch { setUseError('套用未完成，請檢查目前主題；編輯內容仍保留。'); }
  };
  return createPortal(<div className="cts-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={studioRef} className={`cts-studio${tab === 'skin' ? ' is-skin-tab' : ''}`} role="dialog" aria-modal="true" aria-label="聊天外觀編輯器" data-pet-safe-region="critical">
      <header className="cts-header"><div><small>Rune 聊天外觀</small><h2>聊天氣泡工作台</h2>{seed && !seedCleared && <p className="cts-provenance">來自 Rune Stash · {seed.colors.map((hex) => colors.find((item) => item.value.toUpperCase() === hex)?.title || hex).join(' · ')}</p>}</div><button type="button" onClick={onClose} aria-label="關閉">×</button></header>
      <div className="cts-layout" style={{ '--cts-control-width': `${controlWidth}px` } as React.CSSProperties}>
        <BubbleStudioPreview theme={theme} name={themeDisplayName(theme.name)} settings={previewSettings} onSettings={setPreviewSettings} />
        <div className="cts-splitter" role="separator" aria-label="調整設定與預覽寬度" aria-orientation="vertical" aria-valuemin={300} aria-valuemax={520} aria-valuenow={controlWidth} tabIndex={0}
          onPointerDown={event => { splitStart.current = controlWidth; event.currentTarget.dataset.startX = String(event.clientX); event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; setControlWidth(Math.max(300, Math.min(520, splitStart.current + Number(event.currentTarget.dataset.startX) - event.clientX))); }}
          onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
          onPointerCancel={event => { setControlWidth(splitStart.current); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
          onKeyDown={event => { if (['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) { event.preventDefault(); setControlWidth(width => event.key === 'Home' ? 300 : event.key === 'End' ? 520 : Math.max(300, Math.min(520, width + (event.key === 'ArrowLeft' ? 20 : -20)))); } }} />
        <div className="cts-controls">
          <BubblePromptActions theme={theme} preview={previewSettings} />
          <p className="cts-save-hint">色彩與背景會即時套用到聊天；圖片氣泡外觀需按「儲存」或「使用」。喜歡的配色可在「已存主題」保存。</p>
          <nav className="cts-tabs" aria-label="編輯區域">{([['myBubble','我的氣泡'],['agentBubble','對方的氣泡'],['background','聊天背景'],['skin','氣泡外觀'],['saved','已存主題']] as const).map(([id,label]) => <button type="button" key={id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>{label}</button>)}</nav>
          {seed && <div className="cts-seed-actions"><button type="button" onClick={() => { const original=structuredClone(useChatThemeStore.getState().currentTheme); setDraftTheme(original); setMapping([]); setPaletteOpen(false); setSeedCleared(true); }}>清除帶入色</button><button type="button" className="is-primary" onClick={() => { if (draftTheme) setCurrent(draftTheme); onClose(); }}>套用主題</button></div>}
          {tab === 'myBubble' && <BubbleControls label="我的氣泡" value={theme.myBubble} onChange={(myBubble) => patchTheme({ myBubble })} onChoose={(field) => setPicker({ target: 'myBubble', field })}/>}
          {tab === 'agentBubble' && <BubbleControls label="對方的氣泡" value={theme.agentBubble} onChange={(agentBubble) => patchTheme({ agentBubble })} onChoose={(field) => setPicker({ target: 'agentBubble', field })}/>}
          {tab === 'background' && <section className="cts-bubble-section"><h3>聊天背景</h3><div className="cts-segments"><button type="button" className={theme.background.mode === 'current' ? 'is-active' : ''} onClick={() => patchTheme({ background: { ...theme.background, mode: 'current' } })}>沿用目前聊天背景</button><button type="button" className={theme.background.mode === 'solid' ? 'is-active' : ''} onClick={() => patchTheme({ background: { ...theme.background, mode: 'solid' } })}>純色背景</button></div>{theme.background.mode === 'solid' && <div className="cts-color-control"><label><span>背景顏色</span><input aria-label="背景顏色 HEX" value={theme.background.color} onChange={(event) => patchTheme({ background: { mode: 'solid', color: event.target.value.toUpperCase() } })}/></label><button type="button" onClick={() => setPicker({ target: 'theme', field: 'background' })}>從素材庫選色</button></div>}<p className="cts-approx">桌布對比僅為估算，未逐像素分析動態圖片。</p></section>}
          <div hidden={tab !== 'skin'} inert={tab !== 'skin'}><BubbleSkinStudioSection ref={skinEditor} value={skinDraft} savedSkin={skinBaseline} onDraft={setSkinDraft} onCancel={() => setSkinDraft(skinBaseline ? structuredClone(skinBaseline) : { mode: 'css' })} onSave={() => { const saved = structuredClone(skinDraft); updateCurrent({ bubbleSkin: saved }); setSkinBaseline(saved); }}/></div>
          {tab === 'saved' && <section className="cts-saved">
            <div className="cts-presets" role="group" aria-label="精選主題">
              <h4>精選主題</h4>
              <div className="cts-preset-grid">
                {CURATED_CHAT_THEME_PRESETS.map((preset) => <button type="button" key={preset.id} className="cts-preset-card" onClick={() => seed ? setDraftTheme(preset.create()) : useChatThemeStore.getState().setCurrent(preset.create())}>
                  <strong>{themeDisplayName(preset.label)}</strong>
                  <small>套用後可繼續編輯</small>
                </button>)}
              </div>
            </div>
            <button type="button" onClick={() => { if (seed && draftTheme) setCurrent(draftTheme); useChatThemeStore.getState().save(prompt('主題名稱') || undefined); if (seed) onClose(); }}>儲存目前主題</button><button type="button" onClick={() => seed ? setDraftTheme(CURATED_CHAT_THEME_PRESETS[0].create()) : useChatThemeStore.getState().reset()}>恢復 Rune 預設外觀</button>{savedThemes.map((savedTheme) => <article key={savedTheme.id}><strong>{themeDisplayName(savedTheme.name)}</strong><div><button type="button" onClick={() => useChatThemeStore.getState().setActive(savedTheme.id)}>使用此主題</button><button type="button" onClick={() => useChatThemeStore.getState().duplicate(savedTheme.id)}>複製主題</button><button type="button" onClick={() => useChatThemeStore.getState().rename(savedTheme.id, prompt('新的主題名稱', savedTheme.name) || savedTheme.name)}>重新命名</button><button type="button" onClick={() => useChatThemeStore.getState().deleteTheme(savedTheme.id)}>刪除主題</button></div></article>)}</section>}
        </div>
      </div>
      <footer className="cts-use-footer"><span role="status">{useError}</span><button type="button" disabled={Boolean(picker) || paletteOpen} onClick={applyTheme}>使用</button></footer>
      {picker && <div className="cts-picker" role="dialog" aria-modal="true" aria-label="從素材庫選色" data-pet-safe-region="critical"><header><h3>從素材庫選色</h3><button type="button" onClick={() => setPicker(null)} aria-label="關閉素材選色器">×</button></header><input autoFocus aria-label="搜尋素材庫" placeholder="搜尋名稱、色碼或標籤" value={search} onChange={(event) => setSearch(event.target.value)}/>{recentColors.length > 0 && <section><h4>最近使用</h4><div className="cts-swatches">{recentColors.map((color) => <button type="button" key={color} onClick={() => applyColor(color)} style={{ background: color }} aria-label={`使用 ${color}`}/>)}</div></section>}<section><h4>顏色素材</h4><div className="cts-color-list">{filteredColors.map((item) => <button type="button" key={item.id} onClick={() => applyColor(item.value)}><i style={{ background: item.value }}/><span>{item.title || item.value}<small>{item.value} {item.tags.map((tag) => `#${tag}`).join(' ')}</small></span></button>)}</div></section><section><h4>已存配色</h4>{palettes.map((item) => <button className="cts-palette-row" type="button" key={item.id} onClick={() => choosePalette(item)}>{item.title || item.value}</button>)}</section></div>}
      {paletteOpen && mapping.length > 0 && <div className="cts-mapping" role="dialog" aria-modal="true" aria-label="配色對應" data-pet-safe-region="critical"><h3>配色對應</h3>{['聊天背景','我的氣泡起始色','我的氣泡結束色','對方的氣泡','強調色'].map((label,index) => <label key={label}><span>{label}</span><select value={mapping[index % mapping.length]} onChange={(event) => setMapping((values) => { const next=[...values]; next[index]=event.target.value; return next; })}>{mapping.map((color) => <option key={color}>{color}</option>)}</select></label>)}<div><button type="button" onClick={() => setPaletteOpen(false)}>取消</button><button type="button" onClick={applyPalette}>套用配色</button></div></div>}
    </section>
  </div>, document.body);
}
