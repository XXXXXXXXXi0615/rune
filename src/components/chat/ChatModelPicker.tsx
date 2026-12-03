import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type ChatPickerModel = {
  id: string;
  name: string;
  provider?: string;
  description?: string;
};

const OPEN: Transition = { type: 'spring', duration: 0.42, bounce: 0.14 };
const CLOSE: Transition = { type: 'spring', duration: 0.36, bounce: 0.06 };
const TRACK: Transition = { type: 'spring', duration: 0.18, bounce: 0 };
const INSTANT: Transition = { duration: 0 };

export function ChatModelPicker({
  models,
  value,
  unconfigured = false,
  unconfiguredLabel = '未連結',
  disabled = false,
  onChange,
  onUnconfiguredClick,
  className,
}: {
  models: ChatPickerModel[];
  value?: string;
  unconfigured?: boolean;
  unconfiguredLabel?: string;
  disabled?: boolean;
  onChange?: (id: string) => void;
  onUnconfiguredClick?: () => void;
  className?: string;
}) {
  const reduced = !!useReducedMotion();
  const reactId = useId();
  const listId = `${reactId}-list`;
  const selected = models.find((model) => model.id === value) ?? models[0];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return models;
    return models.filter((model) => `${model.name} ${model.provider ?? ''}`.toLowerCase().includes(needle));
  }, [models, query]);

  useEffect(() => {
    if (!open) return undefined;
    const index = Math.max(0, filtered.findIndex((model) => model.id === selected?.id));
    setActive(index === -1 ? 0 : index);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [open, filtered, selected?.id]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    const highlight = highlightRef.current;
    const list = listRef.current;
    if (!open || !highlight || !list) return;
    const option = list.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!option) {
      highlight.style.opacity = '0';
      return;
    }
    highlight.style.opacity = '1';
    highlight.style.height = `${option.offsetHeight}px`;
    highlight.style.transform = `translateY(${option.offsetTop}px)`;
    option.scrollIntoView?.({ block: 'nearest' });
  }, [active, open, filtered]);

  const label = unconfigured ? unconfiguredLabel : (selected?.name || '選擇模型');

  const toggle = () => {
    if (disabled) return;
    if (unconfigured) {
      onUnconfiguredClick?.();
      return;
    }
    setOpen((current) => !current);
  };

  const choose = (id: string) => {
    onChange?.(id);
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  const onListKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!filtered.length) return;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + delta + filtered.length) % filtered.length);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const model = filtered[active];
      if (model) choose(model.id);
    }
  };

  return (
    <div ref={rootRef} className={`chat-model-picker${className ? ` ${className}` : ''}${open ? ' is-open' : ''}`} data-slot="chat-model-picker">
      <button
        ref={triggerRef}
        type="button"
        className={`chat-model-pill${unconfigured ? ' is-unconfigured' : ''}`}
        aria-label={unconfigured ? unconfiguredLabel : '選擇模型'}
        aria-haspopup={unconfigured ? undefined : 'listbox'}
        aria-expanded={unconfigured ? undefined : open}
        aria-controls={unconfigured ? undefined : listId}
        data-testid="composer-model-trigger"
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggle}
      >
        <span className="chat-model-pill-icon" aria-hidden="true">
          {unconfigured ? (
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="6" /><path d="M8 5v3M8 11h.01" /></svg>
          ) : (
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="6" /><path d="M5 9.5c.8 1 1.8 1.5 3 1.5s2.2-.5 3-1.5" /></svg>
          )}
        </span>
        <span className="chat-model-pill-name">{label}</span>
        {!unconfigured && (
          <span className="chat-model-pill-chevron" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4 6 4 4 4-4" /></svg>
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && !unconfigured && (
          <motion.div
            className="chat-model-panel"
            role="presentation"
            initial={reduced ? false : { opacity: 0, y: 10, scale: 0.96, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98, filter: 'blur(3px)' }}
            transition={reduced ? INSTANT : open ? OPEN : CLOSE}
            onKeyDown={onListKeyDown}
          >
            <label className="chat-model-search">
              <input
                value={query}
                onChange={(event) => { setQuery(event.target.value); setActive(0); }}
                placeholder="搜尋模型"
                aria-label="搜尋模型"
                autoFocus
              />
            </label>
            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="已設定的模型"
              className="chat-model-list"
              data-testid="composer-model-panel"
            >
              <motion.div
                ref={highlightRef}
                className="chat-model-highlight"
                aria-hidden="true"
                transition={reduced ? INSTANT : TRACK}
              />
              {filtered.map((model, index) => (
                <div
                  key={model.id}
                  role="option"
                  aria-selected={model.id === selected?.id}
                  data-id={model.id}
                  data-index={index}
                  className="chat-model-option"
                  onPointerMove={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(model.id)}
                >
                  <span className="chat-model-option-name">{model.name}</span>
                  {model.provider && <span className="chat-model-option-provider">{model.provider}</span>}
                </div>
              ))}
              {!filtered.length && <div className="chat-model-empty">沒有符合的模型</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default ChatModelPicker;
