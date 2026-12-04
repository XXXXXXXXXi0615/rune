import { useCallback, useEffect, useState } from 'react';
import { testGatewayConnection, normalizeGatewayBaseUrl } from '@/ai/gatewayConnection';
import {
  canRememberGatewayKey,
  clearGatewayKey,
  getGatewayKey,
  isGatewayKeyRemembered,
  setGatewayKey,
  setGatewayKeyRemembered,
} from '@/ai/gatewayCredential';
import { useAiGatewayStore } from '@/store/useAiGatewayStore';

export type GatewayTestPhase = 'idle' | 'testing';

interface GatewayConnectionCardProps {
  keySaved: boolean;
  onKeySavedChange: (saved: boolean) => void;
  /** Called after a successful test so the page can reconcile model records. */
  onConnected: (baseUrl: string) => void;
  phase: GatewayTestPhase;
  onPhaseChange: (phase: GatewayTestPhase) => void;
}

export function GatewayConnectionCard({
  keySaved,
  onKeySavedChange,
  onConnected,
  phase,
  onPhaseChange,
}: GatewayConnectionCardProps) {
  const baseUrl = useAiGatewayStore((s) => s.baseUrl);
  const status = useAiGatewayStore((s) => s.status);
  const errorMessage = useAiGatewayStore((s) => s.errorMessage);
  const setBaseUrl = useAiGatewayStore((s) => s.setBaseUrl);
  const applyTestResult = useAiGatewayStore((s) => s.applyTestResult);

  const [urlDraft, setUrlDraft] = useState(baseUrl);
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [remember, setRemember] = useState(() => isGatewayKeyRemembered());
  const canRemember = canRememberGatewayKey();

  useEffect(() => { setUrlDraft(baseUrl); }, [baseUrl]);

  const resolved = normalizeGatewayBaseUrl(urlDraft);
  const testing = phase === 'testing';

  const handleTest = useCallback(async () => {
    if (testing) return;
    const normalized = normalizeGatewayBaseUrl(urlDraft);
    onPhaseChange('testing');
    try {
      const key = keyDraft.trim() || (await getGatewayKey());
      const result = await testGatewayConnection(urlDraft, key);
      applyTestResult(result);
      if (result.ok && normalized.ok) {
        setBaseUrl(normalized.baseUrl);
        setUrlDraft(normalized.baseUrl);
        if (keyDraft.trim()) {
          await setGatewayKey(keyDraft, { remember });
          setKeyDraft('');
        }
        onKeySavedChange(Boolean(key));
        onConnected(normalized.baseUrl);
      }
    } finally {
      onPhaseChange('idle');
    }
  }, [applyTestResult, keyDraft, onConnected, onKeySavedChange, onPhaseChange, remember, setBaseUrl, testing, urlDraft]);

  const handleRemember = useCallback(async (next: boolean) => {
    setRemember(next);
    await setGatewayKeyRemembered(next);
  }, []);

  const handleClearKey = useCallback(async () => {
    await clearGatewayKey();
    setKeyDraft('');
    onKeySavedChange(false);
  }, [onKeySavedChange]);

  const urlHint = !urlDraft.trim()
    ? '支援任何 OpenAI 相容服務，例如 LiteLLM、new-api、OpenRouter。'
    : resolved.ok
      ? `將呼叫 ${resolved.modelsUrl}`
      : '網址格式不正確。';
  const insecure = resolved.ok && resolved.insecure;

  return (
    <section className="settings-ai-card" aria-labelledby="settings-ai-gateway-heading" data-testid="settings-ai-gateway">
      <div className="settings-ai-card-head">
        <p className="settings-ai-eyebrow">GATEWAY</p>
        <h2 id="settings-ai-gateway-heading">閘道連線</h2>
      </div>

      <label className="settings-ai-field">
        <span className="settings-ai-label">閘道網址</span>
        <input
          type="url"
          inputMode="url"
          value={urlDraft}
          onChange={(event) => setUrlDraft(event.target.value)}
          placeholder="https://gateway.example.com/v1"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          data-testid="settings-ai-gateway-url"
          aria-describedby="settings-ai-url-hint"
        />
        <small id="settings-ai-url-hint" className={resolved.ok || !urlDraft.trim() ? '' : 'is-error'} data-testid="settings-ai-url-hint">
          {urlHint}
        </small>
        {insecure && <small className="is-warn">這是 http 網址，金鑰會以明文傳輸；建議改用 https。</small>}
      </label>

      <div className="settings-ai-field">
        <label className="settings-ai-label" htmlFor="settings-ai-gateway-key">API 金鑰</label>
        <div className="settings-ai-secret">
          <input
            id="settings-ai-gateway-key"
            type={showKey ? 'text' : 'password'}
            value={keyDraft}
            onChange={(event) => setKeyDraft(event.target.value)}
            placeholder={keySaved ? '已儲存，輸入新金鑰可更換' : 'sk-…'}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            data-testid="settings-ai-gateway-key"
          />
          <button
            type="button"
            className="settings-ai-btn settings-ai-btn--quiet"
            onClick={() => setShowKey((value) => !value)}
            aria-pressed={showKey}
            data-testid="settings-ai-key-toggle"
          >
            {showKey ? '隱藏' : '顯示'}
          </button>
        </div>
        <small>{keySaved ? '金鑰已儲存，不會顯示。測試成功後才會儲存新的金鑰。' : '測試成功後才會儲存金鑰。'}</small>
      </div>

      {canRemember && (
        <div className="settings-ai-remember">
          <button
            type="button"
            role="switch"
            aria-checked={remember}
            aria-label="記住金鑰"
            className="settings-ai-switch"
            onClick={() => { void handleRemember(!remember); }}
            data-testid="settings-ai-remember"
          >
            <span className="settings-ai-switch-knob" aria-hidden="true" />
          </button>
          <div className="settings-ai-remember-copy">
            <strong>記住金鑰</strong>
            <small className={remember ? 'is-warn' : ''} data-testid="settings-ai-remember-note">
              {remember
                ? '金鑰會以明文存在這個瀏覽器，請只使用有額度上限、可隨時撤銷的閘道金鑰。'
                : '關閉時金鑰只留在記憶體，重新整理後需要重新輸入。'}
            </small>
          </div>
        </div>
      )}

      <div className="settings-ai-actions">
        <button
          type="button"
          className="settings-ai-btn settings-ai-btn--primary"
          onClick={() => { void handleTest(); }}
          disabled={testing || !resolved.ok}
          data-testid="settings-ai-test"
        >
          {testing ? '連線中…' : status === 'failed' ? '重新測試' : '測試連線'}
        </button>
        {keySaved && (
          <button
            type="button"
            className="settings-ai-btn settings-ai-btn--quiet"
            onClick={() => { void handleClearKey(); }}
            data-testid="settings-ai-clear-key"
          >
            清除金鑰
          </button>
        )}
      </div>

      {status === 'failed' && !testing && errorMessage && (
        <p className="settings-ai-callout is-error" role="alert" data-testid="settings-ai-test-error">{errorMessage}</p>
      )}
    </section>
  );
}
