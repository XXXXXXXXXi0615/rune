export interface SettingsRow {
  key: string;
  title: string;
  subtitle: string;
  icon: string;
  route?: string;
}

export interface SettingsGroup {
  key: string;
  label: string;
  description: string;
  icon: string;
  rows: SettingsRow[];
}

export const STASH_TOOLS_GROUP_KEY = 'stash-tools';

// Retired index entries retain their existing editor/deep-link contracts.
export const SETTINGS_COMPATIBILITY_ROWS: SettingsRow[] = [
  { key: 'user-profile', title: '我的資料', subtitle: '顯示名稱、簽名與頭像', icon: 'profile', route: '/settings/us/user' },
  { key: 'rune-profile', title: 'Rune 的資料', subtitle: '顯示名稱、簽名與頭像', icon: 'brain', route: '/settings/us/rune' },
  { key: 'companion', title: '桌寵', subtitle: '管理顯示、大小與位置', icon: 'moon', route: '/settings/companion' },
  { key: 'color-transparency', title: '背景', subtitle: '更換背景圖片', icon: 'color', route: '/settings/appearance/colors' },
];

export const SETTINGS_GROUPS: SettingsGroup[] = [
  { key: 'profile', label: '個人檔案', description: '身份、本命與私人設定', icon: 'profile', rows: [
    { key: 'natal-profile', title: '本命命盤', subtitle: '出生資料、手動八字與日主簡易模式', icon: 'moon', route: '/settings/profile/natal' },
  ] },
  { key: 'appearance', label: '外觀與顯示', description: '背景、字體與首頁顯示', icon: 'palette', rows: [
    { key: 'theme-background', title: '背景', subtitle: '更換背景圖片', icon: 'palette', route: '/settings/appearance/wallpaper' },
    { key: 'typography', title: '字體與排版', subtitle: '字型、字級與閱讀比例', icon: 'font', route: '/settings/appearance/fonts' },
    { key: 'home-clock', title: '首頁時鐘', subtitle: '顯示、位置、大小與拖曳', icon: 'moon', route: '/settings/appearance/home-clock' },
    { key: 'calendar-holidays', title: '節假日地區', subtitle: '選擇要顯示的節假日曆', icon: 'globe', route: '/settings/appearance/calendar-holidays' },
  ] },
  { key: 'chat', label: '聊天與陪伴', description: 'API 連線、模型與記憶', icon: 'chat', rows: [
    { key: 'ai-connection', title: 'AI 連線與模型', subtitle: '連接 AI 閘道並選擇聊天模型', icon: 'plug', route: '/settings/chat/ai-connection' },
    { key: 'memory-worldbook', title: '記憶與世界書', subtitle: '管理既有記憶與世界書內容', icon: 'brain', route: '/settings/lunaris/memory' },
  ] },
  { key: 'data', label: '資料與隱私', description: '功能權限、本機資料與備份', icon: 'shield', rows: [
    { key: 'agent-capabilities', title: 'Rune 可使用的功能', subtitle: '日曆與朋友圈能力', icon: 'shield', route: '/settings/privacy/agent-capabilities' },
    { key: 'terminal', title: '終端設定', subtitle: '上傳、裁切與套用終端壁紙', icon: 'database', route: '/settings/advanced/terminal' },
    { key: 'storage', title: '儲存空間', subtitle: '查看並清除可重建的暫存資料', icon: 'database', route: '/settings/data/storage' },
    { key: 'export', title: '匯出資料', subtitle: '部分本機資料匯出，不含圖片、附件與獨立模組資料', icon: 'exportArrow', route: '/settings/data/export' },
    { key: 'import', title: '匯入資料', subtitle: '匯入功能暫停，正在補足資料覆寫保護', icon: 'importArrow', route: '/settings/data/import' },
    { key: 'reset', title: '清除本機資料', subtitle: '移除主要資料；部分匯出檔無法提供完整恢復保障', icon: 'trash', route: '/settings/data/reset' },
  ] },
  { key: 'advanced', label: '進階設定', description: 'API 使用量、MCP 連線與版本資訊', icon: 'wrench', rows: [
    { key: 'usage', title: 'API 使用量', subtitle: '請求、Token、成本與延遲', icon: 'chart', route: '/settings/advanced/usage' },
    { key: 'mcp', title: 'MCP 連線', subtitle: '管理 Model Context Protocol 連線', icon: 'wrench', route: '/settings/advanced/mcp' },
    { key: 'about', title: '關於 Rune', subtitle: '版本與本機資料說明', icon: 'info', route: '/settings/about' },
  ] },
];

export function getSettingsCategoryRoute(key: string): string {
  return `/settings/${key}`;
}

export const ADVANCED_ROWS: SettingsRow[] = SETTINGS_GROUPS.find((group) => group.key === 'advanced')?.rows ?? [];

export function searchSettingsRows(query: string): SettingsRow[] {
  const normalized = query.trim().toLocaleLowerCase('zh-TW');
  if (!normalized) return [];
  return SETTINGS_GROUPS.flatMap((group) => group.rows)
    .filter((row) => `${row.title} ${row.subtitle}`.toLocaleLowerCase('zh-TW').includes(normalized));
}

export function resolveLegacySettingsRoute(pathname: string): string | null {
  const redirects: Record<string, string> = {
    '/settings/appearance/typography': '/settings/appearance/fonts',
    '/settings/appearance/dock': '/settings/appearance/wallpaper',
    '/settings/clawd': '/settings',
    '/settings/agent': '/',
    '/settings/agent/persona': '/',
    '/settings/agent/interaction': '/',
    '/settings/lunaris': '/',
    '/settings/lunaris/persona': '/',
    '/settings/lunaris/companion': '/settings',
    '/settings/lunaris/status': '/settings',
    '/settings/ai/models': '/settings/chat/ai-connection',
    '/settings/ai/providers': '/settings/chat/ai-connection',
    '/settings/advanced/models': '/settings/chat/ai-connection',
    '/settings/advanced/providers': '/settings/chat/ai-connection',
    '/settings/ai/usage': '/settings/advanced/usage',
    '/settings/chat/activity': '/settings/appearance/wallpaper',
    '/settings/appearance/theme-pack': '/settings/appearance/wallpaper',
    '/settings/data/cache': '/settings/data/storage',
    '/settings/modules': '/settings',
    '/settings/advanced/dev': '/settings',
  };
  return redirects[pathname] ?? null;
}
