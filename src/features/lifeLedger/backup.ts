/**
 * Everyday Archive B1 — minimal versioned snapshot export / restore.
 *
 * Scope: the canonical Life Ledger stores only (entries, recipes,
 * cooking_logs, diet_receipts, item_lifecycle_events). No second database is
 * created, nothing is uploaded anywhere, and nothing is auto-synced.
 *
 * Restore is deliberately conservative:
 * - additive only — a record that exists only locally is NEVER deleted
 * - a record is replaced only when the incoming revision is strictly newer
 * - a dry run returns the plan without writing anything
 */

import type { LifeLedgerEntry, LifeLedgerRecipe, LifeLedgerCookingLog, LifeLedgerDietReceipt, LifeLedgerItemLifecycleEvent } from './domain';
import { lifeLedgerRepository, type LifeLedgerRepository } from './repository';
import { normalizePurchaseOrder } from './purchaseOrder';

export const LIFE_LEDGER_SNAPSHOT_KIND = 'life-ledger-snapshot';
export const LIFE_LEDGER_SNAPSHOT_VERSION = 1;

export interface LifeLedgerSnapshotCounts {
  entries: number;
  recipes: number;
  cooking_logs: number;
  diet_receipts: number;
  item_lifecycle_events: number;
}

export interface LifeLedgerSnapshot {
  kind: typeof LIFE_LEDGER_SNAPSHOT_KIND;
  version: number;
  exportedAt: string;
  counts: LifeLedgerSnapshotCounts;
  checksum: string;
  data: {
    entries: LifeLedgerEntry[];
    recipes: LifeLedgerRecipe[];
    cooking_logs: LifeLedgerCookingLog[];
    diet_receipts: LifeLedgerDietReceipt[];
    item_lifecycle_events: LifeLedgerItemLifecycleEvent[];
  };
}

export interface SnapshotValidation {
  ok: boolean;
  errors: string[];
  counts?: LifeLedgerSnapshotCounts;
  snapshot?: LifeLedgerSnapshot;
}

/** stable, dependency-free checksum (djb2 over the canonical JSON) */
export function snapshotChecksum(data: LifeLedgerSnapshot['data']): string {
  const text = JSON.stringify({
    entries: data.entries,
    recipes: data.recipes,
    cooking_logs: data.cooking_logs,
    diet_receipts: data.diet_receipts,
    item_lifecycle_events: data.item_lifecycle_events,
  });
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
  }
  return `djb2:${(hash >>> 0).toString(16).padStart(8, '0')}:${text.length}`;
}

function emptyCounts(): LifeLedgerSnapshotCounts {
  return { entries: 0, recipes: 0, cooking_logs: 0, diet_receipts: 0, item_lifecycle_events: 0 };
}

export async function collectLifeLedgerSnapshot(
  repository: LifeLedgerRepository = lifeLedgerRepository,
  now = new Date(),
): Promise<LifeLedgerSnapshot> {
  const [entries, recipes, cookingLogs, dietReceipts, lifecycleEvents] = await Promise.all([
    repository.getAllEntries(),
    repository.getRecipes(),
    repository.getCookingLogs(),
    repository.getDietReceipts(),
    repository.getAll('item_lifecycle_events'),
  ]);
  // purchase orders are re-normalized on export so a half-written record cannot
  // be baked into a snapshot in an unreadable shape
  const normalizedEntries = entries.map((entry) => entry.purchaseOrder
    ? { ...entry, purchaseOrder: normalizePurchaseOrder(entry.purchaseOrder, entry.purchaseOrder.currency) }
    : entry);
  const data: LifeLedgerSnapshot['data'] = {
    entries: normalizedEntries,
    recipes,
    cooking_logs: cookingLogs,
    diet_receipts: dietReceipts,
    item_lifecycle_events: lifecycleEvents,
  };
  return {
    kind: LIFE_LEDGER_SNAPSHOT_KIND,
    version: LIFE_LEDGER_SNAPSHOT_VERSION,
    exportedAt: now.toISOString(),
    counts: {
      entries: data.entries.length,
      recipes: data.recipes.length,
      cooking_logs: data.cooking_logs.length,
      diet_receipts: data.diet_receipts.length,
      item_lifecycle_events: data.item_lifecycle_events.length,
    },
    checksum: snapshotChecksum(data),
    data,
  };
}

