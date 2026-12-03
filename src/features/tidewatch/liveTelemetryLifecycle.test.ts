import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class Source {
  static instances: Source[] = [];
  onerror: (() => void) | null = null;
  closed = false;
  listeners = new Map<string, (event: { data: string }) => void>();
  readonly url: string;
  constructor(url: string) { this.url = url; Source.instances.push(this); }
  close() { this.closed = true; }
  addEventListener(name: string, callback: (event: { data: string }) => void) { this.listeners.set(name, callback); }
}

const releases: (() => void)[] = [];
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); Source.instances = []; vi.stubGlobal('EventSource', Source); });
afterEach(() => { releases.splice(0).forEach(release => release()); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('live telemetry document lifetime', () => {
  it('closes before unload, ignores disposed callbacks, and resumes on pageshow', async () => {
    const { connectLiveTelemetry, liveTelemetry } = await import('./liveTelemetry');
    releases.push(connectLiveTelemetry());
    const old = Source.instances[0];
    const lateError = old.onerror!;
    const lateMessage = old.listeners.get('telemetry')!;
    window.dispatchEvent(new Event('beforeunload'));
    expect(old.closed).toBe(true);
    lateError();
    lateMessage({ data: JSON.stringify({ source: 'codex-app-server', ownership: 'relay-owned', historical: false,
      connection: 'ready', threadId: 'late-thread', updatedAt: 10 }) });
    vi.advanceTimersByTime(20000);
    expect(Source.instances).toHaveLength(1);
    expect(liveTelemetry.getSnapshot().connection).toBe('disconnected');
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
    expect(Source.instances).toHaveLength(2);
    expect(Source.instances[1].url).toBe('http://127.0.0.1:47832/events');
  });

  it('last consumer closes once; remount reconnects and no timer survives cleanup', async () => {
    const { connectLiveTelemetry } = await import('./liveTelemetry');
    const a = connectLiveTelemetry(), b = connectLiveTelemetry();
    releases.push(a, b);
    expect(Source.instances).toHaveLength(1);
    a(); a();
    expect(Source.instances[0].closed).toBe(false);
    Source.instances[0].onerror!();
    b();
    vi.advanceTimersByTime(20000);
    expect(Source.instances).toHaveLength(1);
    window.dispatchEvent(new Event('pageshow'));
    expect(Source.instances).toHaveLength(1);
    releases.push(connectLiveTelemetry());
    expect(Source.instances).toHaveLength(2);
  });

  it('preserves the two-second reconnect for real transport loss in an active document', async () => {
    const { connectLiveTelemetry } = await import('./liveTelemetry');
    releases.push(connectLiveTelemetry());
    Source.instances[0].onerror!();
    vi.advanceTimersByTime(1999);
    expect(Source.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(Source.instances).toHaveLength(2);
  });
});
