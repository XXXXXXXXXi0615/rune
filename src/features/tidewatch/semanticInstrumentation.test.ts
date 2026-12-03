import { describe, expect, it, vi } from 'vitest';
const saveSemanticActivity = vi.hoisted(() => vi.fn());
vi.mock('./repository', () => ({ saveSemanticActivity, saveActivityEvents: vi.fn(), loadAllActivityEvents: vi.fn(async () => []) }));
import { flushSemanticActivity, recordCommittedText, useActivityLedgerStore } from './activityLedgerStore';

describe('canonical semantic queue', () => {
  it('keeps metadata after bounded retry exhaustion and permits explicit safe retry', async () => {
    vi.useFakeTimers();
    saveSemanticActivity.mockRejectedValue(new Error('temporary IDB failure'));
    recordCommittedText('chat', 'committed-1', 'private content', 1000);
    await flushSemanticActivity();
    await vi.runAllTimersAsync();
    expect(saveSemanticActivity).toHaveBeenCalledTimes(4);
    expect(useActivityLedgerStore.getState().semanticPersistence).toBe('retry-pending');
    expect(useActivityLedgerStore.getState().pendingSemantic).toHaveLength(1);
    expect(JSON.stringify(useActivityLedgerStore.getState().pendingSemantic)).not.toContain('private content');
    saveSemanticActivity.mockResolvedValue(true);
    await flushSemanticActivity();
    expect(useActivityLedgerStore.getState().pendingSemantic).toHaveLength(0);
    expect(useActivityLedgerStore.getState().semanticPersistence).toBe('idle');
    vi.useRealTimers();
  });
});
