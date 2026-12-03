import { useEffect, useId, useRef, useState } from 'react';

/** Money input that keeps the raw text while typing and emits integer minor units. */
export function MoneyInput({
  value,
  currency,
  onChange,
  label,
  testId,
  disabled,
  placeholder,
}: {
  value: number;
  currency: string;
  onChange: (minor: number) => void;
  label: string;
  testId?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  const digits = currency === 'JPY' || currency === 'KRW' ? 0 : 2;
  const format = (minor: number) => (minor === 0 ? '' : (minor / (10 ** digits)).toFixed(digits));
  const [text, setText] = useState(() => format(value));
  const lastEmitted = useRef(value);
  const inputId = useId();

  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    setText(format(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, currency]);

  return (
    <label className="archive-field" htmlFor={inputId}>
      <span>{label}</span>
      <input
        id={inputId}
        data-testid={testId}
        inputMode="decimal"
        type="text"
        value={text}
        disabled={disabled}
        placeholder={placeholder ?? '0.00'}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          const normalized = raw.replace(/,/g, '').replace(/[^\d.]/g, '');
          if (!normalized) {
            lastEmitted.current = 0;
            onChange(0);
            return;
          }
          const parsed = Number(normalized);
          if (!Number.isFinite(parsed)) return;
          const minor = Math.round(parsed * (10 ** digits));
          lastEmitted.current = minor;
          onChange(minor);
        }}
        onBlur={() => setText(format(lastEmitted.current))}
      />
    </label>
  );
}

/** Text field with a visible label, used across the archive sheets. */
export function TextField({
  value,
  onChange,
  label,
  type = 'text',
  testId,
  placeholder,
  required,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  type?: 'text' | 'url' | 'date' | 'number';
  testId?: string;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <label className="archive-field" htmlFor={id}>
      <span>{label}{required ? <em aria-hidden="true"> *</em> : null}</span>
      <input
        id={id}
        data-testid={testId}
        type={type}
        value={value}
        placeholder={placeholder}
        required={required}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function SelectField<T extends string>({
  value,
  onChange,
  label,
  options,
  testId,
}: {
  value: T;
  onChange: (value: T) => void;
  label: string;
  options: { value: T; label: string }[];
  testId?: string;
}) {
  const id = useId();
  return (
    <label className="archive-field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} data-testid={testId} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
