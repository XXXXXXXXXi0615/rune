import { useMemo, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { useCharacterStore } from '@/store/useCharacterStore';
import {
  applyFrameToSubject,
  buildStoredFrameFromStudio,
  clearFrameFromSubject,
  loadAvatarFrameApply,
  persistAvatarFrameApply,
  type AvatarFrameSubject,
} from '@/features/stash/avatarFrameApply';
import { commitUserAvatarAppearance } from '@/features/stash/avatarAppearance';
import { useAvatarFrameApplyState } from '@/features/stash/useAvatarFrameApply';
import type { AvatarFrameSettings } from '@/features/stash/avatarFrameMath';

type FrameSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export function AvatarFrameApplyPanel({
  busy,
  frameKind,
  frameName,
  frameImage,
  settings,
  onStatus,
  onApplied,
}: {
  busy: boolean;
  frameKind: 'builtin' | 'custom' | 'none';
  frameName: string;
  frameImage: FrameSource | null;
  settings: AvatarFrameSettings;
  onStatus: (message: string) => void;
  onApplied?: () => void;
}) {
  const state = useAvatarFrameApplyState();
  const userName = useAppStore((store) => store.profile.displayName || '我');
  const characters = useCharacterStore((store) => store.characters);
  const visible = useMemo(() => characters.filter((item) => !item.isArchived), [characters]);
  const [pending, setPending] = useState<string | null>(null);

  const apply = async (subject: AvatarFrameSubject, label: string) => {
    const key = subject === 'user' ? 'user' : subject.characterId;
    setPending(key);
    try {
      if (frameKind === 'none') {
        const cleared = clearFrameFromSubject(subject);
        if (cleared !== 'ok') {
          onStatus('套用失敗，可能是儲存空間不足。');
          return;
        }
        if (subject === 'user') {
          const appearance = commitUserAvatarAppearance(settings);
          if (appearance === 'ok') {
            onApplied?.();
            onStatus(`已移除${label}的頭像框，形狀與裁切已同步。`);
          } else {
            onStatus('套用失敗：設定未完整保存，已保留草稿與原頭像。');
          }
        } else {
          onStatus(`已移除${label}的頭像框。`);
        }
        return;
      }
      const frame = await buildStoredFrameFromStudio({
        kind: frameKind,
        name: frameName,
        settings,
        image: frameKind === 'custom' ? frameImage : null,
      });
      if (!frame) {
        onStatus('目前沒有可套用的頭像框。請先載入內建或自訂框。');
        return;
      }
      const previous = loadAvatarFrameApply();
      const result = applyFrameToSubject(subject, frame);
      if (result !== 'ok') {
        onStatus('套用失敗，可能是儲存空間不足。');
        return;
      }
      if (subject === 'user') {
        // Success only when the frame asset AND the Profile shape/crop are durable.
        const appearance = commitUserAvatarAppearance(settings);
        if (appearance !== 'ok') {
          persistAvatarFrameApply(previous);
          onStatus('套用失敗：設定未完整保存，已保留草稿與原頭像。');
          return;
        }
        onApplied?.();
        onStatus(`已套用到${label}，形狀與裁切已同步。`);
        return;
      }
      onStatus(`已套用到${label}。`);
    } finally {
      setPending(null);
    }
  };

  const clear = (subject: AvatarFrameSubject, label: string) => {
    const result = clearFrameFromSubject(subject);
    onStatus(result === 'ok' ? `已從${label}移除頭像框。` : '移除失敗。');
  };

  const userAssigned = Boolean(state.assignments.user);
  return (
    <section className="avatar-frame-apply" aria-labelledby="avatar-frame-section-apply">
      <h3 id="avatar-frame-section-apply">套用</h3>
      <p>把目前的頭像框疊到對象的頭像上，不會改原本的頭像檔。內建框只保存引用。套用「我」會一併保存形狀與裁切設定。</p>
      <div className="avatar-frame-apply-list" role="list">
        <div className="avatar-frame-apply-row" role="listitem">
          <span>
            <strong>我</strong>
            <small>{userName}{userAssigned ? ' · 已套用' : ''}</small>
          </span>
          <button type="button" data-avatar-frame-apply="user" disabled={busy || pending !== null} onClick={() => void apply('user', '我')}>
            {pending === 'user' ? '套用中…' : '套用'}
          </button>
          <button type="button" data-avatar-frame-clear="user" disabled={busy || !userAssigned || pending !== null} onClick={() => clear('user', '我')}>移除</button>
        </div>
        {visible.map((character) => {
          const assigned = Boolean(state.assignments.characters[character.id]);
          return (
            <div className="avatar-frame-apply-row" role="listitem" key={character.id}>
              <span>
                <strong>{character.name}</strong>
                <small>{character.subtitle || '角色'}{assigned ? ' · 已套用' : ''}</small>
              </span>
              <button type="button" data-avatar-frame-apply={character.id} disabled={busy || pending !== null} onClick={() => void apply({ characterId: character.id }, character.name)}>
                {pending === character.id ? '套用中…' : '套用'}
              </button>
              <button type="button" data-avatar-frame-clear={character.id} disabled={busy || !assigned || pending !== null} onClick={() => clear({ characterId: character.id }, character.name)}>移除</button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
