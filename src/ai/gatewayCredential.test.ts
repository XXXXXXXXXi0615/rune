import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  GATEWAY_KEY_LS_KEY,
  canRememberGatewayKey,
  clearGatewayKey,
  gatewayKeyPersistence,
  getGatewayKey,
  hasGatewayKey,
  isGatewayKeyRemembered,
  setGatewayKey,
  setGatewayKeyRemembered,
} from './gatewayCredential';

const FIXTURE_KEY = 'fixture-gateway-key-not-real';

beforeEach(async () => { await clearGatewayKey(); localStorage.clear(); });
afterEach(async () => { await clearGatewayKey(); });

describe('gateway key storage (web)', () => {
  it('is memory-only by default: nothing is written to localStorage', async () => {
    expect(canRememberGatewayKey()).toBe(true);
    await setGatewayKey(FIXTURE_KEY);
    expect(await getGatewayKey()).toBe(FIXTURE_KEY);
    expect(await hasGatewayKey()).toBe(true);
    expect(gatewayKeyPersistence()).toBe('session');
    expect(localStorage.getItem(GATEWAY_KEY_LS_KEY)).toBeNull();
    expect(JSON.stringify(Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i)!)])))).not.toContain(FIXTURE_KEY);
  });

  it('simulated reload loses a memory-only key but keeps a remembered one', async () => {
    await setGatewayKey(FIXTURE_KEY);
    (globalThis as Record<string, unknown>).__rune_gateway_key = '';
    expect(await hasGatewayKey()).toBe(false);

    await setGatewayKey(FIXTURE_KEY, { remember: true });
    expect(gatewayKeyPersistence()).toBe('local');
    expect(localStorage.getItem(GATEWAY_KEY_LS_KEY)).toBe(FIXTURE_KEY);
    (globalThis as Record<string, unknown>).__rune_gateway_key = '';
    expect(await getGatewayKey()).toBe(FIXTURE_KEY);
  });

  it('toggling remember moves the current key to / off disk', async () => {
    await setGatewayKey(FIXTURE_KEY);
    await setGatewayKeyRemembered(true);
    expect(isGatewayKeyRemembered()).toBe(true);
    expect(localStorage.getItem(GATEWAY_KEY_LS_KEY)).toBe(FIXTURE_KEY);
    await setGatewayKeyRemembered(false);
    expect(isGatewayKeyRemembered()).toBe(false);
    expect(localStorage.getItem(GATEWAY_KEY_LS_KEY)).toBeNull();
    expect(await getGatewayKey()).toBe(FIXTURE_KEY);
  });

  it('a later set keeps the existing remember choice unless overridden', async () => {
    await setGatewayKey('first', { remember: true });
    await setGatewayKey('second');
    expect(localStorage.getItem(GATEWAY_KEY_LS_KEY)).toBe('second');
    await setGatewayKey('third', { remember: false });
    expect(localStorage.getItem(GATEWAY_KEY_LS_KEY)).toBeNull();
  });

  it('clear removes memory and disk copies', async () => {
    await setGatewayKey(FIXTURE_KEY, { remember: true });
    await clearGatewayKey();
    expect(await hasGatewayKey()).toBe(false);
    expect(localStorage.getItem(GATEWAY_KEY_LS_KEY)).toBeNull();
  });
});
