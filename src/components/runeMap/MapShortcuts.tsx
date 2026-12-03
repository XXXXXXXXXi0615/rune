import { useEffect, useRef, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import { resolveShortcuts, type ShortcutBook, type ShortcutRole } from '@/features/personalPlaces/shortcuts';
import type { Place } from '@/features/personalPlaces/repository';
import './MapShortcuts.css';

const labels: Record<ShortcutRole, string> = {
  homePlaceId: '住家',
  workOrSchoolPlaceId: '工作／學校',
  frequentPlaceId: '常去',
};
const roles = Object.keys(labels) as ShortcutRole[];

export function MapShortcuts({
  places,
  book,
  onAssign,
  onFocusPlace,
}: {
  places: Place[];
  book: ShortcutBook;
  onAssign: (role: ShortcutRole, placeId: string | null) => boolean;
  onFocusPlace: (place: Place) => void;
}) {
  const [choice, setChoice] = useState<ShortcutRole | null>(null);
  const [message, setMessage] = useState('');
  const triggeredBy = useRef<HTMLElement | null>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (choice) queueMicrotask(() => close.current?.focus({ preventScroll: true }));
  }, [choice]);

  const resolved = resolveShortcuts(book, places);
  const availableFor = (role: ShortcutRole) => places.filter(place => {
    if (role === 'frequentPlaceId') return place.category === 'frequent';
    return true;
  }).filter(place => !roles.some(other => other !== role && book[other] === place.id));
  const usedElsewhere = (place: Place) => roles.some(role => role !== choice && book[role] === place.id);

  function openPicker(role: ShortcutRole, trigger: HTMLElement) {
    triggeredBy.current = trigger;
    const shortcut = resolved.find(item => item.role === role)!;
    setChoice(role);
    setMessage(shortcut.status === 'ok' && shortcut.place ? `目前${labels[role]}：${shortcut.place.title}。可更換或解除指定。`
      : shortcut.status === 'dangling' ? '此快捷引用的地點已失效，請重新指定。'
        : shortcut.status === 'invalid-category' ? '常去快捷只能選擇「常去」地點。' : `請選擇${labels[role]}的地點。`);
  }

  function chooseRole(role: ShortcutRole, trigger: HTMLElement) {
    if (role === 'frequentPlaceId') { openPicker(role, trigger); return; }
    const shortcut = resolved.find(item => item.role === role)!;
    if (shortcut.status === 'ok' && shortcut.place) {
      onFocusPlace(shortcut.place);
      setMessage(`${labels[role]}：${shortcut.place.title}`);
    } else {
      openPicker(role, trigger);
    }
  }

  function closeChoice() {
    const trigger = triggeredBy.current;
    setChoice(null);
    setMessage('');
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    });
  }

  return <div className="rune-map-shortcuts" data-map-popover role="group" aria-label="地點快捷入口">
    {roles.map(role => {
      const shortcut = resolved.find(item => item.role === role)!;
      return <span className="rune-map-shortcut-item" key={role}>
        <button type="button" className={`rune-map-shortcut rune-map-control rune-map-shortcut-${shortcut.status}`}
          data-shortcut-role={role} aria-pressed={shortcut.status === 'ok'}
          onClick={event => chooseRole(role, event.currentTarget)}>
          <AppIcon name={role === 'homePlaceId' ? 'home' : role === 'workOrSchoolPlaceId' ? 'portfolio' : 'mapPinned'} size={16} />
          <span>{labels[role]}</span>
          {shortcut.status === 'dangling' && <span className="rune-map-shortcut-alert" aria-hidden="true">!</span>}
        </button>
        {role !== 'frequentPlaceId' && <button type="button" className="rune-map-shortcut-settings" aria-label={`${labels[role]}快捷設定`}
          onClick={event => openPicker(role, event.currentTarget)}>⋯</button>}
      </span>;
    })}
    {choice && <div className="rune-map-shortcut-picker rune-map-control" role="dialog" aria-label={`選擇${labels[choice]}地點`} data-map-popover
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        closeChoice();
      }}>
      <div className="rune-map-shortcut-picker-header">
        <strong>{labels[choice]}</strong>
        <button ref={close} type="button" aria-label="關閉快捷設定" onClick={closeChoice}>×</button>
      </div>
      <p role="status">{message}</p>
      {book[choice] && <button type="button" className="rune-map-shortcut-remove" onClick={() => {
        if (onAssign(choice, null)) closeChoice();
      }}>解除指定</button>}
      {availableFor(choice).length > 0 ? <ul className="rune-map-shortcut-places">
        {places.map(place => {
          const unavailable = usedElsewhere(place) || (choice === 'frequentPlaceId' && place.category !== 'frequent');
          return <li key={place.id}>
            <button type="button" className="rune-map-row" disabled={unavailable} aria-pressed={book[choice] === place.id}
              onClick={() => {
                if (onAssign(choice, place.id)) {
                  if (choice !== 'frequentPlaceId') closeChoice();
                  else { closeChoice(); onFocusPlace(place); }
                }
              }}>
              <span className="rune-map-place-icon"><AppIcon name={place.kind === 'circle' ? 'orbit' : place.category === 'favorite' ? 'sparkle' : 'mapPinned'} size={18} /></span>
              <span className="rune-map-row-text"><strong>{place.title}</strong><span>
                {unavailable ? '已用於其他快捷' : choice === 'frequentPlaceId' && place.category !== 'frequent' ? '請先設為常去分類' : '定位並指定'}
              </span></span>
              {book[choice] === place.id && <span className="rune-map-shortcut-check">✓</span>}
            </button>
          </li>;
        })}
      </ul> : <p className="rune-map-shortcut-empty">請先新增或匯入一個地點。</p>}
    </div>}
  </div>;
}
