import { test, expect } from '@playwright/test';
test.use({ timezoneId: 'Asia/Shanghai' });

test('semantic repository migration, atomic retention and durable replay boundary', async ({ page }) => {
  // Clean-profile repository fixture, never a user IndexedDB or Rune UI session.
  await page.route('**/retention-repository-test', route => route.fulfill({ contentType: 'text/html', body: '<title>Repository acceptance</title>' }));
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  await page.addInitScript(() => { (window as any).__retentionUnhandled = 0; window.addEventListener('unhandledrejection', () => { (window as any).__retentionUnhandled++; }); });
  await page.goto('/retention-repository-test');
  const evidence = await page.evaluate(async () => {
    const name = 'lunartide-tidewatch-v1';
    const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error); });
    const check = (value: unknown, description: string) => { if (!value) throw new Error(description); };
    const request = indexedDB.open(name, 2);
    request.onupgradeneeded = () => {
      for (const store of ['writing_events', 'activity_events', 'checkins', 'milestones', 'meta', 'review_records', 'consequences']) {
        const s = request.result.createObjectStore(store, { keyPath: store === 'meta' ? 'key' : 'id' });
        if (store === 'activity_events') { s.createIndex('timestamp', 'timestamp'); s.createIndex('type', 'type'); }
      }
    };
    const old = await new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const legacy = { id: 'legacy-1', timestamp: 1, type: 'writing', metadata: { chars: 7 } };
    const tx = old.transaction(['activity_events', 'checkins'], 'readwrite');
    tx.objectStore('activity_events').put(legacy);
    tx.objectStore('checkins').put({ id: 'old-checkin', createdAt: 1, activity: 'working' });
    await done(tx); old.close();
    const moduleUrl = '/src/features/tidewatch/repository.ts';
    const repo = await import(/* @vite-ignore */ moduleUrl);
    check(JSON.stringify(await repo.loadAllActivityEvents()) === JSON.stringify([legacy]), 'migration preserves legacy');
    const inspection = indexedDB.open(name);
    const upgraded = await new Promise<IDBDatabase>(resolve => { inspection.onsuccess = () => resolve(inspection.result); });
    check(upgraded.version === 3 && upgraded.objectStoreNames.contains('activity_daily_aggregates') && upgraded.objectStoreNames.contains('activity_dedupe'), 'explicit version 3 stores');
    const kept = upgraded.transaction('checkins').objectStore('checkins').get('old-checkin');
    check((await new Promise<any>(resolve => { kept.onsuccess = () => resolve(kept.result); })).activity === 'working', 'other store preserved');
    upgraded.close();
    const now = new Date(2026, 9, 5, 12).getTime();
    const dateAgo = (n: number) => { const d = new Date(now); d.setDate(d.getDate() - n); return d; };
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const event = (sourceId: string, day: number, chars = 3) => ({ occurredAt: dateAgo(day).getTime(), actor: 'user', kind: 'text_committed', surface: 'journal', sourceId, counts: { committedGraphemes: chars } });
    const a = event('old-source', 90, 11);
    check(await repo.saveSemanticActivity(a), 'initial accept');
    check(!await repo.saveSemanticActivity(a), 'duplicate ingest');
    const simultaneous = await Promise.all([repo.saveSemanticActivity(event('concurrent-source', 1)), repo.saveSemanticActivity(event('concurrent-source', 1))]);
    check(simultaneous.filter(Boolean).length === 1, 'concurrent acceptance once');
    check(await repo.saveSemanticActivity(event('retained-89', 89)), 'inside 90 day boundary');
    check(await repo.saveSemanticActivity(event('expired-365', 365)), 'older than aggregate horizon');
    check(await repo.saveSemanticActivity(event('retained-364', 364)), 'aggregate boundary');
    const originalPut = IDBObjectStore.prototype.put;
    for (const failedStore of ['activity_daily_aggregates', 'activity_dedupe']) {
      let injected = false;
      IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
        const req = originalPut.apply(this, args);
        if (this.name === failedStore && !injected) { injected = true; req.onsuccess = () => this.transaction.abort(); }
        return req;
      };
      let rejected = false;
      try { await repo.compactSemanticActivities(now); } catch { rejected = true; }
      finally { IDBObjectStore.prototype.put = originalPut; }
      check(rejected && injected, `${failedStore} failed transaction`);
      check((await repo.loadSemanticActivities()).length === 5, 'abort keeps raw');
      check((await repo.loadActivityDailyAggregates()).length === 0, 'abort keeps aggregates');
    }
    const result = await repo.compactSemanticActivities(now);
    check(result.pruned === 3, '90 day prune exact');
    check((await repo.loadSemanticActivities()).length === 2, 'recent raw retained');
    const aggregates = await repo.loadActivityDailyAggregates();
    check(aggregates.length === 2, '365 day cutoff exact');
    check(aggregates.find((r: any) => r.localDate === key(dateAgo(90))).metrics.userCommittedGraphemes === 11, 'single aggregate contribution');
    check(aggregates.some((r: any) => r.localDate === key(dateAgo(364))) && !aggregates.some((r: any) => r.localDate === key(dateAgo(365))), 'local inclusive aggregate window');
    check((await repo.compactSemanticActivities(now)).pruned === 0, 'same batch retry');
    check(!await repo.saveSemanticActivity(a), 'pruned source cannot replay');
    check((await repo.loadActivityDailyAggregates()).length === 2, 'aggregate not duplicated');
    const midnight = new Date(2026, 5, 1, 0, 0, 0, 0).getTime();
    await repo.saveSemanticActivity({ ...event('before-midnight', 90), occurredAt: midnight - 1 });
    await repo.saveSemanticActivity({ ...event('after-midnight', 90), occurredAt: midnight });
    await repo.saveSemanticActivity({ occurredAt: midnight, actor: 'agent', kind: 'agent_completed', surface: 'agent', sourceId: 'agent-run', counts: { commandCount: 2, changedFileCount: 1 }, durationMs: 750 });
    await repo.compactSemanticActivities(now);
    const days = await repo.loadActivityDailyAggregates();
    check(days.some((r: any) => r.localDate === key(new Date(midnight - 1))) && days.some((r: any) => r.localDate === key(new Date(midnight))), 'local midnight split');
    check(days.find((r: any) => r.localDate === key(new Date(midnight))).metrics.agentDurationMs === 750, 'distinct agent metrics');
    for (const forbidden of ['content', 'prompt', 'filePath', 'password', 'rawDiff', 'draft']) {
      let rejected = false;
      try { await repo.saveSemanticActivity({ ...event(`private-${forbidden}`, 1), [forbidden]: 'secret' }); } catch { rejected = true; }
      check(rejected, 'privacy allowlist');
    }
    // Actor/surface/kind/revision identities cannot collapse into one source marker.
    check(await repo.saveSemanticActivity({ ...a, sourceRevision: '2' }), 'new committed revision');
    check(await repo.saveSemanticActivity({ ...a, surface: 'chat' }), 'different surface');
    check(await repo.saveSemanticActivity({ occurredAt: a.occurredAt, actor: 'agent', kind: 'agent_completed', surface: a.surface, sourceId: a.sourceId, durationMs: 1 }), 'different actor/kind');
    await repo.compactSemanticActivities(now);
    const coverage = await repo.loadActivityRetentionCoverage();
    check(coverage.coverageVersion === 1 && coverage.legacyCoverage === 'unverified' && coverage.legacyRecordCount === 1, 'legacy explicitly unverified');
    check((await repo.loadAllActivityEvents()).length === 1, 'legacy remains readable');
    const dbReq = indexedDB.open(name);
    const db = await new Promise<IDBDatabase>(resolve => { dbReq.onsuccess = () => resolve(dbReq.result); });
    const forbidden = new Set(['content', 'prompt', 'filePath', 'password', 'rawDiff', 'draft', 'reasoning', 'commandOutput']);
    const inspect = (v: any) => { if (!v || typeof v !== 'object') return; for (const [k, child] of Object.entries(v)) { check(!forbidden.has(k), 'no forbidden persisted field'); inspect(child); } };
    for (const store of ['activity_events', 'activity_daily_aggregates', 'activity_dedupe']) {
      const r = db.transaction(store).objectStore(store).getAll();
      inspect(await new Promise(resolve => { r.onsuccess = () => resolve(r.result); }));
    }
    db.close();
    return { migration: true, rollback: true, boundaries: true, privacy: true, replayIdentity: a };
  });
  expect(evidence.migration && evidence.rollback && evidence.boundaries && evidence.privacy).toBe(true);
  await page.reload();
  const replay = await page.evaluate(async a => {
    const url = '/src/features/tidewatch/repository.ts';
    const repo = await import(/* @vite-ignore */ url);
    return { accepted: await repo.saveSemanticActivity(a), legacy: (await repo.loadAllActivityEvents()).length, aggregates: (await repo.loadActivityDailyAggregates()).length };
  }, evidence.replayIdentity);
  expect(replay.accepted).toBe(false);
  expect(replay.legacy).toBe(1);
  expect(replay.aggregates).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).__retentionUnhandled)).toBe(0);
  expect(errors).toEqual([]);
});

