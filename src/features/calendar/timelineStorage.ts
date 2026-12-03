import type { StateStorage } from 'zustand/middleware';
/** Wrap the existing auth-preserving owner; never alter auth/quarantine behavior. */
export function calendarBackupStorage(owner: StateStorage): StateStorage {
  function protect(name: string) {
    if (name !== 'lunartide_data') return;
    const raw = localStorage.getItem(name);
    if (!raw) return;
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (!data.state || (data.version ?? 0) > 3) return;
    const events = [...(Array.isArray(data.state.customEvents) ? data.state.customEvents : []), ...(Array.isArray(data.state.timeEvents) ? data.state.timeEvents : [])];
    if (events.some(e => e.start == null || e.end == null) && localStorage.getItem(`${name}_backup_v1`) == null) {
      localStorage.setItem(`${name}_backup_v1`, raw);
      if (localStorage.getItem(`${name}_backup_v1`) !== raw) throw new Error('日曆原始資料備份未完成，已停止寫入。');
    }
  }
  return {
    getItem(name) { protect(name); return owner.getItem(name); },
    setItem(name, value) { protect(name); return owner.setItem(name, value); },
    removeItem(name) { return owner.removeItem(name); },
  };
}
