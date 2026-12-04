/**
 * Gateway connection — pure helpers for the "AI 連線與模型" page.
 *
 * A gateway is any OpenAI-compatible endpoint (LiteLLM, new-api, OpenRouter,
 * Cloudflare, a self-hosted proxy…). The page keeps ONE base URL + ONE key and
 * turns every enabled model into a light `ProviderConfig` record that shares
 * `GATEWAY_CREDENTIAL_ID`, so the chat picker, conversation/character
 * overrides and the persisted provider shape keep working unchanged.
 */
import type { ProviderConfig } from '@/types';

export const GATEWAY_CREDENTIAL_ID = 'gateway:default';
export const GATEWAY_PROVIDER_PREFIX = 'gw:';

export interface GatewayAdvanced {
  temperature: number;
  maxTokens: number;
  contextMessageLimit: number;
  streamingEnabled: boolean;
}

export const DEFAULT_GATEWAY_ADVANCED: GatewayAdvanced = {
  temperature: 0.7,
  maxTokens: 4096,
  contextMessageLimit: 20,
  streamingEnabled: true,
};

export function isGatewayProvider(provider: Pick<ProviderConfig, 'credentialId'>): boolean {
  return provider.credentialId === GATEWAY_CREDENTIAL_ID;
}

export function gatewayProviderId(modelId: string): string {
  return `${GATEWAY_PROVIDER_PREFIX}${modelId}`;
}

/* ── URL normalisation ───────────────────────────────────────────── */

export type GatewayUrlResult =
  | { ok: true; baseUrl: string; modelsUrl: string; host: string; insecure: boolean }
  | { ok: false; reason: 'empty' | 'invalid' };

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i;

export function isLocalGatewayHost(host: string): boolean {
  return LOCAL_HOST.test(host);
}

/**
 * Accepts `gw.example.com`, `https://gw.example.com/v1`, or a pasted
 * `…/v1/chat/completions`. A bare host gets `/v1` appended.
 */
export function normalizeGatewayBaseUrl(input: string): GatewayUrlResult {
  const raw = input.trim();
  if (!raw) return { ok: false, reason: 'empty' };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
    ? raw
    : `${isLocalGatewayHost(raw.split('/')[0]) ? 'http' : 'https'}://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'invalid' };
  if (!url.hostname) return { ok: false, reason: 'invalid' };
  let path = url.pathname.replace(/\/+$/, '');
  path = path.replace(/\/(chat\/completions|models)$/i, '');
  if (path === '') path = '/v1';
  const baseUrl = `${url.protocol}//${url.host}${path}`;
  return {
    ok: true,
    baseUrl,
    modelsUrl: `${baseUrl}/models`,
    host: url.host,
    insecure: url.protocol === 'http:' && !isLocalGatewayHost(url.host),
  };
}

/* ── Connection test: GET {base}/models ─────────────────────────── */

export type GatewayErrorKind =
  | 'invalid_url'
  | 'mixed_content'
  | 'unauthorized'
  | 'not_found'
  | 'rate_limited'
  | 'server'
  | 'network'
  | 'timeout'
  | 'bad_response';

export type GatewayTestResult =
  | { ok: true; models: string[]; latencyMs: number }
  | { ok: false; kind: GatewayErrorKind; message: string; status?: number };

export const GATEWAY_ERROR_MESSAGES: Record<GatewayErrorKind, string> = {
  invalid_url: '網址格式不正確，請貼上閘道的 Base URL',
  mixed_content: '瀏覽器不允許 https 頁面呼叫 http 閘道，請改用 https 網址',
  unauthorized: '金鑰無效或沒有權限，請確認金鑰是否正確',
  not_found: '找不到 /models，請確認網址是否包含 /v1',
  rate_limited: '請求太頻繁，請稍後再試',
  server: '閘道回應錯誤，請檢查閘道服務是否正常',
  network: '無法連線，請檢查網址，或確認閘道已允許 Rune 的來源（CORS）',
  timeout: '連線逾時，請檢查網路或閘道狀態',
  bad_response: '閘道回應的格式不是 OpenAI 相容的模型清單',
};

function fail(kind: GatewayErrorKind, status?: number): GatewayTestResult {
  return { ok: false, kind, message: GATEWAY_ERROR_MESSAGES[kind], ...(status ? { status } : {}) };
}

export function parseGatewayModels(json: unknown): string[] | null {
  const root = json as { data?: unknown; models?: unknown } | unknown[] | null;
  const items = Array.isArray(root) ? root : (root as { data?: unknown })?.data ?? (root as { models?: unknown })?.models;
  if (!Array.isArray(items)) return null;
  const ids = items
    .map((item) => (typeof item === 'string' ? item : (item as { id?: unknown; name?: unknown })?.id ?? (item as { name?: unknown })?.name))
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    .map((id) => id.trim());
  return Array.from(new Set(ids));
}

