import { useMemo, useState, type Ref } from 'react';
import { IdentityAvatar } from '@/components/chat/ConversationAvatars';
import { getEffectiveGroupParticipants, isCanonicalSelfParticipant, type EffectiveGroupParticipant } from '@/features/groupChat/participants';
import { useAppStore } from '@/store/useAppStore';
import { useIdentityStore } from '@/store/useIdentityStore';
import { usePresenceStore } from '@/store/usePresenceStore';
import { resolveParticipantPresence } from '@/utils/messageIdentity';
import type { ChatParticipant, Conversation, GroupParticipant } from '@/types';
import { bindLongPress } from '@/features/characterDm/bindLongPress';

/**
 * Group header member tray and the collapsible left speaker rail.
 * Presentation/interaction only: speaker changes go through setCurrentSpeaker.
 * AI response-mode chrome is intentionally not shown here.
 */

export interface TrayParticipant {
  identityId: string;
  label: string;
  participant?: GroupParticipant;
  legacyParticipant?: ChatParticipant;
}

interface GroupQuickTrayProps {
  open: boolean;
  conversation: Conversation;
  memberCount: number;
  statusLabel: string;
  participants?: TrayParticipant[];
  /** Measured available height below the header, already clamped by the owner. */
  maxHeight: number;
  reducedMotion: boolean;
  onEditGroup: () => void;
  onStartDm?: (targetId: string) => void;
  onOpenDmList?: () => void;
  dmCount?: number;
}

const OPEN_MS = 220;

function useGroupMembers(conversation: Conversation): EffectiveGroupParticipant[] {
  const identities = useIdentityStore((state) => state.identities);
  return useMemo(
    () => getEffectiveGroupParticipants(conversation, identities),
    [conversation, identities],
  );
}

function isCurrentSpeaker(member: EffectiveGroupParticipant, currentSpeakerId?: string) {
  if (currentSpeakerId) return currentSpeakerId === member.identityId;
  return isCanonicalSelfParticipant(member);
}

function memberLabel(member: EffectiveGroupParticipant, selfName?: string) {
  if (isCanonicalSelfParticipant(member)) {
    return member.participant?.displayNameOverride?.trim() || selfName?.trim() || member.displayName;
  }
  return member.displayName;
}

function PresencePip({ participant, identityId }: { participant?: GroupParticipant; identityId: string }) {
  const presence = usePresenceStore((state) => state.presences[identityId]);
  const resolved = resolveParticipantPresence(participant, presence);
  return <span className={`cw-member-presence is-${resolved.state}`} aria-hidden="true" />;
}

/**
 * Always mounted while the conversation is a group; visibility is owned by CSS
 * (`max-height`/`opacity`/`visibility`) so the open and close transitions are
 * symmetric without any mount-state bookkeeping.
 */
