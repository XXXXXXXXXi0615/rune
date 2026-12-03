import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IdentityAvatar } from '@/components/chat/ConversationAvatars';
import { useCharacterDms } from '@/features/characterDm/useCharacterDms';
import {
  counterpartId,
  findThread,
  groupDisplayTitle,
  listThreadsForViewer,
  parentGroupLabel,
  resolveParentGroupPresence,
  type CharacterDmThread,
  type ParentGroupRef,
  unreadCountForThread,
} from '@/features/characterDm/characterDmStorage';
import { isCanonicalSelfParticipant, type EffectiveGroupParticipant } from '@/features/groupChat/participants';
import { useAppStore } from '@/store/useAppStore';
import { useIdentityStore } from '@/store/useIdentityStore';
import type { Conversation } from '@/types';
import './CharacterDmOverlays.css';

function overlayRoot() {
  return document.getElementById('app') || document.body;
}


function memberName(members: readonly EffectiveGroupParticipant[] | undefined, id: string, selfName: string, fallback?: string) {
  const member = members?.find((item) => item.identityId === id);
  if (member && isCanonicalSelfParticipant(member)) {
    return member.participant?.displayNameOverride?.trim() || selfName || member.displayName;
  }
  return member?.displayName || fallback || id;
}

function formatJoined(timestamp?: number) {
  if (!timestamp) return null;
  try {
    return new Date(timestamp).toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return null;
  }
}

function formatClock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function formatActivity(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return formatClock(iso);
  return date.toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' });
}

function dateLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  if (start(date) === start(today)) return '今天';
  if (start(date) === start(today) - 86400000) return '昨天';
  return date.toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
}

function groupMeta(group: Conversation | undefined, groups: readonly ParentGroupRef[], thread: CharacterDmThread) {
  const presence = resolveParentGroupPresence(thread.parentGroupId, groups);
  const ref = groups.find((item) => item.id === thread.parentGroupId) || (group?.id === thread.parentGroupId ? group : undefined);
  return {
    presence,
    badge: parentGroupLabel(presence),
    title: groupDisplayTitle(ref, thread.parentGroupTitle || '未命名群聊'),
  };
}

