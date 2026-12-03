import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  getDailyEntries,
  getDailyTotal,
  getResolvedDrinks,
  getSelectedAmountMl,
  getSelectedDrink,
  useHydrationStore,
  type HydrationEntry,
} from '@/store/useHydrationStore';
import { toLocalDateString } from '@/utils/date';
import {
  HYDRATION_DEFAULT_SIZE_ML,
  HYDRATION_DISCLAIMER,
  HYDRATION_SIZE_PRESETS,
  type DrinkDef,
  type DrinkId,
  formatHydrationMl,
  hydrateVolume,
} from '@/features/home/hydrationDrinks';
import { HydrationCup } from '@/components/home/HydrationCup';
import { DrinkGlyph, PlusGlyph } from '@/components/home/hydration/HydrationIcons';
import './HydrationTabContent.css';
import './hydration/HydrationPanel.css';

const FACE_ADD_ML = 100;
type Sheet = 'drinks' | 'records' | 'settings' | 'custom-size' | 'custom-drink' | null;

function formatTime(ts: number): string {
  const date = new Date(ts);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function drinkLabel(drinks: DrinkDef[], entry: HydrationEntry): string {
  const found = drinks.find((drink) => drink.id === entry.drinkId);
  return found?.label ?? '水';
}

function drinkColor(drinks: DrinkDef[], id: string | undefined): string {
  return drinks.find((drink) => drink.id === id)?.color ?? '#6eb6d6';
}

export function HydrationTabContent() {
  const entries = useHydrationStore((state) => state.entries);
  const settings = useHydrationStore((state) => state.settings);
  const addDrinkEntry = useHydrationStore((state) => state.addDrinkEntry);
  const removeEntry = useHydrationStore((state) => state.removeEntry);
  const undoLastEntry = useHydrationStore((state) => state.undoLastEntry);
  const setSelectedDrink = useHydrationStore((state) => state.setSelectedDrink);
  const setSelectedAmount = useHydrationStore((state) => state.setSelectedAmount);
  const setDrinkRatio = useHydrationStore((state) => state.setDrinkRatio);
  const setDailyGoal = useHydrationStore((state) => state.setDailyGoal);
  const addCustomDrink = useHydrationStore((state) => state.addCustomDrink);

  const dateKey = toLocalDateString();
  const drinks = useMemo(() => getResolvedDrinks(settings), [settings]);
  const selected = useMemo(() => getSelectedDrink(settings), [settings]);
  const sizeMl = getSelectedAmountMl(settings);
  const todayEntries = useMemo(() => getDailyEntries(entries, dateKey).slice().reverse(), [entries, dateKey]);
  const total = useMemo(() => getDailyTotal(entries, dateKey), [entries, dateKey]);
  const goal = settings.dailyGoalMl;
  const [pulse, setPulse] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [customSize, setCustomSize] = useState(String(sizeMl));
  const [customName, setCustomName] = useState('');
  const [customRatio, setCustomRatio] = useState('100');
  const [goalDraft, setGoalDraft] = useState(String(goal));
  const openerRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const hydratedPreview = hydrateVolume(sizeMl, selected.ratioPercent);
  const isPresetSize = (HYDRATION_SIZE_PRESETS as readonly number[]).includes(sizeMl);

  const openSheet = (next: Sheet, opener?: HTMLElement | null) => {
    openerRef.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setSheet(next);
  };

  const closeSheet = useCallback(() => {
    setSheet(null);
    requestAnimationFrame(() => openerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!sheet) return undefined;
    const node = sheetRef.current;
    const focusable = node?.querySelector<HTMLElement>('button, input, [href], [tabindex]:not([tabindex="-1"])');
    focusable?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeSheet();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [sheet, closeSheet]);

  const addCurrent = useCallback((amount = sizeMl, source: HydrationEntry['source'] = 'picker') => {
    if (addDrinkEntry({ amountMl: amount, drinkId: selected.id, source })) setPulse((value) => value + 1);
  }, [addDrinkEntry, selected.id, sizeMl]);

  const breakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const entry of todayEntries) {
      const id = entry.drinkId ?? 'water';
      totals.set(id, (totals.get(id) ?? 0) + (entry.hydratedMl ?? entry.amountMl));
    }
    const sum = [...totals.values()].reduce((acc, value) => acc + value, 0) || 1;
    return [...totals.entries()].map(([id, value]) => ({
      id,
      value,
      color: drinkColor(drinks, id),
      share: (value / sum) * 100,
    }));
  }, [todayEntries, drinks]);

  const applyCustomSize = () => {
    const amount = Math.round(Number(customSize));
    if (!Number.isFinite(amount) || amount <= 0) return;
    setSelectedAmount(amount);
    closeSheet();
  };

  const applyCustomDrink = () => {
    const created = addCustomDrink({ label: customName, ratioPercent: Number(customRatio) });
    if (created) {
      setCustomName('');
      setCustomRatio('100');
      closeSheet();
    }
  };

  return (
    <div className="dt-dock-content hyd-tab hyd-panel" data-testid="hydration-tab" data-hyd-view="main">
      <div className="hyd-hero">
        <div className="hyd-hero__readout">
          <p className="hyd-hero__total" data-testid="hyd-total">
            <strong>{formatHydrationMl(total)}</strong>
            <span> / {formatHydrationMl(goal)} ml</span>
          </p>
          <span className="hyd-chip" data-testid="hyd-estimate-chip">折算水分・估算</span>
        </div>
        <div className="hyd-hero__vessel">
          <HydrationCup ml={total} capacityMl={goal} pulse={pulse} liquidColor={selected.color} />
          <div className="hyd-hero__caption">
            <span className="hyd-hero__drink" data-testid="hyd-selected-label" style={{ color: selected.color }}>
              <DrinkGlyph drinkId={selected.id} />
              {selected.label}
            </span>
            <button
              type="button"
              className="hyd-face"
              data-testid="hyd-face"
              aria-label={`快速記錄 ${selected.label} ${FACE_ADD_ML} ml`}
              onClick={() => addCurrent(FACE_ADD_ML, 'quick_add')}
            >
              (╹▽╹)
            </button>
          </div>
        </div>
      </div>

      <section className="hyd-rail-block">
        <div className="hyd-section-head">
          <span>飲品</span>
          <button type="button" className="hyd-text-link" data-testid="hyd-all-drinks" onClick={(event) => openSheet('settings', event.currentTarget)}>
            全部
            <Chevron />
          </button>
        </div>
        <div className="hyd-rail" data-testid="hyd-drink-rail">
          {drinks.map((drink) => (
            <button
              key={drink.id}
              type="button"
              className={`hyd-rail__item${selected.id === drink.id ? ' is-selected' : ''}`}
              data-testid={`hyd-drink-chip-${drink.id}`}
              aria-pressed={selected.id === drink.id}
              onClick={() => setSelectedDrink(drink.id)}
            >
              <span className="hyd-rail__orb" data-drink={drink.id} style={{ '--hyd-drink': drink.color, '--hyd-ratio': `${drink.ratioPercent}%` } as CSSProperties}>
                <DrinkGlyph drinkId={drink.id} />
              </span>
              <span>{drink.label}</span>
            </button>
          ))}
          <button
            type="button"
            className="hyd-rail__item"
            data-testid="hyd-drink-chip-custom"
            aria-label="自訂飲品"
            onClick={(event) => {
              setCustomName('');
              setCustomRatio('100');
              openSheet('custom-drink', event.currentTarget);
            }}
          >
            <span className="hyd-rail__orb is-dashed">
              <PlusGlyph />
            </span>
            <span>自訂</span>
          </button>
        </div>
      </section>

      <button
        type="button"
        className="hyd-add"
        data-testid="hyd-add"
        onClick={() => addCurrent(sizeMl, 'picker')}
      >
        ＋ 加一杯{selected.label}・{sizeMl} ml
      </button>
      <p className="hyd-add__hint">這次約折算 {hydratedPreview} ml 水分</p>

      <div className="hyd-sizes" role="group" aria-label="容量">
        {HYDRATION_SIZE_PRESETS.map((amount) => (
          <button
            key={amount}
            type="button"
            className={`hyd-size${sizeMl === amount ? ' is-selected' : ''}`}
            data-testid={`hyd-size-${amount}`}
            aria-pressed={sizeMl === amount}
            onClick={() => setSelectedAmount(amount)}
          >
            {amount}
          </button>
        ))}
        <button
          type="button"
          className={`hyd-size hyd-size--custom${!isPresetSize ? ' is-selected' : ''}`}
          data-testid="hyd-size-custom"
          aria-pressed={!isPresetSize}
          onClick={(event) => {
            setCustomSize(String(sizeMl));
            openSheet('custom-size', event.currentTarget);
          }}
        >
          {!isPresetSize ? `${sizeMl}` : '自訂'}
        </button>
      </div>

      <section className="hyd-today">
        <div className="hyd-section-head">
          <span data-testid="hyd-today-count">今天・{todayEntries.length} 筆</span>
          <button type="button" className="hyd-text-link" data-testid="hyd-view-all" onClick={(event) => openSheet('records', event.currentTarget)}>
            查看全部
            <Chevron />
          </button>
        </div>
        {todayEntries.length > 0 && (
          <div className="hyd-stack" data-testid="hyd-stacked-bar" aria-hidden="true">
            {breakdown.map((part) => (
              <i key={part.id} style={{ width: `${part.share}%`, background: part.color }} />
            ))}
          </div>
        )}
        {todayEntries.length === 0 ? (
          <p className="hyd-empty" data-testid="hyd-empty">今天的第一口還沒記下</p>
        ) : (
          <ul className="hyd-entry-list" data-testid="hyd-entry-list">
            {todayEntries.slice(0, 4).map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                label={drinkLabel(drinks, entry)}
                color={drinkColor(drinks, entry.drinkId)}
                onRemove={() => removeEntry(entry.id)}
              />
            ))}
          </ul>
        )}
        {todayEntries.length > 0 && (
          <button type="button" className="hyd-text-link hyd-undo-link" data-testid="hyd-undo" onClick={undoLastEntry}>
            撤回上一筆
          </button>
        )}
      </section>

      {sheet && createPortal(
        <div className="hyd-sheet-backdrop" data-testid="hyd-sheet-backdrop" onClick={closeSheet}>
          <div
            className="hyd-sheet"
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            data-testid={sheet === 'drinks' || sheet === 'settings' ? 'hyd-drink-sheet' : `hyd-sheet-${sheet}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="hyd-sheet__grab" aria-hidden="true" />
            {sheet === 'custom-size' && (
              <>
                <header className="hyd-sheet__head">
                  <h3>自訂容量</h3>
                  <CloseSheet onClose={closeSheet} />
                </header>
                <label className="hyd-field">
                  <span>毫升</span>
                  <input inputMode="numeric" value={customSize} onChange={(event) => setCustomSize(event.target.value)} data-testid="hyd-custom-size-input" />
                </label>
                <button type="button" className="hyd-add hyd-add--compact" data-testid="hyd-custom-size-save" onClick={applyCustomSize}>使用這個容量</button>
              </>
            )}

            {sheet === 'custom-drink' && (
              <>
                <header className="hyd-sheet__head">
                  <h3>自訂飲品</h3>
                  <CloseSheet onClose={closeSheet} />
                </header>
                <label className="hyd-field">
                  <span>名稱</span>
                  <input value={customName} onChange={(event) => setCustomName(event.target.value)} data-testid="hyd-custom-name" maxLength={16} />
                </label>
                <label className="hyd-field">
                  <span>折算比例 %</span>
                  <input inputMode="numeric" value={customRatio} onChange={(event) => setCustomRatio(event.target.value)} data-testid="hyd-custom-ratio" />
                </label>
                <button type="button" className="hyd-add hyd-add--compact" data-testid="hyd-custom-drink-save" onClick={applyCustomDrink}>加入並選用</button>
              </>
            )}

            {sheet === 'records' && (
              <>
                <header className="hyd-sheet__head">
                  <h3>今天・{todayEntries.length} 筆</h3>
                  <CloseSheet onClose={closeSheet} />
                </header>
                {todayEntries.length === 0 ? (
                  <p className="hyd-empty">還沒有紀錄</p>
                ) : (
                  <ul className="hyd-entry-list">
                    {todayEntries.map((entry) => (
                      <EntryRow
                        key={entry.id}
                        entry={entry}
                        label={drinkLabel(drinks, entry)}
                        color={drinkColor(drinks, entry.drinkId)}
                        onRemove={() => removeEntry(entry.id)}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}

            {(sheet === 'drinks' || sheet === 'settings') && (
              <>
                <header className="hyd-sheet__head">
                  <h3>選擇飲品</h3>
                  <CloseSheet onClose={closeSheet} />
                </header>
                <div className="hyd-picker" data-testid="hyd-picker-grid">
                  {drinks.map((drink) => (
                    <button
                      key={drink.id}
                      type="button"
                      className={`hyd-picker__item${selected.id === drink.id ? ' is-selected' : ''}`}
                      data-testid={`hyd-pick-${drink.id}`}
                      onClick={() => setSelectedDrink(drink.id)}
                    >
                      <span className="hyd-picker__orb" data-drink={drink.id} style={{ '--hyd-drink': drink.color, '--hyd-ratio': `${drink.ratioPercent}%` } as CSSProperties}>
                        <DrinkGlyph drinkId={drink.id} />
                      </span>
                      <span>{drink.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="hyd-picker__item hyd-picker__item--custom"
                    data-testid="hyd-pick-custom"
                    onClick={() => {
                      setCustomName('');
                      setCustomRatio('100');
                      setSheet('custom-drink');
                    }}
                  >
                    <span className="hyd-picker__orb is-dashed">
                      <PlusGlyph />
                    </span>
                    <span>自訂</span>
                  </button>
                </div>

                <div className="hyd-ratio-card">
                  <h4>折算成水分</h4>
                  <ul>
                    {drinks.map((drink) => (
                      <li key={drink.id}>
                        <div className="hyd-ratio-card__row">
                          <span>{drink.label}</span>
                          <strong>{drink.ratioPercent}%</strong>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={drink.ratioPercent}
                          aria-label={`${drink.label}折算比例`}
                          data-testid={`hyd-ratio-${drink.id}`}
                          data-drink={drink.id}
                          onChange={(event) => setDrinkRatio(drink.id, Number(event.target.value))}
                          style={{ '--hyd-drink': drink.color, '--hyd-ratio': `${drink.ratioPercent}%` } as CSSProperties}
                        />
                      </li>
                    ))}
                  </ul>
                  <p className="hyd-disclaimer" data-testid="hyd-disclaimer">{HYDRATION_DISCLAIMER}</p>
                </div>

                {sheet === 'settings' && (
                  <div className="hyd-goal-card" data-testid="hyd-settings-sheet">
                    <h4>每日目標</h4>
                    <div className="hyd-sizes">
                      {[1500, 2000, 2500].map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          className={`hyd-size${goal === amount ? ' is-selected' : ''}`}
                          data-testid={`hyd-goal-${amount}`}
                          onClick={() => { setDailyGoal(amount); setGoalDraft(String(amount)); }}
                        >
                          {amount}
                        </button>
                      ))}
                    </div>
                    <label className="hyd-field">
                      <span>自訂目標（ml）</span>
                      <input inputMode="numeric" value={goalDraft} onChange={(event) => setGoalDraft(event.target.value)} data-testid="hyd-goal-input" />
                    </label>
                    <button
                      type="button"
                      className="hyd-add hyd-add--compact"
                      data-testid="hyd-goal-save"
                      onClick={() => {
                        const amount = Math.round(Number(goalDraft));
                        if (Number.isFinite(amount) && amount > 0) setDailyGoal(amount);
                      }}
                    >
                      儲存目標
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      , document.getElementById('daily-status-surface') ?? document.body)}
    </div>
  );
}

function Chevron() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function CloseSheet({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="hyd-sheet__close" aria-label="關閉" onClick={onClose}>
      ×
    </button>
  );
}

function EntryRow({
  entry,
  label,
  color,
  onRemove,
}: {
  entry: HydrationEntry;
  label: string;
  color: string;
  onRemove: () => void;
}) {
  const hydrated = entry.hydratedMl ?? entry.amountMl;
  return (
    <li className="hyd-entry-row" data-testid="hyd-entry-row">
      <span className="hyd-entry-row__icon" data-drink={entry.drinkId ?? 'water'} style={{ '--hyd-drink': color } as CSSProperties}>
        <DrinkGlyph drinkId={entry.drinkId ?? 'water'} />
      </span>
      <span className="hyd-entry-row__meta">
        <strong>{label}</strong>
        <small>{formatTime(entry.recordedAt)}</small>
      </span>
      <span className="hyd-entry-row__amount">
        <b>{entry.amountMl} ml</b>
        <small>折算 {hydrated}</small>
      </span>
      <button type="button" className="hyd-entry-row__remove" aria-label={`刪除 ${label} ${entry.amountMl} ml`} data-testid={`hyd-entry-remove-${entry.id}`} onClick={onRemove}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 7h12M10 7V5h4v2M9 7v12m6-12v12M8 7l.7 12h6.6L16 7" />
        </svg>
      </button>
    </li>
  );
}

export { HYDRATION_DEFAULT_SIZE_ML };