export function GroupQuickTray({
  open,
  conversation,
  memberCount,
  statusLabel,
  maxHeight,
  reducedMotion,
  onEditGroup,
  onStartDm,
  onOpenDmList,
  dmCount = 0,
}: GroupQuickTrayProps) {
  const members = useGroupMembers(conversation);
  const setCurrentSpeaker = useAppStore((state) => state.setCurrentSpeaker);
  const selfName = useAppStore((state) => state.profile.displayName?.trim() || state.userName || '我');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? members.filter((member) => member.displayName.toLowerCase().includes(needle))
    : members;
  const currentSpeakerId = conversation.currentSpeakerParticipantId;
  const switchingEnabled = conversation.manualSpeakerSwitchingEnabled !== false;

  const pickSpeaker = (member: EffectiveGroupParticipant) => {
    if (!switchingEnabled || !member.allowManualSpeaking || member.identity?.archived) return;
    setCurrentSpeaker(conversation.id, member.identityId);
  };

  return (
    <section
      id="cw-quick-tray"
      data-testid="group-quick-tray"
      className={`cw-quick-tray${open ? ' is-open' : ''}${reducedMotion ? ' is-reduced-motion' : ''}`}
      style={{ '--cw-quick-tray-max': `${maxHeight}px`, '--cw-quick-tray-open-ms': `${OPEN_MS}ms` } as React.CSSProperties}
      aria-label="群成員"
      aria-hidden={!open}
    >
      <div className="cw-quick-tray-inner">
        <div className="cw-quick-tray-toolbar">
          <span className="cw-quick-tray-count">{memberCount} 位成員</span>
          {statusLabel ? <span className="cw-quick-tray-status">{statusLabel}</span> : null}
        </div>
        {members.length > 6 && (
          <label className="cw-quick-tray-search">
            <span className="sr-only">搜尋成員</span>
            <input
              type="search"
              value={query}
              placeholder="搜尋成員"
              aria-label="搜尋成員"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
        <p className="cw-quick-tray-hint">點選切換發言身份，長按開始私信</p>
        <ul className="cw-quick-tray-members" role="listbox" aria-label="發言身份">
          {visible.map((member) => {
            const selected = isCurrentSpeaker(member, currentSpeakerId);
            const canSpeak = switchingEnabled && member.allowManualSpeaking && !member.identity?.archived;
            const label = memberLabel(member, selfName);
            return (
              <li key={member.identityId}>
                <button
                  type="button"
                  role="option"
                  data-testid={`group-tray-member-${member.identityId}`}
                  className={`cw-quick-tray-member${selected ? ' is-selected' : ''}`}
                  aria-selected={selected}
                  aria-disabled={!canSpeak}
                  aria-label={canSpeak ? `以 ${label} 身分發言，長按開始私信` : `長按 ${label} 開始私信`}
                  {...bindLongPress(
                    () => onStartDm?.(member.identityId),
                    canSpeak ? () => pickSpeaker(member) : undefined,
                  )}
                >
                  <span className="cw-quick-tray-member-avatar">
                    <IdentityAvatar
                      identityId={member.identityId}
                      participant={member.participant}
                      legacyParticipant={member.legacyParticipant}
                      size={32}
                      label={label}
                    />
                    <PresencePip participant={member.participant} identityId={member.identityId} />
                  </span>
                  <span className="cw-quick-tray-member-copy">
                    <span className="cw-quick-tray-member-name">{label}</span>
                    {isCanonicalSelfParticipant(member) ? <span className="cw-quick-tray-member-tag">你</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {onOpenDmList && (
          <button type="button" className="cw-quick-tray-cta" data-testid="group-quick-dm-list" onClick={onOpenDmList}>
            <span>私信{dmCount ? ` (${dmCount})` : ''}</span>
            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16v12H4z" /><path d="m4 7 8 6 8-6" /></svg>
          </button>
        )}
        <button type="button" className="cw-quick-tray-cta" data-testid="group-quick-settings-edit" onClick={onEditGroup}>
          <span>群資料</span>
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      </div>
    </section>
  );
}

interface GroupSpeakerRailProps {
  conversation: Conversation;
  membersOpen?: boolean;
  onToggleMembers?: () => void;
  onOpenGroupProfile?: () => void;
  onOpenPerspective?: () => void;
  onOpenDmList?: () => void;
  onStartDm?: (targetId: string) => void;
  dmCount?: number;
  membersTriggerRef?: Ref<HTMLButtonElement>;
}

function RailIcon({ name }: { name: 'group' | 'members' | 'perspective' | 'dm' }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  if (name === 'dm') {
    return (
      <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" {...common}>
        <path d="M4 6h16v12H4z" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    );
  }
  if (name === 'group') {
    return (
      <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" {...common}>
        <circle cx="9" cy="8" r="3" />
        <circle cx="16" cy="9" r="2.4" />
        <path d="M4 18a5 5 0 0 1 10 0" />
        <path d="M14 18a4.2 4.2 0 0 1 6 0" />
      </svg>
    );
  }
  if (name === 'members') {
    return (
      <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" {...common}>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2 2-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V20h-3v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-2-2 .1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H4v-3h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2-2 .1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V4h3v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 2 2-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.1v3h-.1a1.7 1.7 0 0 0-1.5 1Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" {...common}>
      <path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 0-4-4z" />
      <path d="M5 4v12" />
    </svg>
  );
}

/** Collapsible left avatar rail for switching the current speaker in a group. */
export function GroupSpeakerRail({
  conversation,
  membersOpen = false,
  onToggleMembers,
  onOpenGroupProfile,
  onOpenPerspective,
  onOpenDmList,
  onStartDm,
  dmCount = 0,
  membersTriggerRef,
}: GroupSpeakerRailProps) {
  const members = useGroupMembers(conversation);
  const setCurrentSpeaker = useAppStore((state) => state.setCurrentSpeaker);
  const selfName = useAppStore((state) => state.profile.displayName?.trim() || state.userName || '我');
  const [collapsed, setCollapsed] = useState(false);
  const currentSpeakerId = conversation.currentSpeakerParticipantId;
  const switchingEnabled = conversation.manualSpeakerSwitchingEnabled !== false;
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const pickSpeaker = (member: EffectiveGroupParticipant) => {
    if (!switchingEnabled || !member.allowManualSpeaking || member.identity?.archived) return;
    setCurrentSpeaker(conversation.id, member.identityId);
  };

  return (
    <aside
      className={`cw-group-rail${collapsed ? ' is-collapsed' : ''}${reducedMotion ? ' is-reduced-motion' : ''}`}
      data-testid="group-speaker-rail"
      aria-label="群聊側欄"
    >
      <div className="cw-group-rail-actions">
        <button
          type="button"
          className="cw-group-rail-toggle"
          aria-expanded={!collapsed}
          aria-label={collapsed ? '展開成員列' : '收起成員列'}
          data-testid="group-speaker-rail-toggle"
          onClick={() => setCollapsed((value) => !value)}
        >
          <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {collapsed ? <path d="m9 6 6 6-6 6" /> : <path d="m15 6-6 6 6 6" />}
          </svg>
        </button>
        {onOpenGroupProfile && (
          <button
            type="button"
            className="cw-group-rail-action"
            data-testid="group-rail-profile"
            aria-label="群聊資料"
            title="群聊資料"
            onClick={onOpenGroupProfile}
          >
            <RailIcon name="group" />
          </button>
        )}
        {onToggleMembers && (
          <button
            type="button"
            ref={membersTriggerRef}
            className={`cw-group-rail-action${membersOpen ? ' is-active' : ''}`}
            data-testid="group-quick-settings-trigger"
            aria-label="群聊快速設定"
            title="群聊快速設定"
            aria-haspopup="true"
            aria-expanded={membersOpen}
            aria-controls="cw-quick-tray"
            onClick={onToggleMembers}
          >
            <RailIcon name="members" />
          </button>
        )}
        {onOpenPerspective && (
          <button
            type="button"
            className="cw-group-rail-action"
            data-testid="group-rail-perspective"
            aria-label="閱讀視角"
            title="閱讀視角"
            onClick={onOpenPerspective}
          >
            <RailIcon name="perspective" />
          </button>
        )}
        {onOpenDmList && (
          <button
            type="button"
            className="cw-group-rail-action"
            data-testid="group-rail-dms"
            aria-label={dmCount ? `私信，${dmCount} 封` : '私信'}
            title="私信"
            onClick={onOpenDmList}
          >
            <RailIcon name="dm" />
            {dmCount > 0 && <span className="cw-group-rail-badge">{dmCount > 9 ? '9+' : dmCount}</span>}
          </button>
        )}
      </div>
      <div className="cw-group-rail-list" hidden={collapsed} role="listbox" aria-label="發言身份">
        {members.map((member) => {
          const selected = isCurrentSpeaker(member, currentSpeakerId);
          const canSpeak = switchingEnabled && member.allowManualSpeaking && !member.identity?.archived;
          const label = memberLabel(member, selfName);
          return (
            <button
              key={member.identityId}
              type="button"
              role="option"
              data-testid={`group-rail-member-${member.identityId}`}
              className={`cw-group-rail-btn${selected ? ' is-selected' : ''}${canSpeak ? '' : ' is-disabled'}`}
              aria-selected={selected}
              aria-disabled={!canSpeak}
              aria-label={canSpeak ? `以 ${label} 身分發言，長按開始私信` : `長按 ${label} 開始私信`}
              title={`${label} · 長按私信`}
              {...bindLongPress(
                () => onStartDm?.(member.identityId),
                canSpeak ? () => pickSpeaker(member) : undefined,
              )}
            >
              <IdentityAvatar
                identityId={member.identityId}
                participant={member.participant}
                legacyParticipant={member.legacyParticipant}
                size={36}
                label={label}
              />
              <PresencePip participant={member.participant} identityId={member.identityId} />
            </button>
          );
        })}
      </div>
    </aside>
  );
}
