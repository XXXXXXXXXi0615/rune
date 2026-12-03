import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { hexToHsv, hsvToHex, normalizeHex, type HsvColor } from '@/features/stash/colorMath';
import styles from './color-picker.module.css';

export interface ColorPickerProps {
  value: string;
  onValueChange: (hex: string) => void;
  label?: string;
  className?: string;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Rune's opaque-only Arc Color Picker adaptation.
 *
 * The interaction and accessibility model follows Arc UI's Color Picker, while
 * Rune's existing colorMath remains the only HSV/HEX conversion owner. Alpha,
 * format conversion, and saved swatches are intentionally excluded because the
 * Rune Stash v1 schema stores canonical #RRGGBB values.
 */
export function ColorPicker({ value, onValueChange, label = '顏色', className }: ColorPickerProps) {
  const canonical = normalizeHex(value) ?? '#000000';
  const hsv = hexToHsv(canonical);
  const [draft, setDraft] = useState(canonical);
  const areaRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);

  useEffect(() => setDraft(canonical), [canonical]);

  const commit = (next: HsvColor) => onValueChange(hsvToHex(next));
  const updateArea = (clientX: number, clientY: number) => {
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    commit({
      ...hsv,
      s: clamp(((clientX - rect.left) / rect.width) * 100, 0, 100),
      v: clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100),
    });
  };
  const onAreaPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || activePointer.current !== null) return;
    activePointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateArea(event.clientX, event.clientY);
  };
  const onAreaPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointer.current === event.pointerId) updateArea(event.clientX, event.clientY);
  };
  const releaseAreaPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointer.current === event.pointerId) activePointer.current = null;
  };
  const onAreaKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 1;
    const delta = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0],
      ArrowDown: [0, -step], ArrowUp: [0, step],
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    commit({ ...hsv, s: clamp(hsv.s + delta[0], 0, 100), v: clamp(hsv.v + delta[1], 0, 100) });
  };
  const updateDraft = (next: string) => {
    const upper = next.toUpperCase();
    setDraft(upper);
    const normalized = normalizeHex(upper);
    if (normalized) onValueChange(normalized);
  };
  const restoreInvalidDraft = () => {
    if (!normalizeHex(draft)) setDraft(canonical);
  };
  const canUseEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;
  const pickFromScreen = async () => {
    if (!canUseEyeDropper) return;
    const EyeDropper = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
    try {
      const result = await new EyeDropper().open();
      const normalized = normalizeHex(result.sRGBHex);
      if (normalized) onValueChange(normalized);
    } catch {
      // Cancelling the native eyedropper is not an error state.
    }
  };

  return (
    <div className={[styles.root, className].filter(Boolean).join(' ')} data-testid="arc-color-picker">
      <div className={styles.header}>
        <span className={styles.chip} style={{ background: canonical }} aria-hidden="true" />
        <span className={styles.heading}><span>{label}</span><strong>{canonical}</strong></span>
        {canUseEyeDropper && <button type="button" className={styles.eyeDropper} onClick={() => void pickFromScreen()} aria-label="從畫面擷取顏色">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4-4 4 4-4 4m-2-2L9 15l-4 1 1-4 7.5-7.5" /></svg>
        </button>}
      </div>

      <div
        ref={areaRef}
        className={styles.area}
        data-pet-safe-region="critical"
        style={{ '--arc-picker-hue': hsvToHex({ h: hsv.h, s: 100, v: 100 }) } as CSSProperties}
        role="slider"
        tabIndex={0}
        aria-roledescription="二維滑桿"
        aria-label="飽和度與明度平面"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s)}
        aria-valuetext={`飽和度 ${Math.round(hsv.s)}%，明度 ${Math.round(hsv.v)}%`}
        onPointerDown={onAreaPointerDown}
        onPointerMove={onAreaPointerMove}
        onPointerUp={releaseAreaPointer}
        onPointerCancel={releaseAreaPointer}
        onKeyDown={onAreaKeyDown}
      >
        <span className={styles.areaThumb} style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, background: canonical }} aria-hidden="true" />
      </div>

      <label className={styles.hueField}>
        <span>色相</span><output>{Math.round(hsv.h)}°</output>
        <input
          className="stash-color-hue-mobile"
          aria-label="色相滑桿"
          type="range"
          min="0"
          max="359"
          value={Math.round(hsv.h)}
          onChange={(event) => commit({ ...hsv, h: Number(event.target.value) })}
        />
      </label>

      <label className={styles.hexField}>
        <span>HEX</span>
        <input
          aria-label="HEX"
          value={draft}
          inputMode="text"
          spellCheck={false}
          maxLength={7}
          aria-invalid={!normalizeHex(draft)}
          onChange={(event) => updateDraft(event.target.value)}
          onBlur={restoreInvalidDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              const normalized = normalizeHex(draft);
              if (normalized) { onValueChange(normalized); event.currentTarget.select(); }
            }
            if (event.key === 'Escape') { setDraft(canonical); event.currentTarget.blur(); }
          }}
        />
      </label>
    </div>
  );
}

export default ColorPicker;
