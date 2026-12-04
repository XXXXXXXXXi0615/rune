import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { useAiGatewayStore } from '@/store/useAiGatewayStore';
import { resolveChatProvider } from '@/ai/providerRuntime';
import { getCredentialStore } from '@/ai/credentialStore';
import {
  isGatewayProvider,
  normalizeGatewayBaseUrl,
  planGatewaySync,
  type GatewayAdvanced,
} from '@/ai/gatewayConnection';
import { clearGatewayKey, hasGatewayKey } from '@/ai/gatewayCredential';
import type { ProviderConfig } from '@/types';
import { GatewayConnectionCard, type GatewayTestPhase } from './GatewayConnectionCard';
import { GatewayModelList } from './GatewayModelList';
import { GatewayAdvancedSection } from './GatewayAdvanced';
import { LegacyProviderList } from './LegacyProviderList';
import './SettingsAiConnection.css';

type StatusTone = 'ok' | 'error' | 'warn' | 'idle' | 'busy';

function relativeTime(at: number | undefined, now: number): string {
  if (!at) return '';
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 45) return '剛剛';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} 分鐘前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小時前`;
  return `${Math.round(hours / 24)} 天前`;
}

export function SettingsAiConnectionPage() {
  const providers = useAppStore((s) => s.providers || []);
  const aiRoles = useAppStore((s) => s.aiRoles);
  const addProvider = useAppStore((s) => s.addProvider);
  const updateProvider = useAppStore((s) => s.updateProvider);
  const deleteProvider = useAppStore((s) => s.deleteProvider);
  const setDefaultProvider = useAppStore((s) => s.setDefaultProvider);
  const setAiRole = useAppStore((s) => s.setAiRole);

  const baseUrl = useAiGatewayStore((s) => s.baseUrl);
  const status = useAiGatewayStore((s) => s.status);
  const latencyMs = useAiGatewayStore((s) => s.latencyMs);
  const testedAt = useAiGatewayStore((s) => s.testedAt);
  const errorMessage = useAiGatewayStore((s) => s.errorMessage);
  const models = useAiGatewayStore((s) => s.models);
  const advanced = useAiGatewayStore((s) => s.advanced);
  const setAdvanced = useAiGatewayStore((s) => s.setAdvanced);
  const addCustomModel = useAiGatewayStore((s) => s.addCustomModel);
  const resetGateway = useAiGatewayStore((s) => s.reset);

  const [phase, setPhase] = useState<GatewayTestPhase>('idle');
  const [keySaved, setKeySaved] = useState(false);
  const [keyChecked, setKeyChecked] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    void hasGatewayKey().then((has) => { if (alive) { setKeySaved(has); setKeyChecked(true); } });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const gatewayProviders = useMemo(() => providers.filter(isGatewayProvider), [providers]);
  const legacyProviders = useMemo(() => providers.filter((p) => !isGatewayProvider(p)), [providers]);
  const enabledIds = useMemo(() => gatewayProviders.map((p) => p.model), [gatewayProviders]);
  const activeProvider = useMemo(() => resolveChatProvider(aiRoles, providers).provider, [aiRoles, providers]);
  const activeIsGateway = Boolean(activeProvider && isGatewayProvider(activeProvider));
  const defaultModelId = activeIsGateway ? activeProvider!.model : '';

  const label = useMemo(() => {
    const normalized = normalizeGatewayBaseUrl(baseUrl);
    return normalized.ok ? normalized.host : '閘道';
  }, [baseUrl]);

  const applySync = useCallback((nextEnabled: string[], nextAdvanced: GatewayAdvanced, urlOverride?: string) => {
    const url = urlOverride ?? baseUrl;
    const normalized = normalizeGatewayBaseUrl(url);
    if (!normalized.ok) return;
    const current = useAppStore.getState().providers || [];
    const hasUsableDefault = current.some((p) => p.enabled && p.isDefault);
    const plan = planGatewaySync(current, {
      baseUrl: normalized.baseUrl,
      label: normalized.host,
      enabledModelIds: nextEnabled,
      advanced: nextAdvanced,
      now: Date.now(),
      defaultNewRecord: !hasUsableDefault,
    });
    for (const record of plan.add) {
      addProvider(record);
      if (record.isDefault) setAiRole('chat', { providerId: record.id, model: record.model });
    }
    for (const { id, patch } of plan.update) updateProvider(id, patch);
    for (const id of plan.remove) deleteProvider(id);
    if (plan.remove.length > 0) {
      const after = useAppStore.getState();
      const stillDefault = (after.providers || []).some((p) => p.enabled && p.isDefault);
      if (!stillDefault) {
        const fallback = (after.providers || []).find((p) => p.enabled && isGatewayProvider(p));
        if (fallback) {
          setDefaultProvider(fallback.id);
          setAiRole('chat', { providerId: fallback.id, model: fallback.model });
        }
      }
    }
  }, [addProvider, baseUrl, deleteProvider, setAiRole, setDefaultProvider, updateProvider]);

  const handleConnected = useCallback((url: string) => {
    // Re-point existing records at the (possibly changed) URL and refresh their flags.
    const current = (useAppStore.getState().providers || []).filter(isGatewayProvider).map((p) => p.model);
    applySync(current, useAiGatewayStore.getState().advanced, url);
  }, [applySync]);

  const handleToggle = useCallback((modelId: string, enabled: boolean) => {
    const next = enabled ? [...enabledIds, modelId] : enabledIds.filter((id) => id !== modelId);
    applySync(next, advanced);
  }, [advanced, applySync, enabledIds]);

  const handleSetDefault = useCallback((modelId: string) => {
    const record = gatewayProviders.find((p) => p.model === modelId);
    if (!record) return;
    setDefaultProvider(record.id);
    setAiRole('chat', { providerId: record.id, model: record.model });
  }, [gatewayProviders, setAiRole, setDefaultProvider]);

  const handleAdvanced = useCallback((patch: Partial<GatewayAdvanced>) => {
    setAdvanced(patch);
    applySync(enabledIds, { ...advanced, ...patch });
  }, [advanced, applySync, enabledIds, setAdvanced]);

  const handleDisconnect = useCallback(async () => {
    for (const record of gatewayProviders) deleteProvider(record.id);
    await clearGatewayKey();
    resetGateway();
    setKeySaved(false);
  }, [deleteProvider, gatewayProviders, resetGateway]);

  const handleRemoveLegacy = useCallback(async (provider: ProviderConfig) => {
    deleteProvider(provider.id);
    try {
      const store = await getCredentialStore();
      await store.deleteCredential(provider.credentialId || `provider:${provider.id}`);
    } catch { /* credential cleanup is best-effort */ }
  }, [deleteProvider]);

  const connected = gatewayProviders.length > 0 || status === 'ok';
  const needsKey = keyChecked && !keySaved && (status === 'ok' || gatewayProviders.length > 0);

  let tone: StatusTone = 'idle';
  let headline = '尚未連線';
  if (phase === 'testing') {
    tone = 'busy';
    headline = '連線中…';
  } else if (needsKey) {
    tone = 'warn';
    headline = '需要重新輸入金鑰';
  } else if (status === 'ok') {
    tone = 'ok';
    headline = `已連線 · ${models.length} 個模型${latencyMs !== undefined ? ` · ${latencyMs}ms` : ''}`;
  } else if (status === 'failed') {
    tone = 'error';
    headline = `連線失敗${errorMessage ? ` · ${errorMessage.split('，')[0]}` : ''}`;
  }
  const tested = status !== 'idle' && phase !== 'testing' && !needsKey ? `測試於${relativeTime(testedAt, now)}` : '';
  const chatModel = activeProvider?.model
    ? `聊天模型：${activeProvider.model}${activeIsGateway ? '' : '（舊版連線）'}`
    : '尚未選擇聊天模型';

  const showIntro = !connected && status !== 'failed' && phase !== 'testing';
  const showModels = (status === 'ok' || gatewayProviders.length > 0 || models.length > 0) && phase !== 'testing';

  return (
    <div className="settings-ai-connection" data-testid="settings-ai-connection">
      <div className={`settings-ai-status is-${tone}`} role="status" aria-live="polite" data-testid="settings-ai-status" data-tone={tone}>
        <span className="settings-ai-status-dot" aria-hidden="true" />
        <span className="settings-ai-status-copy">
          <strong data-testid="settings-ai-status-headline">{headline}</strong>
          <small data-testid="settings-ai-status-detail">{[chatModel, tested].filter(Boolean).join(' · ')}</small>
        </span>
      </div>

      {showIntro && (
        <section className="settings-ai-intro" data-testid="settings-ai-empty" aria-labelledby="settings-ai-intro-heading">
          <h2 id="settings-ai-intro-heading">連接你的 AI 閘道</h2>
          <p>閘道會把多個模型整合成一個網址，Rune 只需要一組網址和金鑰。</p>
          <ol>
            <li><span>1</span>準備一個 OpenAI 相容的閘道（LiteLLM、new-api、OpenRouter 都可以）</li>
            <li><span>2</span>在下方貼上網址與金鑰</li>
            <li><span>3</span>按「測試連線」，再挑選要使用的模型</li>
          </ol>
        </section>
      )}

      <GatewayConnectionCard
        keySaved={keySaved}
        onKeySavedChange={setKeySaved}
        onConnected={handleConnected}
        phase={phase}
        onPhaseChange={setPhase}
      />

      {showModels && (
        <GatewayModelList
          models={models}
          enabledIds={enabledIds}
          defaultId={defaultModelId}
          onToggle={handleToggle}
          onSetDefault={handleSetDefault}
          onAddCustom={addCustomModel}
        />
      )}

      <GatewayAdvancedSection
        value={advanced}
        onChange={handleAdvanced}
        canDisconnect={connected || keySaved}
        onDisconnect={() => { void handleDisconnect(); }}
      />

      <LegacyProviderList
        providers={legacyProviders}
        activeId={activeIsGateway ? '' : (activeProvider?.id ?? '')}
        onRemove={(provider) => { void handleRemoveLegacy(provider); }}
      />
    </div>
  );
}
