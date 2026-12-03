import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import {
  applyModelSourceSelection,
  resolvePersistedModelSource,
  useProviderModels,
} from '@/ai/models';
import {
  providerRequiresApiKey,
  resolveChatProvider,
  resolveProviderApiKey,
} from '@/ai/providerRuntime';
import {
  connectionStateLabel,
  getProviderAdapterMeta,
  normalizeConnectionState,
} from '@/ai/providerAdapter';
import type { ProviderConfig } from '@/types';
import { ProviderConfigWindow } from './ProviderConfigWindow';
import { ProviderLogo } from './ProviderLogo';
import './SettingsAiConnection.css';

function credentialLabel(provider: ProviderConfig): string {
  if (!providerRequiresApiKey(provider)) return '不需要 API Key';
  return provider.hasCredential || provider.apiKey.trim() ? '已設定' : '未設定';
}

function connectionLabel(provider: ProviderConfig): string {
  if (provider.connectionStatus === 'connected') {
    return provider.lastTestLatencyMs ? `已連接 · ${provider.lastTestLatencyMs}ms` : '已連接';
  }
  if (provider.connectionStatus === 'failed') {
    const state = normalizeConnectionState(provider.lastConnectionError || '');
    return connectionStateLabel(state);
  }
  return '尚未測試';
}

function statusTone(provider: ProviderConfig): 'ok' | 'error' | 'idle' {
  if (provider.connectionStatus === 'connected') return 'ok';
  if (provider.connectionStatus === 'failed') return 'error';
  return 'idle';
}

