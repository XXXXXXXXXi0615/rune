import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import './RuneGlassSurface.css';

export type RuneGlassVariant = 'frost' | 'moon' | 'crystal';
export type RuneGlassScrim = boolean | 'local';

export interface RuneGlassSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
  /**
   * Mandatory safety escape hatch. Set when the surface is known to sit over
   * contrary-luminance or uncontrolled content (photos, covers, album art,
   * arbitrary user media). Escalates the material to a near-opaque tint so body
   * text keeps WCAG AA regardless of what is behind it.
   */
  scrim?: RuneGlassScrim;
  /** Presentation-only override of the material; does not touch persistence. */
  reducedTransparency?: boolean;
  /** Local material override. Defaults to moon. */
  variant?: RuneGlassVariant;
}

/**
 * Presentation-only glass material.
 *
 * Contract:
 * - Owns no state, persistence, animation loop, listener, observer or context.
 * - Owns no semantic meaning: controls, focus, selection and IME stay native.
 * - The decorative optics layer is aria-hidden and never intercepts pointers.
 * - Contrast is guaranteed only over the Rune app canvas. Over contrary or
 *   uncontrolled backdrops the caller MUST set `scrim`; without it this
 *   component makes no WCAG AA claim.
 */
export const RuneGlassSurface = forwardRef<HTMLDivElement, RuneGlassSurfaceProps>(
  function RuneGlassSurface(
    { children, className, reducedTransparency = false, scrim = false, variant = 'moon', ...attributes },
    ref,
  ) {
    const scrimMode = scrim === 'local' ? 'local' : scrim ? 'on' : undefined;

    return (
      <div
        {...attributes}
        ref={ref}
        className={`rune-glass-surface${className ? ` ${className}` : ''}`}
        data-rune-glass-transparency={reducedTransparency ? 'reduced' : 'auto'}
        data-rune-glass-variant={variant}
        {...(scrimMode ? { 'data-rune-glass-scrim': scrimMode } : null)}
      >
        <span className="rune-glass-surface__optics" aria-hidden="true" />
        <div className="rune-glass-surface__content">{children}</div>
      </div>
    );
  },
);
