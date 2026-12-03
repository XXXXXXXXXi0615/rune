import type { AppData, Message } from '@/types';

// Local user's choices only; not remote participant reactions or message sends.
export const QUICK_REACTIONS = ['👍', '👎', '❤️', '😂', '🎉'] as const;
export const MORE_REACTIONS = ['😊', '😍', '🥰', '😮', '😢', '🤔', '🙏', '👏', '🔥', '✨', '💯', '👀', '🤝', '💪', '🌙'] as const;
export const REACTION_LABELS: Record<string, string> = {
  '👍': '讚', '👎': '不贊同', '❤️': '愛心', '😂': '大笑', '🎉': '慶祝',
  '😊': '微笑', '😍': '喜愛', '🥰': '溫暖', '😮': '驚訝', '😢': '難過',
  '🤔': '思考', '🙏': '感謝', '👏': '鼓掌', '🔥': '火熱', '✨': '閃耀',
  '💯': '滿分', '👀': '關注', '🤝': '握手', '💪': '加油', '🌙': '月亮',
};
const allowed = new Set<string>([...QUICK_REACTIONS, ...MORE_REACTIONS]);
export function normalizeLocalReactions(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string' && allowed.has(v)))] : [];
}
export function canReact(message: Message): boolean {
  return !message.revoked && !message.deletedAt && !message.deletedForSelfAt && !message.deletedForAllAt
    && message.messageState !== 'expired';
}
export function toggleLocalReaction(state: AppData, conversationId: string, messageId: string, emoji: string): Partial<AppData> {
  const conversation = state.conversations.find(c => c.id === conversationId);
  const message = conversation?.messages.find(m => m.id === messageId);
  if (!message || !canReact(message) || !allowed.has(emoji)) return {};
  const current = normalizeLocalReactions(message.localReactions);
  const localReactions = current.includes(emoji) ? current.filter(e => e !== emoji) : [...current, emoji];
  const patch = (m: Message): Message => m.id === messageId ? { ...m, localReactions } : m;
  return {
    conversations: state.conversations.map(c => c.id === conversationId ? { ...c, messages: c.messages.map(patch) } : c),
    ...(state.activeConversationId === conversationId ? { messages: state.messages.map(patch) } : {}),
  };
}
