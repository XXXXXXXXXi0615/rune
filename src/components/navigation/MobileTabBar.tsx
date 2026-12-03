import type { ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import { RuneGlassSurface } from '@/components/ui/rune';
import {
  TAB_SLOT_IDS,
  assignTabSlot,
  clearTabSlot,
  isAssignmentActive,
  loadTabSlots,
  saveTabSlots,
  slotAriaLabel,
  type TabSlotAssignment,
  type TabSlotId,
  type TabSlotsState,
} from '@/features/navigation/tabSlotsStorage';
import { useDockPreferenceStore } from '@/store/useDockPreferenceStore';
import { tactilePointerHandlers } from './tactilePress';
import { TabSlotPicker } from './TabSlotPicker';
import './MobileTabBar.css';

const CHAT_STAR_ASSET = `${import.meta.env.BASE_URL}assets/navigation/rune-chat-sleepy-star.png`;
const CHAT_MOON_ASSET = `${import.meta.env.BASE_URL}assets/navigation/rune-chat-moon-orb.png`;
const LONG_PRESS_MS = 520;

/** Chrome-only backdrop refraction for the dock glass. Hidden; Safari ignores url(#id). */
const DockGlassRefractFilter = (
  <svg className="mobile-tab-bar__refract-filter" width="0" height="0" aria-hidden="true" focusable="false">
    <filter id="mtb-dock-refract" x="-12%" y="-20%" width="124%" height="140%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.014 0.045" numOctaves="2" seed="5" result="noise" />
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="5" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>
);

export interface DockItemConfig {
  ariaLabel: string;
  iconSrc?: string;
  iconComponent?: ReactNode;
}

interface MobileTabBarProps {
  /** Presentation overrides only; routes remain owned by the module registry. */
  icons?: Partial<Record<'home' | 'music' | 'calendar' | 'collapse', string>>;
}

export function DockIcon({ iconSrc, iconComponent }: DockItemConfig) {
  return <span className="mobile-tab-bar__icon" aria-hidden="true">
    {iconSrc ? <img src={iconSrc} alt="" className="mobile-tab-bar__icon-img" draggable={false} /> : iconComponent}
  </span>;
}

export function MobileTabBar({ icons = {} }: MobileTabBarProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [useMoonFallback, setUseMoonFallback] = useState(false);
  const [slotsState, setSlotsState] = useState<TabSlotsState>(() => loadTabSlots());
  const [pickerSlot, setPickerSlot] = useState<TabSlotId | null>(null);
  const collapsed = useDockPreferenceStore((state) => state.manuallyCollapsed);
  const collapseDock = useDockPreferenceStore((state) => state.collapseDock);
  const expandDock = useDockPreferenceStore((state) => state.expandDock);
  const collapseButtonRef = useRef<HTMLButtonElement>(null);
  const revealButtonRef = useRef<HTMLButtonElement>(null);
  const chatOrbRef = useRef<HTMLButtonElement>(null);
  const suppressClickRef = useRef(false);
  const dockScale = 'large';

  useEffect(() => {
    document.body.classList.toggle('mtb-visible', !collapsed);
    document.body.classList.toggle('mtb-hidden', collapsed);
    return () => document.body.classList.remove('mtb-visible', 'mtb-hidden');
  }, [collapsed]);

  useLayoutEffect(() => {
    const shell = document.querySelector<HTMLElement>('#app');
    if (!shell) return;
    shell.dataset.dockScale = dockScale;
    shell.dataset.dockCollapsed = String(collapsed);
    return () => { delete shell.dataset.dockScale; delete shell.dataset.dockCollapsed; };
  }, [collapsed, dockScale]);

  const commitSlots = (next: TabSlotsState) => {
    saveTabSlots(next);
    setSlotsState(next);
  };
  const openPicker = (id: TabSlotId) => setPickerSlot(id);
  const closePicker = () => setPickerSlot(null);

  const collapse = () => {
    collapseDock();
    requestAnimationFrame(() => revealButtonRef.current?.focus());
  };
  const reveal = () => {
    expandDock();
    requestAnimationFrame(() => {
      const el = collapseButtonRef.current;
      if (!el) return;
      el.classList.add('is-pointer-intent');
      el.focus();
    });
  };

  const handleSlotActivate = (id: TabSlotId, assignment: TabSlotAssignment | undefined) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!assignment) {
      openPicker(id);
      return;
    }
    if (assignment.target.type === 'action') {
      if (assignment.target.id === 'collapse') collapse();
      return;
    }
    navigate(assignment.target.path);
  };

  const overrideSrc = (assignment: TabSlotAssignment | undefined) => {
    if (!assignment || assignment.target.type !== 'route') {
      return assignment?.target.type === 'action' ? icons.collapse : undefined;
    }
    const id = assignment.target.moduleId;
    if (id === 'home' || id === 'music' || id === 'calendar') return icons[id];
    return undefined;
  };

  const renderSlot = (id: TabSlotId) => (
    <SlotButton
      key={id}
      id={id}
      assignment={slotsState.slots[id]}
      pathname={location.pathname}
      iconSrc={overrideSrc(slotsState.slots[id])}
      onActivate={() => handleSlotActivate(id, slotsState.slots[id])}
      onLongPress={() => {
        suppressClickRef.current = true;
        openPicker(id);
      }}
    />
  );

  if (collapsed) {
    const revealPress = tactilePointerHandlers(() => revealButtonRef.current);
    return (
      <button
        ref={revealButtonRef}
        type="button"
        className="mobile-dock-reveal"
        onClick={reveal}
        aria-label="展開導覽列"
        data-pet-safe-region="interactive"
        {...revealPress}
      >
        {DockGlassRefractFilter}
        <RuneGlassSurface variant="moon" scrim="local" className="mobile-dock-reveal__surface" />
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 14 5-5 5 5" /></svg>
      </button>
    );
  }

  const orbPress = tactilePointerHandlers(() => chatOrbRef.current);
  const chatActive = location.pathname === '/chat' || location.pathname.startsWith('/chat/');

  return (
    <nav className="mobile-tab-bar" aria-label="主要導航" data-dock-scale={dockScale} data-pet-safe-region="interactive">
      {DockGlassRefractFilter}
      <RuneGlassSurface variant="moon" scrim="local" className="mobile-tab-bar__surface" aria-hidden="true" />
      <div className="mobile-tab-bar__items">
        {TAB_SLOT_IDS.slice(0, 2).map(renderSlot)}
        <button
          ref={chatOrbRef}
          type="button"
          className={`mobile-tab-bar__chat-orb${chatActive ? ' is-active' : ''}`}
          onClick={() => navigate('/chat')}
          aria-label="與 Rune 對話"
          aria-current={chatActive ? 'page' : undefined}
          data-tab-id="chat"
          data-primary-navigation="true"
          data-pet-safe-region="interactive"
          {...orbPress}
        >
          <img
            src={useMoonFallback ? CHAT_MOON_ASSET : CHAT_STAR_ASSET}
            className={useMoonFallback ? undefined : 'mobile-tab-bar__chat-star'}
            onError={useMoonFallback ? undefined : () => setUseMoonFallback(true)}
            alt=""
            aria-hidden="true"
            draggable={false}
          />
        </button>
        {TAB_SLOT_IDS.slice(2).map(renderSlot)}
        <button
          ref={collapseButtonRef}
          type="button"
          className="mobile-tab-bar__collapse"
          onClick={collapse}
          aria-label="收起導覽列"
          aria-expanded="true"
          data-tab-id="collapse"
          data-pet-safe-region="interactive"
          {...tactilePointerHandlers(() => collapseButtonRef.current)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
        </button>
      </div>
      {pickerSlot ? (
        <TabSlotPicker
          slotId={pickerSlot}
          current={slotsState.slots[pickerSlot]}
          onClose={closePicker}
          onSave={(assignment) => {
            commitSlots(assignTabSlot(slotsState, pickerSlot, assignment));
            closePicker();
          }}
          onClear={() => {
            commitSlots(clearTabSlot(slotsState, pickerSlot));
            closePicker();
          }}
        />
      ) : null}
    </nav>
  );
}

