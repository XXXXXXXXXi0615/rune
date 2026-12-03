import { useEffect, useRef, useState } from 'react';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import type { DanmakuMessage } from '@/types/danmaku';
import './DanmakuInput.css';

export const DANMAKU_COLORS = [
  { label: '奶白', value: '#fffcf6' },
  { label: '橘', value: '#d87c4c' },
  { label: '青', value: '#4a8c7c' },
  { label: '薰衣草', value: '#c8a0d8' },
  { label: '粉', value: '#e8a8c8' },
  { label: '琥珀', value: '#f7b357' },
  { label: '霧綠', value: '#7ab87a' },
];

interface DanmakuInputProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (message: Omit<DanmakuMessage, 'id' | 'createdAt' | 'row'>) => void;
}

export function DanmakuInput({ open, onClose, onSubmit }: DanmakuInputProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const customInput = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState('');
  const [color, setColor] = useState(DANMAKU_COLORS[0].value);
  const [customColor, setCustomColor] = useState<string | null>(null);
  const [size, setSize] = useState<DanmakuMessage['size']>('md');

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onClose]);

  useEffect(() => {
    if (open) return;
    setContent(''); setColor(DANMAKU_COLORS[0].value); setCustomColor(null); setSize('md');
  }, [open]);

  if (!open) return null;
  const trimmed = content.trim();
  const send = () => {
    if (!trimmed) return;
    onSubmit({ content: trimmed, color, size });
  };
  return <MobileShellOverlay variant="dialog" onClose={onClose} className="danmaku-input-overlay">
    <section className="danmaku-modal" role="dialog" aria-modal="true" aria-label="新增留言">
      <textarea ref={input} className="danmaku-textarea" value={content} maxLength={60} placeholder="說點什麼吧..." aria-label="留言內容" onChange={(event) => setContent(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }} />
      <div className="danmaku-field">
        <span className="danmaku-field-label">顏色</span>
        <div className="danmaku-swatches" role="radiogroup" aria-label="留言顏色">
          {DANMAKU_COLORS.map((option) => <button key={option.value} type="button" role="radio" aria-checked={option.value === color && !customColor} aria-label={option.label} title={option.label} className={`color-swatch${option.value === color && !customColor ? ' selected' : ''}`} style={{ background: option.value }} onClick={() => { setCustomColor(null); setColor(option.value); }} />)}
          <label
            className={`color-swatch color-swatch-custom${customColor && color === customColor ? ' selected' : ''}`}
            style={{ background: customColor ?? 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
            title="自訂顏色"
            role="radio"
            aria-checked={Boolean(customColor) && color === customColor}
            aria-label="自訂顏色"
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); customInput.current?.click(); } }}
          >
            {!customColor && <span className="custom-plus" aria-hidden="true">＋</span>}
            <input ref={customInput} className="color-swatch-input" type="color" value={customColor ?? '#d87c4c'} aria-hidden="true" tabIndex={-1} onChange={(event) => { setCustomColor(event.target.value); setColor(event.target.value); }} />
          </label>
        </div>
      </div>
      <div className="danmaku-field">
        <span className="danmaku-field-label">大小</span>
        <div className="danmaku-sizes" role="radiogroup" aria-label="留言大小">
          {(['sm', 'md'] as const).map((option) => <button key={option} type="button" role="radio" aria-checked={option === size} className={`pill-size-option${option === size ? ' is-selected' : ''}`} onClick={() => setSize(option)}>{option === 'sm' ? '小' : '中'}</button>)}
        </div>
      </div>
      <div className="danmaku-actions">
        <button type="button" className="danmaku-btn-cancel" onClick={onClose}>取消</button>
        <button type="button" className="danmaku-btn-send" disabled={!trimmed} onClick={send}>發送</button>
      </div>
    </section>
  </MobileShellOverlay>;
}
