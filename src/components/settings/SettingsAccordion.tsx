import type { ReactNode } from 'react';
import { RuneGlassSurface } from '@/components/ui/rune/RuneGlassSurface';
import './SettingsAccordion.css';

export interface SettingsAccordionGroupProps {
  groupKey: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  open: boolean;
  onToggle: (next: boolean) => void;
  children: ReactNode;
}

/**
 * Rune Settings UX S1 — Moon Glass accordion group.
 * Presentation + disclosure mechanics only: no store, no persistence,
 * no route ownership. The caller owns open state and panel content.
 */
export function SettingsAccordionGroup({ groupKey, title, description, icon, open, onToggle, children }: SettingsAccordionGroupProps) {
  const triggerId = `settings-acc-trigger-${groupKey}`;
  const panelId = `settings-acc-panel-${groupKey}`;
  return (
    <RuneGlassSurface
      variant="moon"
      scrim="local"
      className="settings-acc-group"
      data-settings-accordion-group={groupKey}
      data-open={open ? 'true' : 'false'}
    >
      <button
        type="button"
        id={triggerId}
        className="settings-acc-trigger"
        aria-expanded={open}
        aria-controls={panelId}
        data-testid={`settings-acc-trigger-${groupKey}`}
        data-settings-category={groupKey}
        onClick={() => onToggle(!open)}
      >
        <span className="settings-acc-glyph" aria-hidden="true">{icon}</span>
        <span className="settings-acc-copy">
          <span className="settings-acc-title">{title}</span>
          {description ? <span className="settings-acc-desc">{description}</span> : null}
        </span>
        <span className="settings-acc-chevron" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </button>
      <div className="settings-acc-panel" id={panelId} role="region" aria-labelledby={triggerId} inert={!open}>
        <div className="settings-acc-panel-inner">
          <div className="settings-acc-body">{children}</div>
        </div>
      </div>
    </RuneGlassSurface>
  );
}