function SlotButton({
  id,
  assignment,
  pathname,
  iconSrc,
  onActivate,
  onLongPress,
}: {
  id: TabSlotId;
  assignment: TabSlotAssignment | undefined;
  pathname: string;
  iconSrc?: string;
  onActivate: () => void;
  onLongPress: () => void;
}) {
  const localRef = useRef<HTMLButtonElement>(null);
  const filled = !!assignment;
  const active = assignment ? isAssignmentActive(assignment, pathname) : false;
  const press = tactilePointerHandlers(() => localRef.current);
  const collapseAssigned = assignment?.target.type === 'action';
  const longPressTimer = useRef(0);
  const cancelLongPress = () => {
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = 0;
  };

  return (
    <button
      ref={(node) => {
        localRef.current = node;
      }}
      type="button"
      className={`mobile-tab-bar__item${filled ? '' : ' is-empty'}${active ? ' is-active' : ''}`}
      onClick={onActivate}
      aria-label={slotAriaLabel(id, assignment)}
      aria-current={active ? 'page' : undefined}
      data-tab-id={`slot-${id}`}
      data-pet-safe-region="interactive"
      onPointerDown={(event) => {
        press.onPointerDown(event);
        if (!filled || event.button !== 0) return;
        cancelLongPress();
        longPressTimer.current = window.setTimeout(onLongPress, LONG_PRESS_MS);
      }}
      onPointerUp={() => {
        press.onPointerUp();
        cancelLongPress();
      }}
      onPointerCancel={() => {
        press.onPointerCancel();
        cancelLongPress();
      }}
      onPointerLeave={(event) => {
        press.onPointerLeave(event);
        cancelLongPress();
      }}
      onLostPointerCapture={press.onLostPointerCapture}
      onKeyDown={(event) => {
        press.onKeyDown(event);
        if (filled && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
          event.preventDefault();
          onLongPress();
        }
      }}
      onKeyUp={press.onKeyUp}
      onBlur={() => {
        press.onBlur();
        cancelLongPress();
      }}
      onContextMenu={(event) => {
        if (!filled) return;
        event.preventDefault();
        onLongPress();
      }}
    >
      {filled ? (
        <DockIcon
          ariaLabel={slotAriaLabel(id, assignment)}
          iconSrc={iconSrc}
          iconComponent={
            collapseAssigned && assignment.icon === 'more' ? (
              <svg viewBox="0 0 24 24" aria-hidden="true" className="mobile-tab-bar__collapse-icon"><path d="m7 10 5 5 5-5" /></svg>
            ) : (
              <AppIcon name={assignment.icon} size={24} />
            )
          }
        />
      ) : (
        <span className="mobile-tab-bar__icon mobile-tab-bar__plus" aria-hidden="true">
          <AppIcon name="plus" size={22} />
        </span>
      )}
    </button>
  );
}
