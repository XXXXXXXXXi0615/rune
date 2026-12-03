export const ROADMAP_STATUSES = ['DONE', 'IN PROGRESS', 'PLANNED', 'BLOCKED'] as const;

export type RoadmapStatus = (typeof ROADMAP_STATUSES)[number];

export type RoadmapEvidence = {
  label: string;
  reference: string;
};

export type RoadmapItem = {
  id: string;
  title: string;
  status: RoadmapStatus;
  description: string;
  evidence: readonly RoadmapEvidence[];
};

/**
 * Manually maintained, source-backed roadmap.
 * Statuses must only change when the referenced acceptance or blocking record changes.
 */
export const RUNE_DEVELOPMENT_ROADMAP: readonly RoadmapItem[] = [
  {
    id: 'music-bard',
    title: 'Music / BARD',
    status: 'DONE',
    description: '播放狀態一致性、手機版排版、BARD 編輯目標與黑膠唱片呈現均已驗收封版。',
    evidence: [
      { label: 'Phase 1.1 closure', reference: 'reports/rune-music-phase1-1-2026-10-16/report.md' },
      { label: 'Phase 2 closure', reference: 'reports/rune-music-phase2-2026-10-16/report.md' },
      { label: 'Phase 3A closure', reference: 'reports/rune-music-phase3a-visual-closure-2026-10-16/report.md' },
    ],
  },
  {
    id: 'dynamic-island',
    title: 'Dynamic Island / MusicIsland',
    status: 'DONE',
    description: '展開收合動效、首頁頂欄整合與暫時隱藏生命週期已完成驗收。',
    evidence: [
      { label: 'Phase 4 closure', reference: 'reports/rune-music-phase4-2026-10-18/report.md' },
      { label: 'Phase 4.1 closure', reference: 'reports/rune-music-phase4-1-2026-10-18/report.md' },
      { label: 'Phase 5.1 closure', reference: 'reports/rune-shell-phase5-1-2026-10-18/report.md' },
    ],
  },
  {
    id: 'settings-ia',
    title: 'Settings Information Architecture',
    status: 'DONE',
    description: '設定首頁分類、入口整併與既有資料讀寫保護已完成驗收。',
    evidence: [
      { label: 'Phase 5 closure', reference: 'reports/rune-settings-phase5-2026-10-18/report.md' },
    ],
  },
  {
    id: 'observatory-ia',
    title: 'Observatory Information Architecture',
    status: 'DONE',
    description: '今日概覽、歷史趨勢與活動記錄的資訊架構已完成並封版。',
    evidence: [
      { label: 'Phase 5.2 acceptance', reference: 'reports/rune-observatory-phase5-2-closure-2026-10-18/report.md' },
    ],
  },
  {
    id: 'observatory-console',
    title: 'Rune Activity Console',
    status: 'DONE',
    description: '唯讀活動主控台與 Recorded / Not Recorded / Unavailable / Disconnected 語義已驗收。',
    evidence: [
      { label: 'Console final acceptance', reference: 'reports/rune-activity-console-final-2026-10-18/acceptance.md' },
    ],
  },
  {
    id: 'app-switcher-v1',
    title: 'Recent Pages Switcher V1',
    status: 'DONE',
    description: '最近頁面切換器與 Launcher / MusicIsland 點擊區域修復已通過最終發布門檻。',
    evidence: [
      { label: 'Phase 6B implementation', reference: 'reports/rune-app-switcher-phase6b-2026-10-18/implementation-report.md' },
      { label: 'Phase 6B.1 release gate', reference: 'reports/rune-launcher-music-phase6b1-verify-2026-10-18/report.md' },
    ],
  },
  {
    id: 'codex-live-telemetry',
    title: 'Codex Live Telemetry',
    status: 'BLOCKED',
    description: '缺少可驗證、安全且唯讀的現有 Codex 工作階段事件來源；Phase 7B 不具備接線條件。',
    evidence: [
      { label: 'Phase 7A verified missing source', reference: 'reports/rune-codex-telemetry-phase7a-2026-10-18/final-closure.md' },
    ],
  },
  {
    id: 'rune-stash-cleanup',
    title: 'Rune Stash Cleanup',
    status: 'BLOCKED',
    description: '缺少完整備份與跨領域資產引用解析器，現階段不可安全清理 Stash 資料。',
    evidence: [
      { label: 'Personal data lifecycle audit', reference: 'docs/reports/rune-personal-data-lifecycle-phase0-audit.md' },
    ],
  },
  {
    id: 'cursor-companion-separation',
    title: 'Cursor / Companion Separation',
    status: 'PLANNED',
    description: '既有 Cursor 與 Companion 基礎已各自驗收，但分離工作尚無實作或驗收紀錄。',
    evidence: [
      { label: 'Cursor foundation baseline', reference: 'docs/reports/rune-cursor-foundation-phase0.6.md' },
      { label: 'Cursor Companion V1 baseline', reference: 'docs/reports/rune-cursor-companion-v1.md' },
      { label: 'Companion runtime baseline', reference: 'docs/reports/companion-c1-runtime-closure.md' },
    ],
  },
] as const;