test('reload during roll-up leaves one recoverable atomic outcome', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  await page.addInitScript(() => { (window as any).__retentionUnhandled = 0; window.addEventListener('unhandledrejection', () => { (window as any).__retentionUnhandled++; }); });
  await page.route('**/retention-repository-test', route => route.fulfill({ contentType: 'text/html', body: '<title>Repository interruption</title>' }));
  await page.goto('/retention-repository-test');
  const now = new Date('2026-10-05T04:00:00Z').getTime();
  await page.evaluate(async () => {
    const url = '/src/features/tidewatch/repository.ts';
    const repo = await import(/* @vite-ignore */ url);
    await repo.saveSemanticActivity({ occurredAt: new Date(2026, 5, 1, 12).getTime(), actor: 'user', kind: 'text_committed', surface: 'journal', sourceId: 'reload-source', counts: { committedGraphemes: 20 } });
  });
  const navigation = page.waitForEvent('framenavigated', frame => frame === page.mainFrame());
  // Real navigation from a native IDB write callback. Browser may commit or abort;
  // either outcome must be atomic, and retry must end with the same single total.
  await page.evaluate(async now => {
    const url = '/src/features/tidewatch/repository.ts';
    const repo = await import(/* @vite-ignore */ url);
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore['put']>) {
      const req = put.apply(this, args);
      if (this.name === 'activity_daily_aggregates') req.onsuccess = () => location.reload();
      return req;
    };
    void repo.compactSemanticActivities(now).catch(() => { /* Expected interrupted test transaction only. */ });
  }, now);
  await navigation;
  await page.waitForLoadState('load');
  const result = await page.evaluate(async now => {
    const url = '/src/features/tidewatch/repository.ts';
    const repo = await import(/* @vite-ignore */ url);
    const beforeRaw = await repo.loadSemanticActivities();
    const beforeDaily = await repo.loadActivityDailyAggregates();
    await repo.compactSemanticActivities(now);
    const afterDaily = await repo.loadActivityDailyAggregates();
    return { beforeRaw: beforeRaw.length, beforeTotal: beforeDaily.reduce((s: number, r: any) => s + (r.metrics.userCommittedGraphemes ?? 0), 0), afterRaw: (await repo.loadSemanticActivities()).length, afterTotal: afterDaily.reduce((s: number, r: any) => s + (r.metrics.userCommittedGraphemes ?? 0), 0) };
  }, now);
  expect([[1, 0], [0, 20]]).toContainEqual([result.beforeRaw, result.beforeTotal]);
  expect(result.afterRaw).toBe(0);
  expect(result.afterTotal).toBe(20);
  expect(await page.evaluate(() => (window as any).__retentionUnhandled)).toBe(0);
  expect(errors).toEqual([]);
});
