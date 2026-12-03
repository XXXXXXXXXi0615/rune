import { useEffect, useRef, useState } from 'react';
import { STORAGE_KEY } from '@/store/storage';
import { useAppStore } from '@/store/useAppStore';
import { useToastStore } from '@/store/useToastStore';
import { createLunartideBackup } from '@/utils/backup';

export function SettingsDataExportPanel() {
  const showToast = useToastStore((state) => state.showToast);

  const handleExport = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        showToast('尚無資料可匯出');
        return;
      }
      const backup = createLunartideBackup(JSON.parse(raw));
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `lunartide_backup_${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      showToast('匯出完成');
    } catch {
      showToast('匯出失敗');
    }
  };

  return (
    <div className="settings-module-stack">
      <div className="settings-info-block">
        <strong>部分本機資料匯出</strong>
        <p>僅匯出中央資料儲存區中的部分對話、記憶、待辦事項與設定，產生 JSON 檔案。不包含 IndexedDB 中的圖片、附件等檔案，也不包含獨立保存的音樂庫、閱讀、角色等模組資料。此檔案不能用於完整搬移或完整還原，且可能含有敏感資訊，請妥善保管。</p>
      </div>
      <div className="settings-panel-actions settings-panel-actions--start">
        <button type="button" className="liquid-btn liquid-btn--accent" onClick={handleExport}>匯出部分資料檔</button>
      </div>
    </div>
  );
}

export function SettingsDataImportPanel() {
  return (
    <div className="settings-module-stack">
      <div className="settings-info-block settings-info-block--warning">
        <strong>匯入功能暫停，正在補足資料覆寫保護</strong>
        <p>此頁目前不接受備份檔案，也不會執行匯入。匯入前驗證、覆寫確認與可恢復保護尚未完成；這不代表現有備份已完整或具備自動回復能力。</p>
        <p>已開啟的舊頁面需要重新載入，才能取得暫停匯入的新介面。請勿在舊頁面選取備份檔案。</p>
      </div>
    </div>
  );
}

export function SettingsDataResetPanel() {
  const showToast = useToastStore((state) => state.showToast);
  const [confirming, setConfirming] = useState(false);
  const confirmTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
  }, []);

  const resetConfirm = () => {
    setConfirming(true);
    if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirming(false);
      confirmTimerRef.current = null;
    }, 5000);
  };

  const clearAll = async () => {
    const { deleteAssets } = await import('@/store/assets');
    const state = useAppStore.getState();
    const assetIds = [
      ...state.messages.flatMap((message) =>
        (message.type === 'image' || message.type === 'file') && message.assetId
          ? [message.assetId]
          : [],
      ),
      ...state.music.tracks.flatMap((track) => track.assetId ? [track.assetId] : []),
      ...(state.profile.avatarAssetId ? [state.profile.avatarAssetId] : []),
      ...(state.profile.coverAssetId ? [state.profile.coverAssetId] : []),
    ];
    try { await deleteAssets(assetIds); } catch { /* continue local reset */ }
    localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  };

  return (
    <div className="settings-module-stack">
      <div className="settings-info-block settings-info-block--danger">
        <strong>清除主要本機資料</strong>
        <p>移除中央資料儲存區，並嘗試刪除其中部分訊息、音樂及頭像所引用的檔案；其他獨立模組資料可能仍會保留。<br />此操作沒有自動復原功能。部分資料匯出檔不包含全部圖片、附件與獨立模組資料，不能作為清除前的完整保障。請先另行保留重要資料。</p>
      </div>
      <div className="settings-panel-actions settings-panel-actions--start">
        <button
          type="button"
          className="liquid-btn liquid-btn--danger"
          onClick={confirming ? clearAll : resetConfirm}
        >
          {confirming ? '再次點擊確認清除' : '清除主要本機資料'}
        </button>
        {confirming && <span className="settings-confirm-hint">5 秒內再次點擊才會執行。</span>}
      </div>
    </div>
  );
}
