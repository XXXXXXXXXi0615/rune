import { useEffect, useRef, useState } from 'react';
import { readTerminalWallpaper, resetTerminalWallpaper, writeTerminalWallpaper } from '@/features/tidewatch/terminalEvents';
import { terminalCropDefaults, prepareTerminalWallpaper, type TerminalWallpaper } from '@/features/tidewatch/terminalWallpaper';
import { TerminalWallpaperImage } from './TerminalWallpaperImage';
import type { TerminalCopy } from './TerminalCharts';
import './TerminalWallpaperSettings.css';

const ranges = [
  { key: 'x', label: 'wallpaperX', min: 0, max: 100, step: 1 },
  { key: 'y', label: 'wallpaperY', min: 0, max: 100, step: 1 },
  { key: 'scale', label: 'wallpaperScale', min: 1, max: 3, step: .05 },
] as const;

export function TerminalWallpaperSettings({ copy }: { copy: TerminalCopy }) {
  const [saved, setSaved] = useState<TerminalWallpaper>();
  const [draft, setDraft] = useState<TerminalWallpaper>();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    void readTerminalWallpaper().then(value => {
      if (active) { setSaved(value); setDraft(value); setReady(true); }
    }, () => { if (active) setError('wallpaperStorageError'); });
    return () => { active = false; mounted.current = false; };
  }, []);

  const run = async (action: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setStatus('');
    setError('');
    try { await action(); }
    catch { if (mounted.current) setError('wallpaperStorageError'); }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  };

  const select = (file: File) => run(async () => {
    const result = await prepareTerminalWallpaper(file);
    if (!mounted.current) return;
    if ('error' in result) { setError(`wallpaperError.${result.error}`); return; }
    setDraft({ original: result.original, crop: { ...terminalCropDefaults } });
  });

  return <section className="terminal-wallpaper-settings" aria-labelledby="terminal-wallpaper-title">
    <h3 id="terminal-wallpaper-title">{copy('wallpaperTitle')}</h3>
    <p>{copy('wallpaperHelp')}</p>
    <div className="settings-panel-actions">
      <button className="liquid-btn" type="button" disabled={!ready || busy}
        onClick={() => fileInput.current?.click()}>{copy('wallpaperUpload')}</button>
      <input ref={fileInput} type="file" hidden aria-label={copy('wallpaperUpload')}
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" disabled={!ready || busy}
        onChange={async event => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          try { await select(file); }
          finally { input.value = ''; }
        }} />
    </div>
    <div className="terminal-wallpaper-preview">
      {draft
        ? <TerminalWallpaperImage wallpaper={draft} className="terminal-wallpaper-preview-image" alt={copy('wallpaperPreview')} />
        : <span>{copy('wallpaperInherited')}</span>}
    </div>
    {draft && ranges.map(({ key, label, min, max, step }) => (
      <label className="settings-panel-field" key={key}>
        <span>{copy(label)} · {Math.round(draft.crop[key] * (key === 'scale' ? 100 : 1))}%</span>
        <input type="range" aria-label={copy(label)} min={min} max={max} step={step} disabled={busy} value={draft.crop[key]}
          onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            setDraft(current => current && { ...current, crop: { ...current.crop, [key]: value } });
            setStatus('');
          }} />
      </label>
    ))}
    <div className="settings-panel-actions">
      <button className="liquid-btn liquid-btn--accent" type="button" disabled={!draft || draft === saved || busy}
        onClick={() => draft && void run(async () => {
          await writeTerminalWallpaper(draft);
          if (mounted.current) { setSaved(draft); setStatus('wallpaperSaved'); }
        })}>{copy('wallpaperApply')}</button>
      <button className="liquid-btn" type="button" disabled={!ready || busy}
        onClick={() => void run(async () => {
          await resetTerminalWallpaper();
          if (mounted.current) { setSaved(undefined); setDraft(undefined); setStatus('wallpaperResetDone'); }
        })}>{copy('wallpaperReset')}</button>
    </div>
    {error && <p className="settings-panel-error" role="alert">{copy(error)}</p>}
    {status && <p role="status">{copy(status)}</p>}
  </section>;
}
