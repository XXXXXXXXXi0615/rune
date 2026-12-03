import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * 陪伴游標（Rune Cursor Companion）V1 偏好。
 *
 * 刻意與 `useRuneCursorStore`（替換用游標 pack）**分離**：
 * 兩者擁有不同的持久化 key、不同的語意。開啟陪伴不會改動指針 pack；
 * 套用指針 pack 也不會改動陪伴開關。任何一方都不得寫入對方的 key。
 */
export const RUNE_CURSOR_COMPANION_STORAGE_KEY = 'lunartide-rune-cursor-companion-v1';

interface RuneCursorCompanionState {
  /** V1 預設關閉。 */
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

export const useRuneCursorCompanionStore = create<RuneCursorCompanionState>()(
  persist(
    (set) => ({
      enabled: false,
      setEnabled: (enabled) => set({ enabled: Boolean(enabled) }),
    }),
    {
      name: RUNE_CURSOR_COMPANION_STORAGE_KEY,
      version: 1,
      partialize: ({ enabled }) => ({ enabled }),
    },
  ),
);

if (import.meta.env.DEV && typeof window !== 'undefined') {
  const runtime = window as typeof window & {
    __runeCursorCompanionStore?: typeof useRuneCursorCompanionStore;
  };
  runtime.__runeCursorCompanionStore ??= useRuneCursorCompanionStore;
}
