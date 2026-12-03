import builtinLightningFrameSrc from '@/assets/avatar-frame/builtin-lightning-frame.png';
import type { AvatarFrameSelectionDraft } from '@/features/stash/useAvatarFrameSelectionDraft';
import { friendlyFrameName, type StoredAvatarFrame } from '@/features/stash/avatarFrameApply';
import './AvatarFramePicker.css';

function frameThumbSrc(frame: StoredAvatarFrame): string {
  return frame.kind === 'builtin' ? builtinLightningFrameSrc : frame.image.dataUrl;
}

export function AvatarFramePicker({
  draft,
  disabled = false,
}: {
  draft: AvatarFrameSelectionDraft;
  disabled?: boolean;
}) {
  if (!draft.subject) return null;
  const noneSelected = draft.draftId == null;
  return (
    <fieldset className="avatar-frame-picker" data-testid="avatar-frame-picker" disabled={disabled}>
      <legend className="avatar-frame-picker__label">頭像框</legend>
      <div className="avatar-frame-picker__options" role="radiogroup" aria-label="頭像框">
        <label className={`avatar-frame-picker__option${noneSelected ? ' is-selected' : ''}`}>
          <input
            type="radio"
            name={`avatar-frame-${draft.subjectKey}`}
            checked={noneSelected}
            onChange={() => draft.select(null)}
            data-testid="avatar-frame-option-none"
          />
          <span className="avatar-frame-picker__swatch avatar-frame-picker__swatch--none" aria-hidden="true" />
          <span className="avatar-frame-picker__name">無頭像框</span>
        </label>
        {draft.catalog.map((frame) => {
          const selected = draft.draftId === frame.id;
          return (
            <label
              key={frame.id}
              className={`avatar-frame-picker__option${selected ? ' is-selected' : ''}`}
            >
              <input
                type="radio"
                name={`avatar-frame-${draft.subjectKey}`}
                checked={selected}
                onChange={() => draft.select(frame.id)}
                data-testid={`avatar-frame-option-${frame.id}`}
              />
              <span className="avatar-frame-picker__swatch" aria-hidden="true">
                <img src={frameThumbSrc(frame)} alt="" draggable={false} />
              </span>
              <span className="avatar-frame-picker__name">{frame.kind === 'builtin' ? '閃電框' : friendlyFrameName(frame)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
