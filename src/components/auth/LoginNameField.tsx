import type { KeyboardEvent } from 'react';
import { MAX_LOGIN_DISPLAY_NAME } from '@/features/auth/loginGreeting';

/**
 * Rune Login — display name field.
 *
 * Presentation only. The value lives in AuthGate state until the Access Key /
 * entry challenge succeeds; only then does AuthGate write it to the existing
 * `profile.displayName`. It is never authentication input and is never sent
 * anywhere.
 */
export function LoginNameField({
  value,
  onChange,
  disabled = false,
  onEnter,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  onEnter?: () => void;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    // Never submit / create while an IME composition is being confirmed.
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      event.preventDefault();
      return;
    }
    if (!onEnter) return;
    event.preventDefault();
    onEnter();
  };
  return (
    <label className="rlg-field rlg-name-field" htmlFor="rune-name-input">
      <span>你的名字</span>
      <input
        id="rune-name-input"
        name="displayName"
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="希望 Rune 怎麼稱呼你？"
        autoComplete="nickname"
        autoCorrect="off"
        spellCheck={false}
        maxLength={MAX_LOGIN_DISPLAY_NAME}
        enterKeyHint={onEnter ? 'done' : 'next'}
        disabled={disabled}
        data-testid="rune-name-input"
      />
    </label>
  );
}
