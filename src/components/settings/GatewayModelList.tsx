import { useMemo, useState } from 'react';

const PAGE_SIZE = 40;

interface GatewayModelListProps {
  models: string[];
  enabledIds: string[];
  defaultId: string;
  onToggle: (modelId: string, enabled: boolean) => void;
  onSetDefault: (modelId: string) => void;
  onAddCustom: (modelId: string) => void;
}

export function GatewayModelList({
  models,
  enabledIds,
  defaultId,
  onToggle,
  onSetDefault,
  onAddCustom,
}: GatewayModelListProps) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const all = useMemo(() => Array.from(new Set([...enabledIds, ...models])), [enabledIds, models]);
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle ? all.filter((id) => id.toLowerCase().includes(needle)) : all;
    return [...filtered].sort((a, b) => {
      const ea = enabledIds.includes(a) ? 0 : 1;
      const eb = enabledIds.includes(b) ? 0 : 1;
      return ea - eb || a.localeCompare(b);
    });
  }, [all, enabledIds, query]);
  const visible = rows.slice(0, limit);
  const trimmed = query.trim();
  const canAddCustom = trimmed.length > 0 && !all.some((id) => id.toLowerCase() === trimmed.toLowerCase());

  return (
    <section className="settings-ai-card" aria-labelledby="settings-ai-models-heading" data-testid="settings-ai-models">
      <div className="settings-ai-card-head settings-ai-card-head--row">
        <div>
          <p className="settings-ai-eyebrow">MODELS</p>
          <h2 id="settings-ai-models-heading">模型</h2>
        </div>
        <span className="settings-ai-count" data-testid="settings-ai-model-count">
          已啟用 {enabledIds.length} / {all.length}
        </span>
      </div>

      <input
        type="search"
        className="settings-ai-search"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
        placeholder="搜尋模型，或輸入 Model ID"
        aria-label="搜尋模型"
        autoComplete="off"
        spellCheck={false}
        data-testid="settings-ai-model-search"
      />

      {canAddCustom && (
        <button
          type="button"
          className="settings-ai-add-custom"
          onClick={() => { onAddCustom(trimmed); onToggle(trimmed, true); setQuery(''); }}
          data-testid="settings-ai-add-custom"
        >
          <span aria-hidden="true">＋</span> 加入「{trimmed}」
        </button>
      )}

      {rows.length === 0 && !canAddCustom ? (
        <p className="settings-ai-empty-note" data-testid="settings-ai-model-empty">
          {all.length === 0 ? '閘道沒有回傳模型，可以直接輸入 Model ID 加入。' : '沒有符合的模型。'}
        </p>
      ) : (
        <ul className="settings-ai-model-list" data-testid="settings-ai-model-list">
          {visible.map((id) => {
            const enabled = enabledIds.includes(id);
            const isDefault = enabled && id === defaultId;
            return (
              <li key={id} className="settings-ai-model-row" data-enabled={enabled || undefined} data-testid={`settings-ai-model-row-${id}`}>
                <span className="settings-ai-model-id" title={id}>{id}</span>
                <div className="settings-ai-model-controls">
                  {enabled && (
                    <button
                      type="button"
                      className={`settings-ai-chip${isDefault ? ' is-active' : ''}`}
                      onClick={() => onSetDefault(id)}
                      aria-pressed={isDefault}
                      aria-label={isDefault ? `${id} 是預設聊天模型` : `將 ${id} 設為預設聊天模型`}
                      data-testid={`settings-ai-model-default-${id}`}
                    >
                      {isDefault ? '預設' : '設為預設'}
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={`啟用 ${id}`}
                    className="settings-ai-switch"
                    onClick={() => onToggle(id, !enabled)}
                    data-testid={`settings-ai-model-toggle-${id}`}
                  >
                    <span className="settings-ai-switch-knob" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {rows.length > visible.length && (
        <button type="button" className="settings-ai-btn settings-ai-btn--quiet settings-ai-more" onClick={() => setLimit((value) => value + PAGE_SIZE)} data-testid="settings-ai-model-more">
          顯示更多（還有 {rows.length - visible.length} 個）
        </button>
      )}
    </section>
  );
}
