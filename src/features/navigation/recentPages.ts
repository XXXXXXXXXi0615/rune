import { getModuleById } from './appModuleRegistry';
import { resolveAppModuleIconName } from './appModuleIcon';

export const RECENT_PAGE_IDS = ['home', 'music', 'chat', 'calendar', 'settings', 'tidewatch'] as const;
export type RecentPageId = typeof RECENT_PAGE_IDS[number];
export interface RecentPageRecord { routeIdentity: RecentPageId; lastVisitOrder: number; lastVisitedAt: number }
export function eligibleRecentPage(pathname: string): RecentPageId | undefined {
  return RECENT_PAGE_IDS.find(id => { const m = getModuleById(id); return m?.enabled && m.route === pathname; });
}
export function rememberRecentPage(records: RecentPageRecord[], id: RecentPageId, order: number, now: number): RecentPageRecord[] {
  if (records[0]?.routeIdentity === id) return records;
  return [{ routeIdentity: id, lastVisitOrder: order, lastVisitedAt: now }, ...records.filter(r => r.routeIdentity !== id)].slice(0, 6);
}
export function projectRecentPages(records: RecentPageRecord[], pathname: string) {
  return records.flatMap(record => {
    const module = getModuleById(record.routeIdentity);
    return module?.enabled ? [{ ...record, to: module.route, displayTitle: module.label, icon: resolveAppModuleIconName(module.id), isCurrent: module.route === pathname }] : [];
  });
}
export type RecentPageCard = ReturnType<typeof projectRecentPages>[number];

// Only inspect owners; never close, save or cancel another surface's work.
export function recentPageSafetyReason(pathname: string, ownersBusy: boolean, doc: Document = document): string | null {
  if (!eligibleRecentPage(pathname)) return '此頁面不支援最近頁面，請先返回根頁面';
  if (typeof HTMLDialogElement === 'undefined' || typeof HTMLDialogElement.prototype.showModal !== 'function') return '此瀏覽器不支援安全的最近頁面視窗';
  if (ownersBusy) return '請先完成或關閉目前操作';
  if (doc.querySelector('[data-home-edit-mode="on"]')) return '請先完成首頁編輯';
  if (doc.querySelector('#calendar-utility-panel')) return '請先關閉行事曆工具面板';
  const blockers = doc.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"], .msg-popover-overlay, .tidebound-window, [data-testid="active-call-view"]');
  for (const element of blockers) {
    if (element.closest('.recent-pages-switcher, .rune-utility-sheet')) continue;
    if (!element.hidden && element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden') return '請先完成或關閉目前操作';
  }
  return null;
}
