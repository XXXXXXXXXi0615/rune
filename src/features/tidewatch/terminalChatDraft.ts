/** Volatile, one-use handoff. The existing Composer owns sending. */
let pending: { conversationId: string; text: string; expires: number } | undefined;

export function stageTerminalChatDraft(conversationId: string, text: string) {
  pending = { conversationId, text, expires: Date.now() + 30_000 };
}

export function consumeTerminalChatDraft(conversationId: string) {
  if (pending && pending.expires < Date.now()) pending = undefined;
  if (pending?.conversationId !== conversationId) return;
  const text = pending.text;
  pending = undefined;
  return text;
}