export function SettingsAiConnectionPage() {
  const providers = useAppStore((s) => s.providers || []);
  const aiRoles = useAppStore((s) => s.aiRoles);
  const updateProvider = useAppStore((s) => s.updateProvider);
  const setDefaultProvider = useAppStore((s) => s.setDefaultProvider);
  const setAiRole = useAppStore((s) => s.setAiRole);

  const chatRoleProviderId = aiRoles?.chat?.providerId || '';
  const activeProvider = useMemo(
    () => resolveChatProvider(aiRoles, providers).provider,
    [aiRoles, providers],
  );

  const [configProvider, setConfigProvider] = useState<ProviderConfig | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [runtimeKey, setRuntimeKey] = useState('');
  const [modelDraft, setModelDraft] = useState('');
  const [saveResult, setSaveResult] = useState('');

  const activeId = activeProvider?.id || '';
  const activeModel = activeProvider?.model || '';
  const activeType = activeProvider?.type || 'openai';
  const activeBaseUrl = activeProvider?.baseUrl || getProviderAdapterMeta(activeType).defaultBaseUrl;

  useEffect(() => {
    setModelDraft(activeModel);
    setRuntimeKey('');
    let alive = true;
    if (!activeProvider) return () => { alive = false; };
    void resolveProviderApiKey(activeProvider).then((key) => {
      if (alive) setRuntimeKey(key);
    });
    return () => { alive = false; };
  }, [activeId, activeModel, activeProvider?.credentialId, activeProvider?.hasCredential, activeProvider?.apiKey]);

  const { models, loading, error: modelsError, sync } = useProviderModels(activeType, runtimeKey, activeBaseUrl);

  const currentSource = useMemo(
    () => resolvePersistedModelSource(activeType, modelDraft),
    [activeType, modelDraft],
  );
  const modelDiscovered = models.some((model) => model.modelId === modelDraft);

  const handleSelectProvider = useCallback((id: string) => {
    if (!id || id === activeId) return;
    setDefaultProvider(id);
    // A chat role override is an explicit owner choice; keep its scope but
    // clear the stale model so the role cannot keep pointing at the old provider.
    if (chatRoleProviderId) setAiRole('chat', { providerId: id, model: '' });
    setSaveResult('');
  }, [activeId, chatRoleProviderId, setAiRole, setDefaultProvider]);

  const handleSaveModel = useCallback(() => {
    if (!activeProvider) return;
    const nextModel = applyModelSourceSelection(activeProvider, {
      providerId: activeType,
      modelId: modelDraft.trim(),
    }).model;
    const now = Date.now();
    updateProvider(activeProvider.id, {
      model: nextModel,
      connectionStatus: 'untested',
      updatedAt: now,
    });
    if (chatRoleProviderId === activeProvider.id) {
      setAiRole('chat', { model: nextModel });
    }
    setModelDraft(nextModel);
    setSaveResult(`模型已保存 · ${new Date(now).toLocaleTimeString('zh-Hant', { hour: '2-digit', minute: '2-digit' })}`);
  }, [activeProvider, activeType, chatRoleProviderId, modelDraft, setAiRole, updateProvider]);

  const handleSyncModels = useCallback(() => {
    sync();
    setSaveResult('');
  }, [sync]);

  return (
    <div className="settings-ai-connection" data-testid="settings-ai-connection">
      <section className="settings-ai-section" aria-labelledby="settings-ai-provider-heading">
        <div className="settings-ai-section-head">
          <div>
            <h2 id="settings-ai-provider-heading">AI Provider</h2>
            <p>管理既有提供者與 API 連線。</p>
          </div>
          <button
            type="button"
            className="settings-ai-btn"
            onClick={() => setShowNew(true)}
            data-testid="settings-ai-add-provider"
          >
            新增提供者
          </button>
        </div>

        {providers.length === 0 ? (
          <p className="settings-ai-empty">尚未設定提供者。新增後即可選擇模型。</p>
        ) : (
          <div className="settings-ai-provider-list" role="radiogroup" aria-label="AI Provider">
            {providers.map((provider) => {
              const selected = provider.id === activeId;
              const meta = getProviderAdapterMeta(provider.type);
              return (
                <div key={provider.id} className="settings-ai-provider-row" data-selected={selected || undefined}>
                  <label className="settings-ai-provider-choice">
                    <input
                      type="radio"
                      name="settings-ai-provider"
                      checked={selected}
                      onChange={() => handleSelectProvider(provider.id)}
                      data-testid={`settings-ai-provider-${provider.id}`}
                    />
                    <ProviderLogo type={provider.type} size={20} />
                    <span className="settings-ai-provider-copy">
                      <strong>{provider.name}</strong>
                      <small>{meta.displayName} · {provider.model || '尚未設定模型'}</small>
                      {provider.baseUrl && <small className="settings-ai-endpoint">{provider.baseUrl}</small>}
                    </span>
                  </label>
                  <div className="settings-ai-provider-side">
                    <span className={`settings-ai-status is-${statusTone(provider)}`}>{connectionLabel(provider)}</span>
                    <button
                      type="button"
                      className="settings-ai-btn settings-ai-btn--quiet"
                      onClick={() => setConfigProvider(provider)}
                      aria-label={`管理 ${provider.name}`}
                      data-testid={`settings-ai-manage-${provider.id}`}
                    >
                      管理
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="settings-ai-section" aria-labelledby="settings-ai-model-heading">
        <div className="settings-ai-section-head">
          <div>
            <h2 id="settings-ai-model-heading">聊天模型</h2>
            <p>模型清單與目前 Provider 連動。</p>
          </div>
        </div>

        {!activeProvider ? (
          <p className="settings-ai-empty">請先新增並啟用提供者。</p>
        ) : (
          <div className="settings-ai-model-form">
            <label className="settings-ai-field" data-source-id={currentSource.sourceId}>
              <span>Model ID</span>
              <div className="settings-ai-model-row">
                <input
                  value={modelDraft}
                  list="settings-ai-model-options"
                  onChange={(event) => {
                    setModelDraft(event.target.value);
                    setSaveResult('');
                  }}
                  placeholder="選擇或輸入 Model ID"
                  autoComplete="off"
                  spellCheck={false}
                  data-testid="settings-ai-model-input"
                />
                <button
                  type="button"
                  className="settings-ai-btn settings-ai-btn--quiet"
                  onClick={handleSyncModels}
                  disabled={loading}
                  aria-label={`重新取得 ${getProviderAdapterMeta(activeType).displayName} 模型`}
                >
                  {loading ? '同步中' : '同步模型'}
                </button>
              </div>
              <datalist id="settings-ai-model-options">
                {models.map((model) => <option key={model.sourceId} value={model.modelId}>{model.name}</option>)}
              </datalist>
              {modelsError && <small>無法取得模型，可直接輸入 Model ID。</small>}
              {!modelsError && modelDraft && models.length > 0 && !modelDiscovered && (
                <small data-testid="settings-ai-model-compat">
                  目前 Model 未出現在 {getProviderAdapterMeta(activeType).displayName} 最近取得的清單；可改用下拉選擇或保留自訂 ID。
                </small>
              )}
              {!modelDraft && <small data-testid="settings-ai-model-missing">請重新選擇模型後保存。</small>}
            </label>
            <div className="settings-ai-model-actions">
              <button
                type="button"
                className="settings-ai-btn settings-ai-btn--primary"
                onClick={handleSaveModel}
                data-testid="settings-ai-save-model"
              >
                保存模型
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="settings-ai-section settings-ai-summary" aria-labelledby="settings-ai-summary-heading">
        <div className="settings-ai-section-head">
          <div>
            <h2 id="settings-ai-summary-heading">儲存與連線確認</h2>
            <p>只顯示狀態，不顯示金鑰內容。</p>
          </div>
        </div>
        <dl className="settings-ai-summary-list">
          <div><dt>目前 Provider</dt><dd data-testid="settings-ai-summary-provider">{activeProvider ? `${activeProvider.name} · ${getProviderAdapterMeta(activeProvider.type).displayName}` : '未設定'}</dd></div>
          <div><dt>目前 Model</dt><dd data-testid="settings-ai-summary-model">{activeProvider?.model || '未設定'}</dd></div>
          <div><dt>API Key</dt><dd data-testid="settings-ai-summary-credential">{activeProvider ? credentialLabel(activeProvider) : '未設定'}</dd></div>
          <div><dt>連線測試</dt><dd data-testid="settings-ai-summary-connection">{activeProvider ? connectionLabel(activeProvider) : '尚未測試'}</dd></div>
          <div><dt>保存結果</dt><dd data-testid="settings-ai-summary-save">{saveResult || '尚未變更'}</dd></div>
        </dl>
      </section>

      {configProvider && (
        <ProviderConfigWindow
          provider={configProvider}
          onClose={() => setConfigProvider(null)}
          onSaved={() => {
            setSaveResult('提供者設定已保存');
            setConfigProvider(null);
          }}
        />
      )}
      {showNew && (
        <ProviderConfigWindow
          provider={null}
          onClose={() => setShowNew(false)}
          onSaved={() => {
            setSaveResult('提供者設定已保存');
            setShowNew(false);
          }}
        />
      )}
    </div>
  );
}
