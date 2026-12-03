import { useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import type { RecentPageCard, RecentPageId } from '@/features/navigation/recentPages';
import './RecentPagesSwitcher.css';

interface Props {
  cards: RecentPageCard[];
  onSelect: (id: RecentPageId) => void;
  onDismiss: (id: RecentPageId) => void;
}

/** Inline projection of session-only recent navigation records. */
export function RecentPagesSwitcher({ cards, onSelect, onDismiss }: Props) {
  const [announcement, setAnnouncement] = useState('');
  const remove = (card: RecentPageCard) => {
    onDismiss(card.routeIdentity);
    setAnnouncement(`已從最近頁面移除，頁面資料未刪除（${card.displayTitle}）`);
  };

  return <section className="recent-pages-switcher" aria-label="最近頁面" data-testid="recent-pages-inline">
    <p className="recent-pages-switcher__hint">返回最近造訪的根頁面；移除紀錄不會刪除資料。</p>
    {cards.length ? <ul className="recent-pages-switcher__list" aria-label="最近使用的頁面">
      {cards.map(card => <li key={card.routeIdentity} className="recent-pages-switcher__card" data-page-id={card.routeIdentity}>
        <button type="button" className="recent-pages-switcher__open" data-open-page={card.routeIdentity} aria-current={card.isCurrent ? 'page' : undefined} onClick={() => onSelect(card.routeIdentity)}>
          <AppIcon name={card.icon} size={18} />
          <span><strong>{card.displayTitle}</strong><small>{card.isCurrent ? '目前頁面' : '最近造訪'}</small></span>
        </button>
        <button type="button" className="recent-pages-switcher__remove" aria-label={`從最近頁面移除 ${card.displayTitle}`} onClick={() => remove(card)}>
          <span aria-hidden="true">×</span>
        </button>
      </li>)}
    </ul> : <p className="recent-pages-switcher__empty">尚無最近頁面</p>}
    <span className="recent-pages-switcher__announcement" role="status">{announcement}</span>
  </section>;
}
