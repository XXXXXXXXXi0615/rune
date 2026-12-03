import { describe, it, expect } from 'vitest';
import { createDefaultStore, normalizeStore } from '@/store/storage';
import { normalizeLocalReactions, toggleLocalReaction } from '@/features/chat/messageReactions';
import type { AppData, Message } from '@/types';
const message = (id: string): Message => ({ id, sender: 'me', type: 'text', content: '合成測試訊息', status: 'sent', time: '2026-11-12T00:00:00Z' });
function fixture(): AppData {
 const messages = [message('shared-id'), message('second')];
 return { ...createDefaultStore(), activeConversationId: 'a', messages, conversations: ['a','b'].map(id => ({ id, title:id, kind:'direct', messages: messages.map(m=>({...m})), createdAt:1, updatedAt:1, participants:[] })) };
}
describe('local message reactions',()=>{
 it('scopes duplicate message IDs to their conversation, preserves message and timestamps',()=>{
  const s=fixture();const p=toggleLocalReaction(s,'a','shared-id','👍');
  expect(p.conversations![0].messages[0].localReactions).toEqual(['👍']);
  expect(p.conversations![1]).toBe(s.conversations[1]);
  expect(p.messages![1]).toBe(s.messages[1]);
  expect(p.messages![0]).toEqual({...s.messages[0],localReactions:['👍']});
  expect(p.conversations![0].updatedAt).toBe(1);
 });
 it('inactive conversation never changes active mirror',()=>{expect(toggleLocalReaction(fixture(),'b','shared-id','❤️').messages).toBeUndefined();});
 it('toggles independently without sending a message',()=>{
  let s=fixture();for(const e of ['👍','❤️','👍'])s={...s,...toggleLocalReaction(s,'a','shared-id',e)};
  expect(s.messages[0].localReactions).toEqual(['❤️']);expect(s.messages).toHaveLength(2);
 });
 it('rejects missing, revoked, deleted, expired messages and invalid reactions',()=>{
  expect(toggleLocalReaction(fixture(),'missing','shared-id','👍')).toEqual({});
  expect(toggleLocalReaction(fixture(),'a','missing','👍')).toEqual({});
  expect(toggleLocalReaction(fixture(),'a','shared-id','<script>')).toEqual({});
  for(const patch of [{revoked:true},{deletedAt:1},{deletedForSelfAt:1},{deletedForAllAt:1},{messageState:'expired' as const}]){
   const s=fixture();Object.assign(s.conversations[0].messages[0],patch);expect(toggleLocalReaction(s,'a','shared-id','👍')).toEqual({});
  }
 });
 it('normalizes bounded choices and tolerates old and malformed backups',()=>{
  expect(normalizeLocalReactions(['👍','👍',null,'junk','❤️'])).toEqual(['👍','❤️']);expect(normalizeLocalReactions('👍')).toEqual([]);
  const s=fixture();expect(normalizeStore(s).conversations[0].messages[0].localReactions).toBeUndefined();
  Object.assign(s.conversations[0].messages[0],{localReactions:['👍','👍','junk']});
  expect(normalizeStore(JSON.parse(JSON.stringify(s))).conversations[0].messages[0].localReactions).toEqual(['👍']);
 });
});
