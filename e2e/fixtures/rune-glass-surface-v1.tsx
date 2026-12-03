import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RuneGlassSurface, type RuneGlassVariant } from '../../src/components/ui/rune/RuneGlassSurface';

const variants: RuneGlassVariant[] = ['frost', 'moon', 'crystal'];

export function RuneGlassSurfaceStory() {
  const [count, setCount] = useState(0);
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(true);
  const [reducedTransparency, setReducedTransparency] = useState(false);
  const [scrim, setScrim] = useState(false);
  const setTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
  };
  return (
    <main className="story" data-testid="glass-story">
      <div className="toolbar">
        <button type="button" onClick={setTheme}>Theme</button>
        <button type="button" onClick={() => setReducedTransparency((value) => !value)}>Transparency</button>
        <button type="button" onClick={() => setScrim((value) => !value)}>Scrim</button>
        <button type="button" onClick={() => setMounted((value) => !value)}>Mount</button>
        <output data-testid="count">{count}</output>
      </div>
      {mounted && (
        <section className="grid">
          {variants.map((variant) => (
            <RuneGlassSurface
              key={variant}
              variant={variant}
              scrim={scrim}
              reducedTransparency={reducedTransparency}
              className="card"
              data-testid={`surface-${variant}`}
            >
              <h2>{variant}</h2>
              <p>背景紋理真實延伸到玻璃後方。正文保持原生 DOM，不參與模糊或折射。Long text remains selectable and readable across both themes.</p>
              <div className="controls">
                <button type="button" onClick={() => setCount((value) => value + 1)}>Activate</button>
                <input aria-label={`${variant} input`} defaultValue="原生輸入" />
              </div>
              {variant === 'crystal' && <div className="empty" data-testid="empty-surface" />}
            </RuneGlassSurface>
          ))}
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><RuneGlassSurfaceStory /></StrictMode>);