export function CharacterDmList({
  open,
  group,
  groups,
  members,
  viewerId,
  onClose,
  onOpenThread,
  onStartDm,
}: {
  open: boolean;
  group?: Conversation;
  groups: readonly ParentGroupRef[];
  members: readonly EffectiveGroupParticipant[];
  viewerId: string;
  onClose: () => void;
  onOpenThread: (threadId: string) => void;
  onStartDm: (targetId: string) => void;
}) {
  const { state } = useCharacterDms();
  const selfName = useAppStore((state) => state.profile.displayName?.trim() || state.userName || '我');
  const identities = useIdentityStore((state) => state.identities);
  const identityName = (id: string) => identities.find((item) => item.id === id)?.displayName;
  const [tab, setTab] = useState<'threads' | 'members'>('threads');
  const [query, setQuery] = useState('');
  const panelRef = useRef<HTMLElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    requestAnimationFrame(() => panel?.querySelector<HTMLElement>('button, input')?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]'));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      requestAnimationFrame(() => {
        if (returnFocusRef.current?.isConnected) returnFocusRef.current.focus();
      });
    };
  }, [onClose, open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setTab('threads');
  }, [open, viewerId]);

  if (!open) return null;
  const validViewer = members.some((member) => member.identityId === viewerId);
  const mine = group && validViewer ? listThreadsForViewer(state, group.id, viewerId) : [];
  const needle = query.trim().toLocaleLowerCase();
  const visibleThreads = mine.filter((thread) => {
    const other = counterpartId(thread, viewerId);
    const label = memberName(members, other, selfName, identityName(other));
    const last = thread.messages[thread.messages.length - 1]?.content || '';
    return !needle || `${label} ${last}`.toLocaleLowerCase().includes(needle);
  });
  const visibleMembers = members.filter((member) => {
    if (member.identityId === viewerId || member.identity?.archived) return false;
    const label = memberName(members, member.identityId, selfName, identityName(member.identityId));
    return !needle || label.toLocaleLowerCase().includes(needle);
  });
  const viewerLabel = memberName(members, viewerId, selfName, identityName(viewerId));

  return createPortal(
    <div className="cdm-overlay" onMouseDown={onClose} data-testid="character-dm-list">
      <section ref={panelRef} className="cdm-sheet cdm-hub" role="dialog" aria-modal="true" aria-labelledby="cdm-list-title" onMouseDown={(event) => event.stopPropagation()}>
        <header className="cdm-sheet-header">
          <div>
            <h2 id="cdm-list-title">私信</h2>
            <p data-testid="character-dm-viewer">以 {viewerLabel} 查看 · 仅限当前群组</p>
          </div>
          <div className="cdm-header-actions">
            <button type="button" className="cdm-icon-btn" onClick={() => setTab('members')} aria-label="新增私信">＋</button>
            <button type="button" className="cdm-icon-btn" onClick={onClose} aria-label="返回群聊">×</button>
          </div>
        </header>
        <label className="cdm-search">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tab === 'threads' ? '搜尋私信' : '搜尋成员'} aria-label={tab === 'threads' ? '搜尋私信' : '搜尋成员'} />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="清除搜尋">×</button>}
        </label>
        <div className="cdm-tabs" role="tablist" aria-label="私信中心">
          <button type="button" role="tab" aria-selected={tab === 'threads'} className={tab === 'threads' ? 'is-selected' : ''} onClick={() => setTab('threads')}>对话</button>
          <button type="button" role="tab" aria-selected={tab === 'members'} className={tab === 'members' ? 'is-selected' : ''} onClick={() => setTab('members')}>成员</button>
        </div>
        {tab === 'threads' ? <ul className="cdm-thread-list" data-testid="character-dm-conversations">
          {visibleThreads.length === 0 && <li className="cdm-empty"><strong>{query ? '找不到私信' : '还没有私信'}</strong><span>{query ? '换个名称或内容试试。' : '从成员列表选择一位成员开始。'}</span>{!query && <button type="button" onClick={() => setTab('members')}>开始私信</button>}</li>}
          {visibleThreads.map((thread) => {
            const other = counterpartId(thread, viewerId);
            const label = memberName(members, other, selfName, identityName(other));
            const last = thread.messages[thread.messages.length - 1];
            const meta = groupMeta(group, groups, thread);
            const unread = unreadCountForThread(thread, viewerId);
            return (
              <li key={thread.id}>
                <button type="button" className="cdm-thread-row" onClick={() => onOpenThread(thread.id)}>
                  <IdentityAvatar identityId={other} size={46} label={label} />
                  <span className="cdm-thread-copy">
                    <span className="cdm-thread-name">
                      {label}
                      {meta.badge && <span className="cdm-gone-badge">{meta.badge}</span>}
                    </span>
                    <span className="cdm-thread-preview">{last?.content || '還沒有訊息'}</span>
                  </span>
                  <span className="cdm-thread-meta">
                    <time dateTime={last?.time}>{last ? formatActivity(last.time) : ''}</time>
                    {unread > 0 && <span className="cdm-unread" aria-label={`${unread} 則未讀`}>{unread > 99 ? '99+' : unread}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul> : <ul className="cdm-member-list" data-testid="character-dm-members">
          {visibleMembers.length === 0 && <li className="cdm-empty"><strong>{query ? '找不到成员' : '没有可私信的成员'}</strong></li>}
          {visibleMembers.map((member) => {
            const label = memberName(members, member.identityId, selfName, identityName(member.identityId));
            const existing = mine.find((thread) => thread.participantIds.includes(member.identityId));
            return <li key={member.identityId}>
              <button type="button" className="cdm-member-row" onClick={() => existing ? onOpenThread(existing.id) : onStartDm(member.identityId)}>
                <IdentityAvatar identityId={member.identityId} participant={member.participant} legacyParticipant={member.legacyParticipant} size={48} label={label} />
                <span><strong>{label}</strong><small>{existing ? '打开既有私信' : '开始私信'}</small></span>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
              </button>
            </li>;
          })}
        </ul>}
      </section>
    </div>,
    overlayRoot(),
  );
}

export function CharacterDmPartnerPicker({
  open,
  targetId,
  members,
  onCancel,
  onPick,
}: {
  open: boolean;
  targetId: string;
  members: readonly EffectiveGroupParticipant[];
  onCancel: () => void;
  onPick: (speakerId: string) => void;
}) {
  const selfName = useAppStore((state) => state.profile.displayName?.trim() || state.userName || '我');
  if (!open) return null;
  const target = members.find((member) => member.identityId === targetId);
  const targetLabel = target ? memberName(members, targetId, selfName) : targetId;
  const others = members.filter((member) => member.identityId !== targetId);
  return createPortal(
    <div className="cdm-overlay" onMouseDown={onCancel} data-testid="character-dm-partner-picker">
      <section className="cdm-sheet cdm-sheet-sm" role="dialog" aria-modal="true" aria-labelledby="cdm-pick-title" onMouseDown={(event) => event.stopPropagation()}>
        <header className="cdm-sheet-header">
          <h2 id="cdm-pick-title">要以誰的身分寫給 {targetLabel}？</h2>
          <button type="button" className="cdm-icon-btn" onClick={onCancel} aria-label="取消">×</button>
        </header>
        <ul className="cdm-thread-list">
          {others.map((member) => {
            const label = memberName(members, member.identityId, selfName);
            return (
              <li key={member.identityId}>
                <button type="button" className="cdm-thread-row" onClick={() => onPick(member.identityId)}>
                  <IdentityAvatar identityId={member.identityId} participant={member.participant} legacyParticipant={member.legacyParticipant} size={40} label={label} />
                  <span className="cdm-thread-name">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>,
    overlayRoot(),
  );
}

export function CharacterDmThread({
  threadId,
  group,
  groups,
  members,
  viewerId,
  onClose,
  onViewProfile,
}: {
  threadId: string;
  group?: Conversation;
  groups: readonly ParentGroupRef[];
  members: readonly EffectiveGroupParticipant[];
  viewerId: string;
  onClose: () => void;
  onViewProfile?: (identityId: string) => void;
}) {
  const { state, appendThreadMessage, setThreadSpeaker, markThreadRead } = useCharacterDms();
  const identities = useIdentityStore((state) => state.identities);
  const selfName = useAppStore((store) => store.profile.displayName?.trim() || store.userName || '我');
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const thread = findThread(state, threadId);
  const speakerId = thread?.participantIds.includes(viewerId) ? viewerId : '';
  const otherId = thread ? counterpartId(thread, speakerId) : '';
  const speakerLabel = memberName(members, speakerId, selfName, identities.find((item) => item.id === speakerId)?.displayName);
  const otherLabel = memberName(members, otherId, selfName, identities.find((item) => item.id === otherId)?.displayName);
  const otherMember = members.find((member) => member.identityId === otherId);
  const otherIdentity = identities.find((item) => item.id === otherId);
  const joined = formatJoined(otherMember?.joinedAt || otherIdentity?.createdAt);
  const meta = thread ? groupMeta(group, groups, thread) : { presence: 'missing' as const, badge: '群已刪除', title: '' };

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread?.messages.length, threadId]);

  useEffect(() => {
    if (!thread || !speakerId) return;
    if (thread.currentSpeakerId !== speakerId) setThreadSpeaker(thread.id, speakerId);
    markThreadRead(thread.id, speakerId);
  }, [markThreadRead, setThreadSpeaker, speakerId, thread?.id, thread?.messages.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!thread) return null;

  const send = () => {
    if (!draft.trim()) return;
    appendThreadMessage(thread.id, speakerId, draft);
    setDraft('');
  };

  let lastDate = '';

  return createPortal(
    <div className="cdm-thread-layer" role="dialog" aria-modal="true" aria-label={`與 ${otherLabel} 的私信`} data-testid="character-dm-thread">
      <header className="cdm-thread-header">
        <button type="button" className="cdm-icon-btn" onClick={onClose} aria-label="返回群聊" data-testid="character-dm-back">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <div className="cdm-thread-peer">
          <IdentityAvatar identityId={otherId} participant={otherMember?.participant} legacyParticipant={otherMember?.legacyParticipant} size={36} label={otherLabel} />
          <div className="cdm-thread-peer-copy">
            <strong>
              {otherLabel}
              <svg className="cdm-lock" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
            </strong>
            {meta.badge && <span className="cdm-gone-badge" data-testid="character-dm-gone">{meta.badge}</span>}
          </div>
        </div>
      </header>
      <div className="cdm-thread-scroll">
        <section className="cdm-profile-card">
          <IdentityAvatar identityId={otherId} participant={otherMember?.participant} legacyParticipant={otherMember?.legacyParticipant} size={72} label={otherLabel} />
          <h2>{otherLabel}</h2>
          <p>{joined ? `加入本群於 ${joined}` : meta.title ? `來自「${meta.title}」` : '群聊私信'}</p>
          {onViewProfile && group && meta.presence === 'active' && (
            <button type="button" className="cdm-pill" onClick={() => onViewProfile(otherId)}>查看資料</button>
          )}
        </section>
        {thread.messages.map((message) => {
          const stamp = dateLabel(message.time);
          const showDate = stamp && stamp !== lastDate;
          lastDate = stamp;
          const mine = message.senderId === speakerId;
          const name = memberName(members, message.senderId, selfName, identities.find((item) => item.id === message.senderId)?.displayName);
          return (
            <div key={message.id}>
              {showDate && <div className="cdm-date-sep"><span>{stamp}</span></div>}
              <div className={`cdm-row ${mine ? 'is-me' : 'is-them'}`}>
                {!mine && <IdentityAvatar identityId={message.senderId} size={28} label={name} />}
                <div className="cdm-bubble-wrap">
                  <div className="cdm-bubble">{message.content}</div>
                  <div className="cdm-time">{mine ? `${name} · ${formatClock(message.time)}` : formatClock(message.time)}</div>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form
        className="cdm-composer"
        onSubmit={(event) => { event.preventDefault(); send(); }}
      >
        <div className="cdm-composer-row">
          <input
            className="cdm-input"
            value={draft}
            placeholder="寫一封只給對方的話…"
            aria-label="私信內容"
            data-testid="character-dm-input"
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" className="cdm-send" aria-label="發送" data-testid="character-dm-send" disabled={!draft.trim()}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
          </button>
        </div>
      </form>
    </div>,
    overlayRoot(),
  );
}

export function useOpenCharacterDm() {
  const [listOpen, setListOpen] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [partnerPick, setPartnerPick] = useState<string | null>(null);
  const [returnToList, setReturnToList] = useState(false);
  const { openOrCreateThread } = useCharacterDms();

  const closeAll = () => {
    setListOpen(false);
    setThreadId(null);
    setPartnerPick(null);
    setReturnToList(false);
  };

  const startDm = (input: { parentGroupId: string; parentGroupTitle?: string; targetId: string; speakerId: string }, returnToHub = false) => {
    if (input.targetId === input.speakerId) {
      setPartnerPick(input.targetId);
      setListOpen(false);
      return;
    }
    const thread = openOrCreateThread(input);
    setPartnerPick(null);
    setListOpen(false);
    setThreadId(thread.id);
    setReturnToList(returnToHub);
  };

  return {
    listOpen,
    threadId,
    partnerPick,
    openList: () => setListOpen(true),
    closeList: () => setListOpen(false),
    openThread: (id: string) => { setListOpen(false); setPartnerPick(null); setThreadId(id); setReturnToList(true); },
    closeThread: () => { setThreadId(null); if (returnToList) setListOpen(true); },
    closePick: () => setPartnerPick(null),
    startDm,
    startDmFromList: (input: { parentGroupId: string; parentGroupTitle?: string; targetId: string; speakerId: string }) => startDm(input, true),
    closeAll,
  };
}

export function CharacterDmHost({
  group,
  groups,
  members,
  viewerId,
  listOpen,
  threadId,
  partnerPick,
  onCloseList,
  onOpenThread,
  onStartDm,
  onCloseThread,
  onClosePick,
  onPickSpeaker,
  onViewProfile,
}: {
  group?: Conversation;
  groups: readonly ParentGroupRef[];
  members: readonly EffectiveGroupParticipant[];
  viewerId: string;
  listOpen: boolean;
  threadId: string | null;
  partnerPick: string | null;
  onCloseList: () => void;
  onOpenThread: (id: string) => void;
  onStartDm: (targetId: string) => void;
  onCloseThread: () => void;
  onClosePick: () => void;
  onPickSpeaker: (speakerId: string) => void;
  onViewProfile?: (identityId: string) => void;
}) {
  const groupMembers = useMemo(() => members, [members]);
  const { state } = useCharacterDms();
  const viewerValid = groupMembers.some((member) => member.identityId === viewerId);
  const selectedThread = threadId ? findThread(state, threadId) : undefined;
  const threadVisible = Boolean(
    selectedThread
    && group
    && selectedThread.parentGroupId === group.id
    && selectedThread.participantIds.includes(viewerId),
  );
  useEffect(() => {
    if (!threadId) return;
    if (!threadVisible) onCloseThread();
  }, [onCloseThread, threadId, threadVisible]);
  useEffect(() => {
    if (listOpen && !viewerValid) onCloseList();
  }, [listOpen, onCloseList, viewerValid]);
  return (
    <>
      <CharacterDmList open={listOpen} group={group} groups={groups} members={groupMembers} viewerId={viewerId} onClose={onCloseList} onOpenThread={onOpenThread} onStartDm={onStartDm} />
      <CharacterDmPartnerPicker open={Boolean(partnerPick)} targetId={partnerPick || ''} members={groupMembers} onCancel={onClosePick} onPick={onPickSpeaker} />
      {threadId && threadVisible && (
        <CharacterDmThread threadId={threadId} group={group} groups={groups} members={groupMembers} viewerId={viewerId} onClose={onCloseThread} onViewProfile={onViewProfile} />
      )}
    </>
  );
}
