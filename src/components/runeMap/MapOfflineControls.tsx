import { formatOfflineBytes, type OfflineRegion, type OfflineStatus } from '@/features/runeMap/offlineMap';
import './MapShortcuts.css';

const statusLabels: Record<OfflineStatus, string> = {
  idle: '檢查中',
  checking: '檢查中',
  available: '已安裝',
  missing: '未安裝',
  corrupt: '損壞',
  insufficient: '儲存空間不足',
  failed: '檢查失敗',
};

export function MapOfflineControls({
  regions,
  statuses,
  enabled,
  busyRegionId,
  message,
  onInstall,
  onClear,
  onToggle,
}: {
  regions: OfflineRegion[];
  statuses: Record<string, OfflineStatus>;
  enabled: boolean;
  busyRegionId: string | null;
  message: string;
  onInstall: (region: OfflineRegion) => void;
  onClear: (region: OfflineRegion) => void;
  onToggle: (region: OfflineRegion) => void;
}) {
  return <div className="rune-map-offline" role="group" data-map-popover aria-label="離線地圖">
    <strong>離線地圖</strong>
    {regions.length === 0 ? <p role="status">目前沒有可安裝的合法離線區域。</p>
      : regions.map(region => {
        const status = statuses[region.id] ?? 'checking';
        const installed = status === 'available' || status === 'corrupt';
        const active = enabled && statuses[region.id] === 'available';
        return <div className="rune-map-offline-region" key={region.id}>
          <p><strong>{region.name}</strong> · {statusLabels[status]}</p>
          <p>{formatOfflineBytes(region.totalBytes)} · zoom 0–{region.maxZoom}</p>
          <p>{region.description}</p>
          <p>{region.licence}</p>
          <div className="rune-map-offline-actions">
            <button type="button" disabled={Boolean(busyRegionId)} onClick={() => onInstall(region)}>
              {installed ? '重新安裝與校驗' : busyRegionId === region.id ? '安裝中…' : '安裝本機封包'}
            </button>
            <button type="button" disabled={status !== 'available' || busyRegionId === region.id} onClick={() => onToggle(region)}>
              {active ? '關閉僅離線模式' : '使用離線地圖'}
            </button>
            {installed && <button type="button" disabled={busyRegionId === region.id || enabled} onClick={() => onClear(region)}>移除離線資源</button>}
          </div>
        </div>;
      })}
    {message && <p role="alert">{message}</p>}
    <p>僅內含已核准示範區域，不代表可任意下載所有城市。</p>
  </div>;
}
