import { describe, expect, it, vi } from 'vitest';
import { createConversationOnFirstSend } from './createConversationOnFirstSend';

describe('createConversationOnFirstSend', () => {
  it('reuses an existing conversation and does not create a record', () => {
    const createConversation = vi.fn(() => 'new');
    const createConversationInProject = vi.fn(() => 'proj');
    const result = createConversationOnFirstSend('already', undefined, { createConversation, createConversationInProject });
    expect(result).toEqual({ id: 'already', created: false });
    expect(createConversation).not.toHaveBeenCalled();
    expect(createConversationInProject).not.toHaveBeenCalled();
  });

  it('creates a blank direct conversation only when sending the first message', () => {
    const createConversation = vi.fn(() => 'fresh');
    const result = createConversationOnFirstSend(undefined, undefined, {
      createConversation,
      createConversationInProject: vi.fn(),
    });
    expect(result).toEqual({ id: 'fresh', created: true });
    expect(createConversation).toHaveBeenCalledTimes(1);
  });

  it('assigns a draft to a project when that project still exists', () => {
    const createConversationInProject = vi.fn(() => 'in-project');
    const createConversation = vi.fn(() => 'fresh');
    const result = createConversationOnFirstSend(undefined, 'p1', {
      createConversation,
      createConversationInProject,
      hasProject: (id) => id === 'p1',
    });
    expect(result).toEqual({ id: 'in-project', created: true });
    expect(createConversationInProject).toHaveBeenCalledWith('p1');
    expect(createConversation).not.toHaveBeenCalled();
  });
});