export async function testGatewayConnection(
  baseUrlInput: string,
  apiKey: string,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number; now?: () => number; pageProtocol?: string } = {},
): Promise<GatewayTestResult> {
  const normalized = normalizeGatewayBaseUrl(baseUrlInput);
  if (!normalized.ok) return fail('invalid_url');
  const pageProtocol = options.pageProtocol ?? (typeof location !== 'undefined' ? location.protocol : 'http:');
  if (pageProtocol === 'https:' && normalized.modelsUrl.startsWith('http:') && !isLocalGatewayHost(normalized.host)) {
    return fail('mixed_content');
  }
  const doFetch = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const started = now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10000);
  try {
    const response = await doFetch(normalized.modelsUrl, {
      method: 'GET',
      headers: { Accept: 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      signal: controller.signal,
    });
    const latencyMs = Math.max(0, now() - started);
    if (response.status === 401 || response.status === 403) return fail('unauthorized', response.status);
    if (response.status === 404) return fail('not_found', response.status);
    if (response.status === 429) return fail('rate_limited', response.status);
    if (!response.ok) return fail('server', response.status);
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      return fail('bad_response', response.status);
    }
    const models = parseGatewayModels(json);
    if (!models) return fail('bad_response', response.status);
    return { ok: true, models, latencyMs };
  } catch (error) {
    if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return fail('timeout');
    return fail('network');
  } finally {
    clearTimeout(timer);
  }
}

/* ── Enabled models → light provider records ────────────────────── */

export function buildGatewayProvider(input: {
  baseUrl: string;
  label: string;
  modelId: string;
  advanced: GatewayAdvanced;
  now: number;
  isDefault?: boolean;
}): ProviderConfig {
  return {
    id: gatewayProviderId(input.modelId),
    name: input.label,
    type: 'openai',
    baseUrl: input.baseUrl,
    apiKey: '',
    model: input.modelId,
    enabled: true,
    isDefault: Boolean(input.isDefault),
    streamingEnabled: input.advanced.streamingEnabled,
    thinkingUiEnabled: true,
    temperature: input.advanced.temperature,
    maxTokens: input.advanced.maxTokens,
    contextMessageLimit: input.advanced.contextMessageLimit,
    modelsEndpoint: '',
    chatEndpoint: '',
    connectionStatus: 'connected',
    credentialId: GATEWAY_CREDENTIAL_ID,
    hasCredential: true,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export interface GatewaySyncPlan {
  add: ProviderConfig[];
  update: Array<{ id: string; patch: Partial<ProviderConfig> }>;
  remove: string[];
}

/** Diff the existing gateway records against the set of enabled model ids. */
export function planGatewaySync(
  providers: ProviderConfig[],
  input: {
    baseUrl: string;
    label: string;
    enabledModelIds: string[];
    advanced: GatewayAdvanced;
    now: number;
    /** Make the first newly added record the default (nothing usable is default yet). */
    defaultNewRecord?: boolean;
  },
): GatewaySyncPlan {
  const existing = providers.filter(isGatewayProvider);
  const wanted = Array.from(new Set(input.enabledModelIds));
  const existingByModel = new Map(existing.map((p) => [p.model, p]));
  const plan: GatewaySyncPlan = { add: [], update: [], remove: [] };

  for (const modelId of wanted) {
    const current = existingByModel.get(modelId);
    if (!current) {
      plan.add.push(buildGatewayProvider({
        baseUrl: input.baseUrl,
        label: input.label,
        modelId,
        advanced: input.advanced,
        now: input.now,
        isDefault: Boolean(input.defaultNewRecord) && plan.add.length === 0,
      }));
      continue;
    }
    const patch: Partial<ProviderConfig> = {};
    if (current.baseUrl !== input.baseUrl) patch.baseUrl = input.baseUrl;
    if (current.name !== input.label) patch.name = input.label;
    if (current.temperature !== input.advanced.temperature) patch.temperature = input.advanced.temperature;
    if (current.maxTokens !== input.advanced.maxTokens) patch.maxTokens = input.advanced.maxTokens;
    if (current.contextMessageLimit !== input.advanced.contextMessageLimit) patch.contextMessageLimit = input.advanced.contextMessageLimit;
    if (current.streamingEnabled !== input.advanced.streamingEnabled) patch.streamingEnabled = input.advanced.streamingEnabled;
    if (!current.enabled) patch.enabled = true;
    if (!current.hasCredential) patch.hasCredential = true;
    if (Object.keys(patch).length > 0) plan.update.push({ id: current.id, patch });
  }
  for (const record of existing) {
    if (!wanted.includes(record.model)) plan.remove.push(record.id);
  }
  return plan;
}
