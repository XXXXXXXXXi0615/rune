import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { TerminalCopy } from './TerminalCharts';
import './TerminalTextEffects.css';

const presets = {
  original: 'Original',
  phosphor: 'Phosphor CRT',
  moonlight: 'Moonlight CRT',
} as const;

type Preset = keyof typeof presets;
const presetIds: Preset[] = ['original', 'phosphor', 'moonlight'];

const TerminalTextEffectContext = createContext<{
  applied: Preset;
  apply: (preset: Preset) => void;
}>({ applied: 'original', apply: () => {} });

export function TerminalTextEffectProvider({ children }: { children: ReactNode }) {
  const [applied, apply] = useState<Preset>('original');
  const value = useMemo(() => ({ applied, apply }), [applied]);
  return <TerminalTextEffectContext.Provider value={value}>{children}</TerminalTextEffectContext.Provider>;
}

function CrtInk({ preset, children }: { preset: Exclude<Preset, 'original'>; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    let inView = false;
    const sync = () => node.toggleAttribute('data-crt-running', inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio > 0;
      sync();
    });
    observer.observe(node);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      node.removeAttribute('data-crt-running');
    };
  }, []);

  return <span ref={ref} className="terminal-crt-ink" data-terminal-crt={preset}>{children}</span>;
}

export function TerminalCrtText({ children, preview }: { children: ReactNode; preview?: Preset }) {
  const { applied } = useContext(TerminalTextEffectContext);
  const preset = preview ?? applied;
  return preset === 'original' ? children : <CrtInk preset={preset}>{children}</CrtInk>;
}

export function TerminalTextEffectSettings({ copy }: { copy: TerminalCopy }) {
  const { applied, apply } = useContext(TerminalTextEffectContext);
  const [draft, setDraft] = useState(applied);
  const headingId = useId();
  const groupName = useId();

  return (
    <section className="terminal-crt-settings" aria-labelledby={headingId}>
      <h3 id={headingId}>{copy('textEffect')}</h3>
      <p>{copy('textEffectHelp')}</p>
      <div className="terminal-crt-preview" aria-label={copy('textEffectPreview')} role="group">
        <strong><TerminalCrtText preview={draft}>{copy('agent')}</TerminalCrtText></strong>
        <span><TerminalCrtText preview={draft}>{copy('online')}</TerminalCrtText></span>
        <p><TerminalCrtText preview={draft}>{copy('noteSaved')}</TerminalCrtText></p>
      </div>
      <fieldset className="terminal-crt-options">
        <legend>{copy('textEffectPresets')}</legend>
        {presetIds.map(preset => (
          <label key={preset} className="terminal-crt-option">
            <input type="radio" name={groupName} value={preset} checked={draft === preset}
              onChange={() => setDraft(preset)} />
            <span>{presets[preset]}</span>
          </label>
        ))}
      </fieldset>
      <div className="settings-panel-actions">
        <button type="button" className="liquid-btn liquid-btn--accent" disabled={draft === applied}
          onClick={() => apply(draft)}>{copy('textEffectApply')}</button>
      </div>
      <p role="status">{copy('textEffectCurrent').replace('{preset}', presets[applied])}</p>
    </section>
  );
}
