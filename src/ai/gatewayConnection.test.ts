import { describe, expect, it, vi } from 'vitest';
import type { ProviderConfig } from '@/types';
import {
  DEFAULT_GATEWAY_ADVANCED,
  GATEWAY_CREDENTIAL_ID,
  buildGatewayProvider,
  isGatewayProvider,
  normalizeGatewayBaseUrl,
  parseGatewayModels,
  planGatewaySync,
  testGatewayConnection,
} from './gatewayConnection';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('normalizeGatewayBaseUrl', () => {
  it('appends /v1 to a bare host and defaults to https', () => {
    expect(normalizeGatewayBaseUrl('gw.example.com')).toMatchObject({ ok: true, baseUrl: 'https://gw.example.com/v1', modelsUrl: 'https://gw.example.com/v1/models' });
  });
  it('keeps an explicit path and trims slashes', () => {
    expect(normalizeGatewayBaseUrl(' https://gw.example.com/api/v1/ ')).toMatchObject({ ok: true, baseUrl: 'https://gw.example.com/api/v1' });
  });
  it('strips a pasted /chat/completions or /models suffix', () => {
    expect(normalizeGatewayBaseUrl('https://gw.example.com/v1/chat/completions')).toMatchObject({ baseUrl: 'https://gw.example.com/v1' });
    expect(normalizeGatewayBaseUrl('https://gw.example.com/v1/models')).toMatchObject({ baseUrl: 'https://gw.example.com/v1' });
  });
  it('uses http for private hosts and flags insecure public http', () => {
    expect(normalizeGatewayBaseUrl('localhost:4000')).toMatchObject({ ok: true, baseUrl: 'http://localhost:4000/v1', insecure: false });
    expect(normalizeGatewayBaseUrl('http://gw.example.com/v1')).toMatchObject({ ok: true, insecure: true });
  });
  it('rejects empty and malformed input', () => {
    expect(normalizeGatewayBaseUrl('  ')).toEqual({ ok: false, reason: 'empty' });
    expect(normalizeGatewayBaseUrl('ftp://gw.example.com')).toEqual({ ok: false, reason: 'invalid' });
    expect(normalizeGatewayBaseUrl('https://')).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('parseGatewayModels', () => {
  it('reads OpenAI style data[] and dedupes', () => {
    expect(parseGatewayModels({ data: [{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: '' }] })).toEqual(['a', 'b']);
  });
  it('accepts models[] and plain strings', () => {
    expect(parseGatewayModels({ models: ['x', { name: 'y' }] })).toEqual(['x', 'y']);
  });
  it('returns null for unknown shapes', () => {
    expect(parseGatewayModels({ nope: true })).toBeNull();
    expect(parseGatewayModels(null)).toBeNull();
  });
});

describe('testGatewayConnection', () => {
  it('calls GET {base}/models with Bearer and returns models + latency', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: [{ id: 'gpt-4o' }, { id: 'deepseek-chat' }] }));
    let tick = 1000;
    const result = await testGatewayConnection('gw.example.com', 'fixture-key', { fetchImpl: fetchImpl as unknown as typeof fetch, now: () => (tick += 42), pageProtocol: 'https:' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://gw.example.com/v1/models');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer fixture-key');
    expect(result).toEqual({ ok: true, models: ['gpt-4o', 'deepseek-chat'], latencyMs: 42 });
  });
  it('omits Authorization when no key is given', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: [] }));
    await testGatewayConnection('http://localhost:4000/v1', '', { fetchImpl: fetchImpl as unknown as typeof fetch });
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });
  it.each([
    [401, 'unauthorized'], [403, 'unauthorized'], [404, 'not_found'], [429, 'rate_limited'], [500, 'server'],
  ] as const)('maps HTTP %i to %s', async (status, kind) => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'x' }, status));
    const result = await testGatewayConnection('https://gw.example.com/v1', 'k', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ ok: false, kind, status });
  });
  it('reports network failures (CORS or unreachable) and bad bodies', async () => {
    const down = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    expect(await testGatewayConnection('https://gw.example.com/v1', 'k', { fetchImpl: down as unknown as typeof fetch })).toMatchObject({ ok: false, kind: 'network' });
    const html = vi.fn(async () => new Response('<html>', { status: 200 }));
    expect(await testGatewayConnection('https://gw.example.com/v1', 'k', { fetchImpl: html as unknown as typeof fetch })).toMatchObject({ ok: false, kind: 'bad_response' });
    const shape = vi.fn(async () => jsonResponse({ hello: 1 }));
    expect(await testGatewayConnection('https://gw.example.com/v1', 'k', { fetchImpl: shape as unknown as typeof fetch })).toMatchObject({ ok: false, kind: 'bad_response' });
  });
  it('times out', async () => {
    const hang = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    const result = await testGatewayConnection('https://gw.example.com/v1', 'k', { fetchImpl: hang as unknown as typeof fetch, timeoutMs: 5 });
    expect(result).toMatchObject({ ok: false, kind: 'timeout' });
  });
  it('rejects invalid URLs and https→http mixed content before any request', async () => {
    const fetchImpl = vi.fn();
    expect(await testGatewayConnection('', 'k', { fetchImpl: fetchImpl as unknown as typeof fetch })).toMatchObject({ ok: false, kind: 'invalid_url' });
    expect(await testGatewayConnection('http://gw.example.com/v1', 'k', { fetchImpl: fetchImpl as unknown as typeof fetch, pageProtocol: 'https:' })).toMatchObject({ ok: false, kind: 'mixed_content' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('gateway provider records', () => {
  const base = { baseUrl: 'https://gw.example.com/v1', label: 'gw.example.com', advanced: DEFAULT_GATEWAY_ADVANCED, now: 1000 };

  it('builds light records that share one credential and keep the provider shape', () => {
    const record = buildGatewayProvider({ ...base, modelId: 'gpt-4o' });
    expect(record).toMatchObject({ id: 'gw:gpt-4o', type: 'openai', model: 'gpt-4o', apiKey: '', credentialId: GATEWAY_CREDENTIAL_ID, hasCredential: true, enabled: true, chatEndpoint: '' });
    expect(isGatewayProvider(record)).toBe(true);
    expect(isGatewayProvider({ credentialId: 'provider:abc' })).toBe(false);
  });

  it('plans adds, updates and removals only for gateway records', () => {
    const legacy = { ...buildGatewayProvider({ ...base, modelId: 'legacy' }), id: 'legacy-1', credentialId: 'cred-legacy' } as ProviderConfig;
    const keep = buildGatewayProvider({ ...base, modelId: 'keep' });
    const drop = buildGatewayProvider({ ...base, modelId: 'drop' });
    const plan = planGatewaySync([legacy, keep, drop], {
      ...base, baseUrl: 'https://gw2.example.com/v1', label: 'gw2.example.com',
      enabledModelIds: ['keep', 'fresh'], advanced: { ...DEFAULT_GATEWAY_ADVANCED, temperature: 0.2 },
    });
    expect(plan.add.map((p) => p.id)).toEqual(['gw:fresh']);
    expect(plan.remove).toEqual(['gw:drop']);
    expect(plan.update).toEqual([{ id: 'gw:keep', patch: { baseUrl: 'https://gw2.example.com/v1', name: 'gw2.example.com', temperature: 0.2 } }]);
    expect(plan.remove).not.toContain('legacy-1');
  });

  it('makes only the first new record default when asked', () => {
    const plan = planGatewaySync([], { ...base, enabledModelIds: ['a', 'b'], defaultNewRecord: true });
    expect(plan.add.map((p) => p.isDefault)).toEqual([true, false]);
    const none = planGatewaySync([], { ...base, enabledModelIds: ['a'] });
    expect(none.add[0].isDefault).toBe(false);
  });

  it('is idempotent when nothing changed', () => {
    const records = ['a', 'b'].map((modelId) => buildGatewayProvider({ ...base, modelId }));
    expect(planGatewaySync(records, { ...base, enabledModelIds: ['a', 'b'] })).toEqual({ add: [], update: [], remove: [] });
  });
});
