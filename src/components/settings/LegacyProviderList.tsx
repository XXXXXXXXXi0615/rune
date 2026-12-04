import { useState } from 'react';
import type { ProviderConfig } from '@/types';
import { getProviderAdapterMeta } from '@/ai/providerAdapter';
import { providerRequiresApiKey } from '@/ai/providerRuntime';
import { ProviderLogo } from './ProviderLogo';

interface LegacyProviderListProps {
  providers: ProviderConfig[];
  activeId: string;
  onRemove: (provider: ProviderConfig) => void;
}

function keyLabel(provider: ProviderConfig): string {
  if (!providerRequiresApiKey(provider)) return '不需要金鑰';
  return provider.hasCredential || provider.apiKey.trim() ? '金鑰已設定' : '未設定金鑰';
}

export function LegacyProviderList({ providers, activeId, onRemove }: LegacyProviderListProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  if (providers.length === 0) return null;
  return (
    <details className="settings-ai-card settings-ai-legacy" data-testid="settings-ai-legacy">
      <summary>
        <span>
          <span className="settings-ai-eyebrow">LEGACY</span>
          <strong>舊版連線</strong>
        </span>
        <small>{providers.length} 個</small>
      </summary>
      <div className="settings-ai-advanced-body">
        <p className="settings-ai-hint">升級前建立的連線仍可使用，但不能再編輯。要換成閘道，請移除後從上方連線。</p>
        <ul className="settings-ai-legacy-list">
          {providers.map((provider) => {
            const confirming = confirmId === provider.id;
            return (
              <li key={provider.id} className="settings-ai-legacy-row" data-testid={`settings-ai-legacy-row-${provider.id}`}>
                <ProviderLogo type={provider.type} size={22} />
                <span className="settings-ai-legacy-copy">
                  <strong>{provider.name || getProviderAdapterMeta(provider.type).displayName}</strong>
                  <small>{provider.model || '尚未設定模型'} · {keyLabel(provider)}</small>
                </span>
                {provider.id === activeId && <span className="settings-ai-badge">使用中</span>}
                {confirming ? (
                  <span className="settings-ai-legacy-confirm">
                    <button type="button" className="settings-ai-btn settings-ai-btn--danger" onClick={() => { setConfirmId(null); onRemove(provider); }} data-testid={`settings-ai-legacy-confirm-${provider.id}`}>確認移除</button>
                    <button type="button" className="settings-ai-btn settings-ai-btn--quiet" onClick={() => setConfirmId(null)}>取消</button>
                  </span>
                ) : (
                  <button type="button" className="settings-ai-btn settings-ai-btn--quiet" onClick={() => setConfirmId(provider.id)} aria-label={`移除 ${provider.name}`} data-testid={`settings-ai-legacy-remove-${provider.id}`}>
                    移除
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
