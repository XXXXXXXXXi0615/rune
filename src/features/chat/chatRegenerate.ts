export type RegeneratableMessage = {
  id: string;
  sender: string;
  type: string;
  content?: string;
};

export type RegeneratePlan = {
  userMessageId: string;
  userText: string;
  removeIds: string[];
};

/** Find the user turn before an assistant reply and every assistant message in that turn. */
export function planAssistantRegenerate(
  messages: readonly RegeneratableMessage[],
  messageId: string,
): RegeneratePlan | null {
  const index = messages.findIndex((message) => message.id === messageId);
  if (index < 0) return null;
  const target = messages[index];
  if (target.sender !== 'assistant') return null;

  let userIndex = -1;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (messages[i].sender === 'me' && messages[i].type === 'text' && messages[i].content?.trim()) {
      userIndex = i;
      break;
    }
  }
  if (userIndex < 0) return null;

  const removeIds: string[] = [];
  for (let i = userIndex + 1; i < messages.length; i += 1) {
    if (messages[i].sender === 'me') break;
    if (messages[i].sender === 'assistant') removeIds.push(messages[i].id);
  }
  if (!removeIds.length) return null;

  return {
    userMessageId: messages[userIndex].id,
    userText: messages[userIndex].content!.trim(),
    removeIds,
  };
}
