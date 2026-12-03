/**
 * O1-P0 presentation fixtures. Development-only, deterministic, never persisted.
 * These samples describe UI states; they are not a live Agent transcript and are
 * never shown unless the query explicitly opts in during development.
 */
export type CouncilPeerId = 'deepseek' | 'codex';
export type CouncilRole = 'user' | CouncilPeerId;
export type CouncilMessageKind = 'text' | 'code' | 'tool' | 'error' | 'note';
export type CouncilMessageState = 'sending' | 'running' | 'done' | 'failed' | 'stopped';
export type CouncilScenarioId = 'dialogue' | 'delegating' | 'completed' | 'stopped' | 'failed';

export interface CouncilToolPayload {
  name: string;
  args: string;
  result?: string;
}

export interface CouncilMessage {
  id: string;
  role: CouncilRole;
  kind: CouncilMessageKind;
  at: string;
  state?: CouncilMessageState;
  text?: string;
  code?: { lang: string; body: string };
  tool?: CouncilToolPayload;
}

export interface CouncilJob {
  phase: string;
  progress: number;
  state: 'running' | 'completed' | 'cancelled' | 'failed';
}

export interface CouncilScenario {
  id: CouncilScenarioId;
  label: string;
  job: CouncilJob | null;
  messages: CouncilMessage[];
}

export const COUNCIL_PEERS: Record<CouncilPeerId, { name: string; role: string; model: string }> = {
  deepseek: { name: 'DeepSeek', role: 'PRIMARY', model: 'deepseek-chat · dsh 0.2.1-rc.2' },
  codex: { name: 'Codex', role: 'SUBAGENT', model: 'codex-cli 0.153.4' },
};

/** Optional local avatar. `asset` reuses the existing IndexedDB asset store read-only. */
export type CouncilAvatarSource = { kind: 'url'; src: string } | { kind: 'asset'; id: string };

const LONG_TEXT = '長訊息換行驗證：這一段刻意寫長，用來確認氣泡在 360px 容器內會自然換行，不會把頁面撐出水平捲軸。iMessage 風格的關鍵不是泡泡顏色，而是內容永遠留在容器裡，包含沒有斷行機會的長英數字串 antidisestablishmentarianism_0123456789_abcdefghijklmnopqrstuvwxyz。';

const DIALOGUE: CouncilScenario = {
  id: 'dialogue',
  label: '對話樣本 · 文字 / Code Block / Tool Call',
  job: { phase: 'concluding', progress: 84, state: 'running' },
  messages: [
    { id: 'd1', role: 'user', kind: 'text', at: '00:12', state: 'done', text: '這一輪只做呈現對吧？不要接 DSH runtime。' },
    { id: 'd2', role: 'deepseek', kind: 'text', at: '00:12', state: 'done', text: '對。O0 把 runtime 閘門放在完整鏈路通過之前；本輪批准的是 UI 與隔離互動原型。我不會替你啟動任何程序。' },
    { id: 'd3', role: 'codex', kind: 'tool', at: '00:13', state: 'done', tool: { name: 'subagent_codex', args: '--sandbox read-only --target docs/reports/observatory-agent-council-o0.md', result: 'nonce: OBS-O0-CODEX-7F3A · write_performed: false' } },
    { id: 'd4', role: 'codex', kind: 'text', at: '00:13', state: 'done', text: '隔離工作區可讀，沒有寫入。以上是 Preview 樣本，不是本次執行結果。' },
    { id: 'd5', role: 'deepseek', kind: 'code', at: '00:14', state: 'done', code: { lang: 'text', body: 'idle → queued → discussing → delegating → concluding → completed' } },
    { id: 'd6', role: 'user', kind: 'text', at: '00:14', state: 'done', text: LONG_TEXT },
    { id: 'd7', role: 'deepseek', kind: 'text', at: '00:15', state: 'done', text: '收到。Tool Call 與自然語言在左側分開呈現：工具列走卡片，對話走氣泡。停止控制固定在任務條，鍵盤可達。' },
  ],
};

const DELEGATING: CouncilScenario = {
  id: 'delegating',
  label: '委派中 · Codex Tool Call 執行',
  job: { phase: 'delegating · subagent_codex', progress: 62, state: 'running' },
  messages: [
    { id: 'g1', role: 'user', kind: 'text', at: '00:21', state: 'done', text: '把 O1 的狀態機整理給我，只要結論。' },
    { id: 'g2', role: 'deepseek', kind: 'text', at: '00:21', state: 'done', text: '收到。先把可觀測欄位固定，再讓 Codex 讀隔離目錄。你隨時可以停止。' },
    { id: 'g3', role: 'codex', kind: 'tool', at: '00:22', state: 'running', tool: { name: 'subagent_codex', args: '--sandbox read-only --task "summarize council state machine"' } },
  ],
};

