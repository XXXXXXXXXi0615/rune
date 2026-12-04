// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SettingsAiConnectionPage } from './SettingsAiConnectionPage';
import { useAppStore } from '@/store/useAppStore';
import { useAiGatewayStore } from '@/store/useAiGatewayStore';
import { clearGatewayKey, getGatewayKey } from '@/ai/gatewayCredential';
import { GATEWAY_CREDENTIAL_ID, isGatewayProvider } from '@/ai/gatewayConnection';
import type { ProviderConfig } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE_KEY = 'fixture-gateway-key-not-real';
let root: Root | null = null;
let host: HTMLDivElement | null = null;

function q<T extends Element = HTMLElement>(testId: string): T | null {
  return host!.querySelector<T>(`[data-testid="${testId}"]`);
}
function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root!.render(createElement(SettingsAiConnectionPage)); });
}
function type(testId: string, value: string) {
  const el = q<HTMLInputElement>(testId)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => { setter.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function click(testId: string) {
  await act(async () => { q(testId)!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
}
async function flush() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

function legacyProvider(id: string): ProviderConfig {
  return {
    id, name: 'Legacy OpenAI', type: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-legacy',
    enabled: true, isDefault: true, streamingEnabled: true, thinkingUiEnabled: true, temperature: 0.7, maxTokens: 4096,
    contextMessageLimit: 20, modelsEndpoint: '', chatEndpoint: '', connectionStatus: 'untested',
    credentialId: `cred-${id}`, hasCredential: true, createdAt: 1, updatedAt: 1,
  };
}

function modelsResponse(ids: string[]) {
  return new Response(JSON.stringify({ data: ids.map((id) => ({ id })) }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(async () => {
  localStorage.clear();
  await clearGatewayKey();
  useAiGatewayStore.getState().reset();
  useAppStore.setState({ providers: [], aiRoles: { chat: { providerId: '', model: '' } } as never });
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null; host = null;
  vi.unstubAllGlobals();
});

describe('SettingsAiConnectionPage', () => {
  it('shows a useful empty state and no provider dialog entry points', () => {
    mount();
    expect(q('settings-ai-empty')).not.toBeNull();
    expect(q('settings-ai-status-headline')!.textContent).toBe('尚未連線');
    expect(host!.textContent).not.toContain('新增提供者');
    expect(host!.textContent).not.toContain('提供者設定');
    expect(host!.querySelector('[role="dialog"]')).toBeNull();
    expect(q('settings-ai-models')).toBeNull();
    expect(q('settings-ai-test')).not.toBeNull();
    expect(q('settings-ai-advanced')).not.toBeNull();
  });

  it('masks the key by default and toggles visibility', () => {
    mount();
    const input = q<HTMLInputElement>('settings-ai-gateway-key')!;
    expect(input.type).toBe('password');
    act(() => { q('settings-ai-key-toggle')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(input.type).toBe('text');
  });

  it('tests the connection, lists models, stores the key in memory only, and enables models as shared-credential records', async () => {
    const fetchMock = vi.fn(async () => modelsResponse(['gpt-4o', 'deepseek-chat', 'claude-sonnet-4-5']));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    type('settings-ai-gateway-url', 'gw.example.com');
    type('settings-ai-gateway-key', FIXTURE_KEY);
    await click('settings-ai-test');
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://gw.example.com/v1/models');
    expect(q('settings-ai-status')!.getAttribute('data-tone')).toBe('ok');
    expect(q('settings-ai-status-headline')!.textContent).toMatch(/已連線 · 3 個模型/);
    expect(q('settings-ai-empty')).toBeNull();
    expect(await getGatewayKey()).toBe(FIXTURE_KEY);
    expect(localStorage.getItem('lunartide_gateway_key_v1')).toBeNull();
    expect(JSON.stringify(useAppStore.getState().providers)).not.toContain(FIXTURE_KEY);
    expect(q<HTMLInputElement>('settings-ai-gateway-key')!.value).toBe('');
    expect(q('settings-ai-model-count')!.textContent).toContain('已啟用 0 / 3');

    await click('settings-ai-model-toggle-gpt-4o');
    await click('settings-ai-model-toggle-deepseek-chat');
    const providers = useAppStore.getState().providers;
    expect(providers.map((p) => p.model).sort()).toEqual(['deepseek-chat', 'gpt-4o']);
    expect(providers.every((p) => p.credentialId === GATEWAY_CREDENTIAL_ID && p.baseUrl === 'https://gw.example.com/v1' && p.apiKey === '')).toBe(true);
    // first enabled model became the default chat model
    expect(providers.find((p) => p.model === 'gpt-4o')!.isDefault).toBe(true);
    expect(useAppStore.getState().aiRoles.chat).toMatchObject({ providerId: 'gw:gpt-4o', model: 'gpt-4o' });

    await click('settings-ai-model-default-deepseek-chat');
    expect(useAppStore.getState().providers.find((p) => p.model === 'deepseek-chat')!.isDefault).toBe(true);
    expect(useAppStore.getState().providers.find((p) => p.model === 'gpt-4o')!.isDefault).toBe(false);
    expect(useAppStore.getState().aiRoles.chat).toMatchObject({ providerId: 'gw:deepseek-chat' });
    expect(q('settings-ai-status-detail')!.textContent).toContain('聊天模型：deepseek-chat');

    await click('settings-ai-model-toggle-deepseek-chat');
    expect(useAppStore.getState().providers.map((p) => p.model)).toEqual(['gpt-4o']);
    // removing the default falls back to the remaining gateway model
    expect(useAppStore.getState().providers[0].isDefault).toBe(true);
  });

  it('filters the model list and can add a custom model id', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => modelsResponse(['gpt-4o', 'gpt-4o-mini', 'qwen-max'])));
    mount();
    type('settings-ai-gateway-url', 'https://gw.example.com/v1');
    type('settings-ai-gateway-key', FIXTURE_KEY);
    await click('settings-ai-test');
    await flush();
    type('settings-ai-model-search', 'qwen');
    expect(host!.querySelectorAll('[data-testid^="settings-ai-model-row-"]')).toHaveLength(1);
    type('settings-ai-model-search', 'my-custom-model');
    expect(host!.querySelectorAll('[data-testid^="settings-ai-model-row-"]')).toHaveLength(0);
    await click('settings-ai-add-custom');
    expect(useAppStore.getState().providers.map((p) => p.model)).toEqual(['my-custom-model']);
  });

  it('shows a real, specific failure and does not save the key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    mount();
    type('settings-ai-gateway-url', 'https://gw.example.com/v1');
    type('settings-ai-gateway-key', 'wrong-fixture-key');
    await click('settings-ai-test');
    await flush();
    expect(q('settings-ai-status')!.getAttribute('data-tone')).toBe('error');
    expect(q('settings-ai-test-error')!.textContent).toContain('金鑰無效');
    expect(await getGatewayKey()).toBe('');
    expect(q('settings-ai-test')!.textContent).toBe('重新測試');
    expect(useAppStore.getState().providers).toEqual([]);
  });

  it('remember-key toggle persists plaintext and warns in one line', async () => {
    mount();
    expect(q('settings-ai-remember-note')!.textContent).toContain('重新整理後需要重新輸入');
    await click('settings-ai-remember');
    expect(q('settings-ai-remember')!.getAttribute('aria-checked')).toBe('true');
    expect(q('settings-ai-remember-note')!.textContent).toContain('明文');
  });

  it('asks for the key again when gateway records exist but the memory key is gone', async () => {
    useAiGatewayStore.setState({ baseUrl: 'https://gw.example.com/v1', status: 'ok', models: ['gpt-4o'], latencyMs: 40, testedAt: Date.now() });
    mount();
    await flush();
    expect(q('settings-ai-status')!.getAttribute('data-tone')).toBe('warn');
    expect(q('settings-ai-status-headline')!.textContent).toBe('需要重新輸入金鑰');
  });

  it('keeps legacy providers as removable entries without migrating keys', async () => {
    useAppStore.setState({ providers: [legacyProvider('p-old')], aiRoles: { chat: { providerId: '', model: '' } } as never });
    mount();
    expect(q('settings-ai-legacy')).not.toBeNull();
    expect(q('settings-ai-legacy-row-p-old')!.textContent).toContain('Legacy OpenAI');
    expect(q('settings-ai-status-detail')!.textContent).toContain('聊天模型：gpt-legacy（舊版連線）');
    expect(isGatewayProvider(useAppStore.getState().providers[0])).toBe(false);
    await click('settings-ai-legacy-remove-p-old');
    expect(useAppStore.getState().providers).toHaveLength(1);
    await click('settings-ai-legacy-confirm-p-old');
    await flush();
    expect(useAppStore.getState().providers).toEqual([]);
  });

  it('advanced settings apply to every enabled gateway record; disconnect clears key and records but not legacy ones', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => modelsResponse(['gpt-4o'])));
    useAppStore.setState({ providers: [{ ...legacyProvider('p-old'), isDefault: false }], aiRoles: { chat: { providerId: '', model: '' } } as never });
    mount();
    type('settings-ai-gateway-url', 'https://gw.example.com/v1');
    type('settings-ai-gateway-key', FIXTURE_KEY);
    await click('settings-ai-test');
    await flush();
    await click('settings-ai-model-toggle-gpt-4o');
    type('settings-ai-temperature', '0.3');
    type('settings-ai-max-tokens', '2048');
    await click('settings-ai-streaming');
    const gw = useAppStore.getState().providers.find(isGatewayProvider)!;
    expect(gw).toMatchObject({ temperature: 0.3, maxTokens: 2048, streamingEnabled: false });
    expect(useAppStore.getState().providers.find((p) => p.id === 'p-old')).toMatchObject({ temperature: 0.7, maxTokens: 4096 });

    await click('settings-ai-disconnect');
    await click('settings-ai-disconnect-confirm');
    await flush();
    expect(useAppStore.getState().providers.map((p) => p.id)).toEqual(['p-old']);
    expect(await getGatewayKey()).toBe('');
    expect(useAiGatewayStore.getState().status).toBe('idle');
  });
});
