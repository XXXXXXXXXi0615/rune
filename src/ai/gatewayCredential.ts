/**
 * The single gateway key.
 *
 * - Native (Capacitor + SecureStoragePlugin): Keychain/Keystore, always kept.
 * - Web default: memory only — gone after a reload.
 * - Web opt-in "記住金鑰": plaintext in localStorage (explicit, user-chosen).
 *
 * Deliberately independent from the legacy provider credential store so the
 * opt-in cannot change how pre-existing provider keys are stored.
 */
import { GATEWAY_CREDENTIAL_ID } from './gatewayConnection';
import { isNativeCredentialAvailable } from './credentialStore';

export const GATEWAY_KEY_LS_KEY = 'lunartide_gateway_key_v1';
const MEMORY_SLOT = '__rune_gateway_key';
const NATIVE_KEY = `lunartide_cred_${GATEWAY_CREDENTIAL_ID}`;

export type GatewayKeyPersistence = 'native' | 'local' | 'session';

function nativePlugin(): { get: (o: { key: string }) => Promise<{ value?: string }>; set: (o: { key: string; value: string }) => Promise<unknown>; remove: (o: { key: string }) => Promise<unknown> } | null {
  if (!isNativeCredentialAvailable()) return null;
  return (window as unknown as { Capacitor: { Plugins: { SecureStoragePlugin: never } } }).Capacitor.Plugins.SecureStoragePlugin;
}

function readMemory(): string {
  return ((globalThis as Record<string, unknown>)[MEMORY_SLOT] as string | undefined) ?? '';
}
function writeMemory(value: string): void {
  (globalThis as Record<string, unknown>)[MEMORY_SLOT] = value;
}
function readLocal(): string | null {
  try { return localStorage.getItem(GATEWAY_KEY_LS_KEY); } catch { return null; }
}

export function canRememberGatewayKey(): boolean {
  return !isNativeCredentialAvailable();
}

export function gatewayKeyPersistence(): GatewayKeyPersistence {
  if (isNativeCredentialAvailable()) return 'native';
  return readLocal() !== null ? 'local' : 'session';
}

export function isGatewayKeyRemembered(): boolean {
  return readLocal() !== null;
}

export async function getGatewayKey(): Promise<string> {
  const native = nativePlugin();
  if (native) {
    try { return (await native.get({ key: NATIVE_KEY })).value ?? ''; } catch { return ''; }
  }
  const local = readLocal();
  if (local !== null) return local;
  return readMemory();
}

export async function hasGatewayKey(): Promise<boolean> {
  return (await getGatewayKey()).length > 0;
}

export async function setGatewayKey(key: string, options: { remember?: boolean } = {}): Promise<void> {
  const value = key.trim();
  const native = nativePlugin();
  if (native) {
    if (value) await native.set({ key: NATIVE_KEY, value });
    else await native.remove({ key: NATIVE_KEY });
    return;
  }
  const remember = options.remember ?? isGatewayKeyRemembered();
  writeMemory(value);
  try {
    if (remember) localStorage.setItem(GATEWAY_KEY_LS_KEY, value);
    else localStorage.removeItem(GATEWAY_KEY_LS_KEY);
  } catch { /* quota / private mode: memory copy still works */ }
}

/** Toggle persistence; the current key moves with it (or is dropped from disk). */
export async function setGatewayKeyRemembered(remember: boolean): Promise<void> {
  if (isNativeCredentialAvailable()) return;
  const current = await getGatewayKey();
  writeMemory(current);
  try {
    if (remember) localStorage.setItem(GATEWAY_KEY_LS_KEY, current);
    else localStorage.removeItem(GATEWAY_KEY_LS_KEY);
  } catch { /* ignore */ }
}

export async function clearGatewayKey(): Promise<void> {
  const native = nativePlugin();
  if (native) { try { await native.remove({ key: NATIVE_KEY }); } catch { /* ignore */ } }
  writeMemory('');
  try { localStorage.removeItem(GATEWAY_KEY_LS_KEY); } catch { /* ignore */ }
}