export function validateSnapshot(raw: string): SnapshotValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ['檔案不是有效的 JSON。'] };
  }
  const snapshot = parsed as Partial<LifeLedgerSnapshot>;
  const errors: string[] = [];
  if (snapshot.kind !== LIFE_LEDGER_SNAPSHOT_KIND) errors.push('檔案不是日常檔案快照。');
  if (snapshot.version !== LIFE_LEDGER_SNAPSHOT_VERSION) errors.push(`不支援的快照版本：${String(snapshot.version)}。`);
  const data = snapshot.data as LifeLedgerSnapshot['data'] | undefined;
  if (!data || typeof data !== 'object') {
    errors.push('快照缺少 data。');
    return { ok: false, errors };
  }
  for (const key of ['entries', 'recipes', 'cooking_logs', 'diet_receipts', 'item_lifecycle_events'] as const) {
    if (!Array.isArray(data[key])) errors.push(`快照缺少 ${key} 陣列。`);
  }
  if (errors.length > 0) return { ok: false, errors };
  if (snapshot.checksum && snapshot.checksum !== snapshotChecksum(data)) {
    return { ok: false, errors: ['快照校驗碼不符，檔案可能被修改。'] };
  }
  return {
    ok: true,
    errors: [],
    counts: {
      entries: data.entries.length,
      recipes: data.recipes.length,
      cooking_logs: data.cooking_logs.length,
      diet_receipts: data.diet_receipts.length,
      item_lifecycle_events: data.item_lifecycle_events.length,
    },
    snapshot: snapshot as LifeLedgerSnapshot,
  };
}

export interface RestorePlan {
  added: number;
  updated: number;
  skipped: number;
  byStore: Record<keyof LifeLedgerSnapshot['data'], { added: number; updated: number; skipped: number }>;
}

function emptyPlan(): RestorePlan {
  const blank = () => ({ added: 0, updated: 0, skipped: 0 });
  return {
    added: 0, updated: 0, skipped: 0,
    byStore: { entries: blank(), recipes: blank(), cooking_logs: blank(), diet_receipts: blank(), item_lifecycle_events: blank() },
  };
}

function recordKey(store: keyof LifeLedgerSnapshot['data'], record: unknown): string {
  if (store === 'entries' || store === 'item_lifecycle_events') return (record as { id: string }).id;
  return (record as { id: string }).id;
}

function recordRevision(record: unknown): number {
  const value = (record as { revision?: number }).revision;
  return typeof value === 'number' ? value : 0;
}

export async function planSnapshotRestore(
  snapshot: LifeLedgerSnapshot,
  repository: LifeLedgerRepository = lifeLedgerRepository,
): Promise<RestorePlan> {
  const plan = emptyPlan();
  for (const store of Object.keys(snapshot.data) as (keyof LifeLedgerSnapshot['data'])[]) {
    const existing = await repository.getAll(store as never) as unknown as { id: string; revision?: number }[];
    const byId = new Map(existing.map((record) => [record.id, record]));
    for (const incoming of snapshot.data[store] as unknown as { id: string; revision?: number }[]) {
      const key = recordKey(store, incoming);
      const current = byId.get(key);
      if (!current) plan.byStore[store].added += 1;
      else if (recordRevision(incoming) > recordRevision(current)) plan.byStore[store].updated += 1;
      else plan.byStore[store].skipped += 1;
    }
  }
  for (const bucket of Object.values(plan.byStore)) {
    plan.added += bucket.added;
    plan.updated += bucket.updated;
    plan.skipped += bucket.skipped;
  }
  return plan;
}

export async function applySnapshotRestore(
  snapshot: LifeLedgerSnapshot,
  options: { repository?: LifeLedgerRepository; dryRun?: boolean } = {},
): Promise<RestorePlan> {
  const repository = options.repository ?? lifeLedgerRepository;
  const plan = await planSnapshotRestore(snapshot, repository);
  if (options.dryRun) return plan;

  for (const store of Object.keys(snapshot.data) as (keyof LifeLedgerSnapshot['data'])[]) {
    const existing = await repository.getAll(store as never) as unknown as { id: string; revision?: number }[];
    const byId = new Map(existing.map((record) => [record.id, record]));
    const toWrite = (snapshot.data[store] as unknown as { id: string; revision?: number }[]).filter((incoming) => {
      const current = byId.get(recordKey(store, incoming));
      return !current || recordRevision(incoming) > recordRevision(current);
    });
    if (toWrite.length === 0) continue;
    await repository.put(store as never, toWrite as never);
  }
  return plan;
}
