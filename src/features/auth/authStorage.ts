import type { StateStorage } from 'zustand/middleware';

/** Preserve unreadable or future envelopes byte-for-byte instead of replacing them. */
function blockedEnvelope(raw: string): 'corrupt' | 'unsupported' | undefined {
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !value.state || typeof value.state !== 'object'
      || Array.isArray(value.state)) return 'corrupt';
    if (value.version != null && (!Number.isInteger(value.version) || value.version > 3)) return 'unsupported';
  } catch { return 'corrupt'; }
}

export const runeAuthPreservingStorage: StateStorage = {
  getItem(name) {
    const raw = localStorage.getItem(name);
    if (raw == null) return null;
    const reason = blockedEnvelope(raw);
    if (!reason) return raw;
    return JSON.stringify({ version: 3, state: { auth: {
      authEnabled: true, isUnlocked: false,
      quarantine: { reason, payload: raw },
    } } });
  },
  setItem(name, value) {
    const existing = localStorage.getItem(name);
    if (existing != null && blockedEnvelope(existing)) return;
    localStorage.setItem(name, value);
  },
  removeItem(name) {
    const existing = localStorage.getItem(name);
    if (existing != null && blockedEnvelope(existing)) return;
    localStorage.removeItem(name);
  },
};
