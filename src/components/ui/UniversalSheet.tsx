import { useBoundaryWork } from '@/hooks/useBoundaryWork';
import { type FormEvent, type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

interface UniversalSheetProps {
  title: string;
  eyebrow?: string;
  onClose: () => void;
  onSave?: () => void;
  saveLabel?: string;
  cancelLabel?: string;
  saveDisabled?: boolean;
  children: ReactNode;
  as?: 'form' | 'section';
  onSubmit?: (e: FormEvent) => void;
}

export function UniversalSheet({
  title, eyebrow, onClose, onSave, saveLabel, cancelLabel,
  saveDisabled, children, as = 'section', onSubmit,
}: UniversalSheetProps) {
  const work = useBoundaryWork('local-record-sheet');
  useEffect(() => {
    document.body.classList.add('sheet-open');
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('sheet-open');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const Tag = as;

  const handleClickSave = () => {
    if (as === 'form' || !work.canSave()) return; // use onSubmit instead
    onSave?.();
  };

  return createPortal(
    <div className="calendar-event-backdrop" data-boundary-action="close" onClick={onClose}>
      <Tag
        className="calendar-event-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="us-title"
        onClick={e => e.stopPropagation()}
        data-boundary-action={as === 'form' ? 'save' : undefined}
        data-boundary-operation={work.id}
        onSubmit={as === 'form' ? (event) => { if (!work.canSave()) { event.preventDefault(); return; } onSubmit?.(event); } : undefined}
      >
        <div className="calendar-event-sheet-handle" />
        <header className="calendar-event-sheet-header">
          <div>
            {eyebrow && <div className="universal-eyebrow">{eyebrow}</div>}
            <h2 id="us-title">{title}</h2>
          </div>
          <button type="button" className="calendar-event-sheet-close" data-boundary-action="close" onClick={onClose} aria-label="關閉">&#x2715;</button>
        </header>
        <div className="calendar-event-sheet-body">
          {children}
        </div>
        <footer className="calendar-event-sheet-footer">
          <button type="button" className="calendar-event-sheet-btn ghost" data-boundary-action="close" onClick={onClose}>{cancelLabel || '取消'}</button>
          <button
            data-boundary-action="save" data-boundary-operation={work.id}
            type={as === 'form' ? 'submit' : 'button'}
            className="calendar-event-sheet-btn primary"
            onClick={as !== 'form' ? handleClickSave : undefined}
            disabled={saveDisabled}
            style={saveDisabled ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
          >
            {saveLabel || '儲存'}
          </button>
        </footer>
      </Tag>
    </div>,
    document.body,
  );
}