const COMPLETED: CouncilScenario = {
  id: 'completed',
  label: '完成 · 結論可複製',
  job: { phase: 'completed · 1 輪 · 無檔案變更', progress: 100, state: 'completed' },
  messages: [
    { id: 'c1', role: 'user', kind: 'text', at: '00:31', state: 'done', text: '整理一句話結論。' },
    { id: 'c2', role: 'deepseek', kind: 'text', at: '00:31', state: 'done', text: '結論：O1-P0 只交付呈現與隔離互動，runtime 維持封閉。' },
    { id: 'c3', role: 'codex', kind: 'tool', at: '00:32', state: 'done', tool: { name: 'subagent_codex', args: '--sandbox read-only --task "verify fixture hash"', result: 'fixture unchanged · write_performed: false' } },
    { id: 'c4', role: 'codex', kind: 'text', at: '00:32', state: 'done', text: '唯讀驗證完成，fixture hash 未變。' },
  ],
};

const STOPPED: CouncilScenario = {
  id: 'stopped',
  label: '已停止 · 資源未啟動',
  job: { phase: 'cancelled · 無程序可回收（原型）', progress: 38, state: 'cancelled' },
  messages: [
    { id: 's1', role: 'user', kind: 'text', at: '00:41', state: 'done', text: '先跑到一半就停，我要看停止狀態。' },
    { id: 's2', role: 'deepseek', kind: 'text', at: '00:41', state: 'done', text: '可以。停止鍵在任務條上，任何時候按下去都算數。' },
    { id: 's3', role: 'codex', kind: 'tool', at: '00:42', state: 'stopped', tool: { name: 'subagent_codex', args: '--sandbox read-only --task "long review"', result: 'stopped by user · 0 writes' } },
    { id: 's4', role: 'deepseek', kind: 'note', at: '00:42', state: 'done', text: '已停止。O1-P0 沒有啟動真實程序，因此沒有子程序需要回收。' },
  ],
};

const FAILED: CouncilScenario = {
  id: 'failed',
  label: '錯誤 · 指名失敗層',
  job: { phase: 'failed · Codex provider', progress: 46, state: 'failed' },
  messages: [
    { id: 'f1', role: 'user', kind: 'text', at: '00:51', state: 'done', text: '如果 Codex 那邊掛掉，UI 長什麼樣？' },
    { id: 'f2', role: 'deepseek', kind: 'text', at: '00:51', state: 'done', text: '錯誤要指名失敗層，不吞掉。以下是樣本。' },
    { id: 'f3', role: 'codex', kind: 'error', at: '00:52', state: 'failed', text: 'Codex provider · 逾時 120s。沒有回傳結論，未執行任何寫入。' },
    { id: 'f4', role: 'deepseek', kind: 'note', at: '00:52', state: 'done', text: 'O1-P0 不提供重試；重試屬於 Runtime 契約，未經批准不會出現。' },
  ],
};

const SCENARIOS: Record<CouncilScenarioId, CouncilScenario> = {
  dialogue: DIALOGUE,
  delegating: DELEGATING,
  completed: COMPLETED,
  stopped: STOPPED,
  failed: FAILED,
};

/**
 * Development-only fixture reader. Production builds always return null, so the
 * room can never render an imagined Agent answer in a shipped bundle.
 */
export function readCouncilScenario(search: string): CouncilScenario | null {
  if (!import.meta.env.DEV) return null;
  const requested = new URLSearchParams(search).get('council');
  if (!requested) return null;
  return Object.hasOwn(SCENARIOS, requested) ? SCENARIOS[requested as CouncilScenarioId] : null;
}

/**
 * Development-only avatar sources: `?avatar-deepseek=asset:<id>` or
 * `?avatar-codex=url:<src>`. Production returns none, keeping the SVG mark.
 */
export function readCouncilAvatars(search: string): Partial<Record<CouncilPeerId, CouncilAvatarSource>> {
  if (!import.meta.env.DEV) return {};
  const params = new URLSearchParams(search);
  const read = (peer: CouncilPeerId): CouncilAvatarSource | undefined => {
    const raw = params.get(`avatar-${peer}`);
    if (!raw) return undefined;
    const split = raw.indexOf(':');
    if (split <= 0) return undefined;
    const kind = raw.slice(0, split);
    const value = raw.slice(split + 1);
    if (!value) return undefined;
    if (kind === 'asset') return { kind: 'asset', id: value };
    if (kind === 'url') return { kind: 'url', src: value };
    return undefined;
  };
  const deepseek = read('deepseek');
  const codex = read('codex');
  return { ...(deepseek ? { deepseek } : {}), ...(codex ? { codex } : {}) };
}
