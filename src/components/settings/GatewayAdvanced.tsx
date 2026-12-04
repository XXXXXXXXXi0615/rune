import { useState } from 'react';
import type { GatewayAdvanced } from '@/ai/gatewayConnection';

interface GatewayAdvancedSectionProps {
  value: GatewayAdvanced;
  onChange: (patch: Partial<GatewayAdvanced>) => void;
  canDisconnect: boolean;
  onDisconnect: () => void;
}

function clampNumber(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function GatewayAdvancedSection({ value, onChange, canDisconnect, onDisconnect }: GatewayAdvancedSectionProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <details className="settings-ai-card settings-ai-advanced" data-testid="settings-ai-advanced">
      <summary>
        <span>
          <span className="settings-ai-eyebrow">ADVANCED</span>
          <strong>進階</strong>
        </span>
        <small>生成參數、中斷連線</small>
      </summary>
      <div className="settings-ai-advanced-body">
        <p className="settings-ai-hint">套用到所有已啟用的閘道模型，也可以在對話裡個別調整。</p>
        <div className="settings-ai-grid">
          <label className="settings-ai-field">
            <span className="settings-ai-label">溫度（創意程度）</span>
            <input
              type="number" inputMode="decimal" min={0} max={2} step={0.1}
              value={value.temperature}
              onChange={(event) => onChange({ temperature: clampNumber(event.target.value, 0, 2, value.temperature) })}
              data-testid="settings-ai-temperature"
            />
          </label>
          <label className="settings-ai-field">
            <span className="settings-ai-label">最大輸出 Tokens</span>
            <input
              type="number" inputMode="numeric" min={64} max={200000} step={64}
              value={value.maxTokens}
              onChange={(event) => onChange({ maxTokens: Math.round(clampNumber(event.target.value, 64, 200000, value.maxTokens)) })}
              data-testid="settings-ai-max-tokens"
            />
          </label>
          <label className="settings-ai-field">
            <span className="settings-ai-label">上下文訊息數</span>
            <input
              type="number" inputMode="numeric" min={1} max={200} step={1}
              value={value.contextMessageLimit}
              onChange={(event) => onChange({ contextMessageLimit: Math.round(clampNumber(event.target.value, 1, 200, value.contextMessageLimit)) })}
              data-testid="settings-ai-context-limit"
            />
          </label>
        </div>
        <div className="settings-ai-remember">
          <button
            type="button" role="switch" aria-checked={value.streamingEnabled} aria-label="串流回應"
            className="settings-ai-switch"
            onClick={() => onChange({ streamingEnabled: !value.streamingEnabled })}
            data-testid="settings-ai-streaming"
          >
            <span className="settings-ai-switch-knob" aria-hidden="true" />
          </button>
          <div className="settings-ai-remember-copy">
            <strong>串流回應</strong>
            <small>邊產生邊顯示；關閉後會等整段回覆完成。</small>
          </div>
        </div>
        {canDisconnect && (
          <div className="settings-ai-danger">
            {confirming ? (
              <>
                <p>會清除金鑰並移除所有閘道模型，舊版連線不受影響。</p>
                <div className="settings-ai-actions">
                  <button type="button" className="settings-ai-btn settings-ai-btn--danger" onClick={() => { setConfirming(false); onDisconnect(); }} data-testid="settings-ai-disconnect-confirm">確認中斷</button>
                  <button type="button" className="settings-ai-btn settings-ai-btn--quiet" onClick={() => setConfirming(false)}>取消</button>
                </div>
              </>
            ) : (
              <button type="button" className="settings-ai-btn settings-ai-btn--danger-quiet" onClick={() => setConfirming(true)} data-testid="settings-ai-disconnect">
                中斷閘道連線
              </button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
