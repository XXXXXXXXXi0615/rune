import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useChatShellOptional } from '@/components/chat/ChatShell';
import { AvatarAssetImage, ConversationAvatar, IdentityAvatar } from '@/components/chat/ConversationAvatars';
import { FramedAvatar } from '@/components/ui/FramedAvatar';
import { CharacterLibrary } from '@/components/chat/CharacterLibrary';
import { useCharacterFrame } from '@/components/chat/useCharacterFrame';
import { GroupQuickTray, type TrayParticipant } from '@/components/chat/GroupQuickTray';
import { BUILTIN_LUNARIS_ID, useCharacterStore } from '@/store/useCharacterStore';
import { useAppStore, selectPartnerDisplayName } from '@/store/useAppStore';
import { usePresenceStore } from '@/store/usePresenceStore';
import { resolveGroupStatus, resolveParticipantPresence } from '@/utils/messageIdentity';
import type { ChatParticipant, GroupParticipant } from '@/types';
import { resolveCharacterDisplayName } from '@/features/characters/legacyCharacterBranding';
import { resolveDirectChatCounterpartTitle } from '@/features/chat/headerIdentity';
import type { Conversation } from '@/types';
import './ChatWorkspace.css';
import './ChatEngine.css';

/** Same cap as the history-list rename dialog. */
const CONVERSATION_TITLE_MAX_LENGTH = 40;

type AiState = 'idle' | 'thinking' | 'streaming' | 'error';

interface ChatWorkspaceProps {
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
  composer: ReactNode;
  background?: ReactNode;
  rail?: ReactNode;
  collapsed: boolean;
  drawerOpen: boolean;
  onCloseDrawer: () => void;
}

interface ChatWorkspaceHeaderProps {
  title: string;
  providerLabel?: string | null;
  modelStatus: 'unconfigured' | 'ready' | 'offline' | 'error';
  aiState: AiState;
  isArchived?: boolean;
  onUnarchive?: () => void;
  statusText?: string;
  drawerOpen: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  onModel: (e: React.MouseEvent) => void;
  onMore?: () => void;
  onPerspective?: () => void;
  trayOpen?: boolean;
  onTrayOpenChange?: (open: boolean) => void;
  perspectiveLabel?: string;
  onBackground?: () => void;
  onTheme?: () => void;
  onArchive?: () => void;
  onExport?: () => void;
  onClear?: () => void;
  onGameInvite?: () => void;
  showHeaderNewChat: boolean;
  isGroup?: boolean;
  memberCount?: number;
  conversation?: Conversation;
  onStartCharacterChat?: (characterId: string) => void;
  onOpenCharacterDetail?: () => void;
  onStartDm?: (targetId: string) => void;
  onOpenDmList?: () => void;
  dmCount?: number;
}

interface ChatWorkspaceEmptyActionsProps {
  onPickPartner: () => void;
  onCreatePartner: () => void;
}

function Icon({ name }: { name: 'menu' | 'plus' | 'search' | 'memory' | 'book' | 'user' | 'prompt' | 'model' | 'tools' | 'music' | 'settings' | 'theme' | 'more' | 'spark' }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  if (name === 'menu') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></svg>;
  if (name === 'plus') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M12 5v14" /><path d="M5 12h14" /></svg>;
  if (name === 'search') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>;
  if (name === 'memory') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M6 4h10l2 2v14H6z" /><path d="M9 9h6" /><path d="M9 13h4" /><path d="M16 4v4h4" /></svg>;
  if (name === 'book') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 0-4-4z" /><path d="M5 4v12" /></svg>;
  if (name === 'user') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>;
  if (name === 'prompt') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M4 5h16v14H4z" /><path d="m8 9 3 3-3 3" /><path d="M13 15h4" /></svg>;
  if (name === 'model') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M12 3 4 7v10l8 4 8-4V7z" /><path d="M12 12 4 7" /><path d="m12 12 8-5" /><path d="M12 12v9" /></svg>;
  if (name === 'tools') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M14.7 6.3a4 4 0 0 0 4.9 4.9L11 19.8 6.2 15z" /><path d="M7 8 4 5" /></svg>;
  if (name === 'music') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>;
  if (name === 'settings') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2 2-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V20h-3v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-2-2 .1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H4v-3h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2-2 .1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V4h3v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 2 2-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.1v3h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>;
  if (name === 'theme') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="M12 3a9 9 0 1 0 9 9 5.5 5.5 0 0 1-9-9Z" /></svg>;
  if (name === 'more') return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}><path d="m12 3 1.7 5.2L19 10l-5.3 1.8L12 17l-1.7-5.2L5 10l5.3-1.8z" /><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>;
}

export function ChatWorkspace({ sidebar, header, children, composer, background, rail, collapsed, drawerOpen, onCloseDrawer }: ChatWorkspaceProps) {
  const isMobile = Boolean(useChatShellOptional()?.isMobile);
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const root = document.querySelector('.chat-workspace.is-drawer-open .cw-sidebar') as HTMLElement | null;
    const focusables = () => {
      if (!root) return [];
      return Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter((el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true');
    };
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => focusables()[0]?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseDrawer();
        return;
      }
      if (event.key !== 'Tab') return;
      const nodes = focusables();
      if (!nodes.length) return;
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        nodes[nodes.length - 1]?.focus();
      } else if (!event.shiftKey && (index === nodes.length - 1 || index === -1)) {
        event.preventDefault();
        nodes[0]?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      requestAnimationFrame(() => previous?.focus({ preventScroll: true }));
    };
  }, [drawerOpen, onCloseDrawer]);

  return (
    <div className={`chat-workspace${isMobile ? ' is-mobile' : ''}${collapsed ? ' is-collapsed' : ''}${drawerOpen ? ' is-drawer-open' : ''}${composer ? '' : ' cw-no-composer'}`}>
      <div className="cw-drawer-backdrop" onClick={onCloseDrawer} aria-hidden="true" />
      {sidebar}
      <main className="cw-main" aria-label="聊天工作區">
        {header}
        <div className={`cw-message-canvas${rail ? ' has-group-rail' : ''}`}>
          {background}
          {rail}
          <div className="cw-message-content">{children}</div>
        </div>
        {composer}
      </main>
    </div>
  );
}

const QUICK_TRAY_MAX_HEIGHT = 400;

/**
 * Single participant-preview derivation for the group header: normalised tiles
 * for `groupParticipants` (canonical) or legacy `participants`. Read-only.
 */
function toTrayParticipants(
  groupParticipants: GroupParticipant[],
  legacyParticipants: ChatParticipant[],
): TrayParticipant[] {
  const rows = groupParticipants.length ? groupParticipants : legacyParticipants;
  return rows.slice(0, 6).map((row) => {
    if ('identityId' in row) {
      return { identityId: row.identityId, label: row.displayNameOverride?.trim() || row.identityId, participant: row, legacyParticipant: undefined };
    }
    return { identityId: row.id, label: row.groupNickname || row.name || row.id, participant: undefined, legacyParticipant: row };
  });
}

const MODEL_DOT_CLASS: Record<string, string> = {
  unconfigured: 'is-disabled',
  ready: 'is-ready',
  error: 'is-error',
  offline: 'is-disabled',
};

export function ChatWorkspaceHeader({
  title,
  providerLabel,
  modelStatus,
  aiState,
  isArchived,
  onUnarchive,
  sidebarCollapsed,
  onToggleSidebar,
  onNewChat,
  onModel,
  onMore,
  onPerspective,
  trayOpen,
  onTrayOpenChange,
  perspectiveLabel,
  onBackground,
  onTheme,
  onArchive,
  onExport,
  onClear,
  onGameInvite,
  showHeaderNewChat,
  isGroup,
  memberCount,
  conversation,
  onStartCharacterChat = () => {},
  onOpenCharacterDetail,
  onStartDm,
  onOpenDmList,
  dmCount,
}: ChatWorkspaceHeaderProps) {
  const characterTriggerRef = useRef<HTMLButtonElement>(null);
  const characterCardRef = useRef<HTMLElement>(null);
  const [characterAnchor, setCharacterAnchor] = useState({ left: 0, bottom: 0 });
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const presences = usePresenceStore((state) => state.presences);
  const profile = useAppStore((state) => state.profile);
  const renameConversation = useAppStore((state) => state.renameConversation);
  const partner = useAppStore((state) => state.partner);
  const [statusClock, setStatusClock] = useState(() => Date.now());
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [internalTrayOpen, setInternalTrayOpen] = useState(false);
  const quickTrayOpen = onTrayOpenChange ? (trayOpen ?? false) : internalTrayOpen;
  const setQuickTrayOpen = (next: boolean | ((open: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(quickTrayOpen) : next;
    if (onTrayOpenChange) onTrayOpenChange(value);
    else setInternalTrayOpen(value);
  };
  const [quickTrayMaxHeight, setQuickTrayMaxHeight] = useState(QUICK_TRAY_MAX_HEIGHT);
  const [infoPanel, setInfoPanel] = useState<'partner' | null>(null);
  const [characterLibraryOpen, setCharacterLibraryOpen] = useState(false);
  const characterFrame = useCharacterFrame(infoPanel === 'partner' || characterLibraryOpen);
  const characterFrameWidth = characterFrame.right - characterFrame.left;
  const characterDetailMobile = characterFrameWidth <= 640;
  const characterDetailWidth = Math.min(360, Math.max(0, characterFrameWidth - 24));
  const characterDetailLeft = Math.max(characterFrame.left + 12, Math.min(characterAnchor.left, characterFrame.right - characterDetailWidth - 12));
  const characterDetailTop = Math.max(characterFrame.top + 8, Math.min(characterAnchor.bottom + 8, characterFrame.bottom - 290));
  useEffect(() => {
    if (infoPanel !== 'partner') return;
    characterCardRef.current?.querySelector<HTMLElement>('.cw-header-info-close')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setInfoPanel(null);
        characterTriggerRef.current?.focus();
      }
      if (event.key !== 'Tab' || !characterDetailMobile || !characterCardRef.current) return;
      const controls = Array.from(characterCardRef.current.querySelectorAll<HTMLButtonElement>('button'));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!characterCardRef.current?.contains(event.target as Node)) setInfoPanel(null);
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [infoPanel, characterDetailMobile]);
  const characters = useCharacterStore((state) => state.characters);
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  const headerRef = useRef<HTMLElement>(null);
  const quickTrayAnchorRef = useRef<HTMLDivElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const quickTrayTriggerRef = useRef<HTMLButtonElement>(null);
  const quickTrayOpenRef = useRef(false);
  useLayoutEffect(() => { quickTrayOpenRef.current = quickTrayOpen; }, [quickTrayOpen]);

  // Single owner for every quick-tray dismissal so focus and state can never drift.
  const closeQuickTray = useCallback((returnFocus = false) => {
    if (!quickTrayOpenRef.current) return;
    setQuickTrayOpen(false);
    if (returnFocus) {
      (quickTrayTriggerRef.current || document.querySelector<HTMLElement>('[data-testid="group-quick-settings-trigger"]'))?.focus();
    }
  }, []);

  const toggleQuickTray = useCallback(() => {
    setPlusMenuOpen(false);
    setMoreMenuOpen(false);
    setInfoPanel(null);
    setQuickTrayOpen((open) => !open);
  }, []);

  /** Opens the full Group Settings surface; only one header utility layer at a time. */
  const openFullGroupSettings = useCallback(() => {
    setQuickTrayOpen(false);
    setPlusMenuOpen(false);
    setMoreMenuOpen(false);
    onMore?.();
  }, [onMore]);

  useEffect(() => {
    if (!plusMenuOpen && !moreMenuOpen && !quickTrayOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(event.target as Node)) setPlusMenuOpen(false);
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) setMoreMenuOpen(false);
      // The tray is the header's anchored sibling layer, so a click in either is not "outside".
      const insideTray = quickTrayAnchorRef.current?.contains(event.target as Node);
      const targetEl = event.target instanceof Element ? event.target : (event.target as Node).parentElement;
      const insideRail = targetEl?.closest('[data-testid="group-speaker-rail"]');
      if (headerRef.current && !insideTray && !insideRail && !headerRef.current.contains(event.target as Node)) closeQuickTray(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPlusMenuOpen(false);
        setMoreMenuOpen(false);
        setInfoPanel(null);
        closeQuickTray(true);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [plusMenuOpen, moreMenuOpen, quickTrayOpen, closeQuickTray]);

  // Route change dismisses the tray (no navigation is ever triggered by it).
  useEffect(() => { closeQuickTray(false); }, [pathname, closeQuickTray]);

  // Keep the tray inside the visible viewport (includes the mobile keyboard).
  useLayoutEffect(() => {
    if (!quickTrayOpen) return undefined;
    const measure = () => {
      const rect = headerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      setQuickTrayMaxHeight(Math.max(148, Math.min(QUICK_TRAY_MAX_HEIGHT, Math.round(viewportHeight - rect.bottom - 12))));
    };
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [quickTrayOpen]);
  useEffect(() => {
    const expiresAt = conversation?.statusConfig?.expiresAt;
    if (!expiresAt || expiresAt <= Date.now()) return undefined;
    const timeout = window.setTimeout(() => setStatusClock(Date.now()), expiresAt - Date.now() + 20);
    return () => window.clearTimeout(timeout);
  }, [conversation?.statusConfig?.expiresAt]);
  const groupStatus = conversation ? resolveGroupStatus(conversation, statusClock) : { mode: 'auto' as const };
  const onlineCount = conversation?.groupParticipants?.filter((participant) => resolveParticipantPresence(participant, presences[participant.identityId]).state === 'online').length || 0;
  const isGenerating = aiState === 'thinking' || aiState === 'streaming';
  const stateLabel = isGenerating
    ? '正在思考'
    : aiState === 'error' || modelStatus === 'error'
      ? '連線異常'
      : modelStatus === 'offline'
        ? '目前離線'
        : modelStatus === 'unconfigured'
          ? '尚未連結模型'
          : (providerLabel || '模型已連結');

  const modelPillLabel = modelStatus === 'unconfigured'
    ? ''
    : modelStatus === 'error'
      ? '連線異常'
      : (providerLabel || '選擇模型');

  const showModelPill = modelStatus !== 'unconfigured';
  const userName = profile.displayName?.trim() || '使用者';
  const partnerName = selectPartnerDisplayName(partner);
  const activeCharacter = characters.find((item) => item.id === conversation?.characterIds?.[0]) || characters.find((item) => item.id === BUILTIN_LUNARIS_ID);
  const displayPartnerName = resolveCharacterDisplayName(activeCharacter?.id, activeCharacter?.name || partnerName);
  const participants = conversation?.groupParticipants || [];
  const legacyParticipants = conversation?.participants || [];
  const groupCount = memberCount || participants.length || legacyParticipants.length;
  const namedTitle = conversation?.customTitle?.trim() || conversation?.title?.trim();
  const conversationTitle = conversation && !isGroup
    ? (namedTitle && namedTitle !== '新對話' ? namedTitle : resolveDirectChatCounterpartTitle(conversation, characters, partnerName))
    : title;

  /* Inline title rename. Only an existing, non-group conversation is editable: a brand-new chat has
     no stored record to rename yet, and group titles are edited in the group settings entry. */
  const canEditTitle = Boolean(conversation) && !isGroup;
  const conversationId = conversation?.id;
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const titleInputRef = useRef<HTMLInputElement>(null);
  const titleButtonRef = useRef<HTMLButtonElement>(null);
  const titleSkipBlurRef = useRef(false);
  useEffect(() => { setTitleEditing(false); }, [conversationId]);
  useEffect(() => {
    if (!titleEditing) return;
    titleInputRef.current?.focus();
    titleInputRef.current?.select();
  }, [titleEditing]);
  const beginTitleEdit = () => {
    if (!canEditTitle) return;
    setPlusMenuOpen(false);
    setMoreMenuOpen(false);
    titleSkipBlurRef.current = false;
    setTitleDraft(conversationTitle);
    setTitleEditing(true);
  };
  const finishTitleEdit = (commit: boolean, viaKey: boolean) => {
    if (!titleEditing) return;
    // Enter / Esc also move focus, so the blur that follows must not commit a second time.
    if (viaKey) titleSkipBlurRef.current = true;
    const next = titleDraft.trim().slice(0, CONVERSATION_TITLE_MAX_LENGTH);
    setTitleEditing(false);
    // Empty or unchanged reverts silently; only a real change writes through the existing rename action.
    if (commit && conversationId && next && next !== conversationTitle) renameConversation(conversationId, next);
    if (viaKey) requestAnimationFrame(() => titleButtonRef.current?.focus({ preventScroll: true }));
  };

  /* One derivation of the participant preview, shared by the header stack and the
     quick tray — no second participant source. */
  const previewParticipants = toTrayParticipants(participants, legacyParticipants);

  const trayStatusLabel = !conversation
    ? ''
    : groupStatus.mode === 'custom'
      ? groupStatus.text
      : `${onlineCount} 人在線`;

  return (
    <>
    <header className={`cw-pill-header${quickTrayOpen ? ' is-quick-tray-open' : ''}`} ref={headerRef}>
      <button type="button" className="cw-pill-button cw-pill-button--menu" data-pet-safe-region="interactive" onClick={onToggleSidebar} aria-label="開啟聊天紀錄">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></svg>
      </button>
      <div className={`cw-pill-title${isGroup ? ' is-group' : ' is-paired'}${conversation && !isGroup && !characters.find((item) => item.id === conversation.characterIds?.[0])?.avatarAssetId ? ' is-title-only' : ''}`} data-pet-safe-region="interactive">
        {conversation && !isGroup && characters.find((item) => item.id === conversation.characterIds?.[0])?.avatarAssetId && (
          <button type="button" ref={characterTriggerRef} className="cw-conversation-avatar-button is-header-compact" onClick={(event) => { onOpenCharacterDetail?.(); const rect = event.currentTarget.getBoundingClientRect(); setCharacterAnchor({ left: rect.left, bottom: rect.bottom }); setInfoPanel('partner'); }} aria-label={`查看角色：${displayPartnerName}`}>
            <ConversationAvatar conversation={conversation} size={28} />
          </button>
        )}
        <div className={`cw-pill-title-copy${isGroup ? ' is-group-title' : ''}`}>
          {isGroup ? (
          <button
            type="button"
            className="cw-conversation-title-button is-group-title-line"
            onClick={openFullGroupSettings}
            aria-label={`查看群聊資料：${conversationTitle}，${groupCount} 位成員`}
            title={`${conversationTitle} (${groupCount})`}
          >
            <span className="cw-group-title-name">{conversationTitle}</span>
            <span className="cw-group-title-count"> ({groupCount})</span>
            {isArchived && (
              <span className="cw-archived-badge" title="此對話已封存">
                <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 7a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V7z" />
                  <path d="M4 10h16v7a3 3 0 01-3 3H7a3 3 0 01-3-3v-7z" />
                </svg>
                已封存
              </span>
            )}
          </button>
          ) : titleEditing && canEditTitle ? (
          <input
            ref={titleInputRef}
            className="cw-conversation-title-input"
            type="text"
            value={titleDraft}
            maxLength={CONVERSATION_TITLE_MAX_LENGTH}
            aria-label="對話標題"
            enterKeyHint="done"
            autoComplete="off"
            spellCheck={false}
            data-testid="chat-title-input"
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={() => {
              if (titleSkipBlurRef.current) { titleSkipBlurRef.current = false; return; }
              finishTitleEdit(true, false);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'Enter') { event.preventDefault(); finishTitleEdit(true, true); }
              else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finishTitleEdit(false, true); }
            }}
          />
          ) : canEditTitle ? (
          <button
            type="button"
            ref={titleButtonRef}
            className="cw-conversation-title-button is-editable"
            onClick={beginTitleEdit}
            aria-label={`編輯對話標題：${conversationTitle}`}
            title="點一下改名"
            data-testid="chat-title-button"
          >
            {conversationTitle}
            {isArchived && (
              <span className="cw-archived-badge" title="此對話已封存">
                <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 7a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V7z" />
                  <path d="M4 10h16v7a3 3 0 01-3 3H7a3 3 0 01-3-3v-7z" />
                </svg>
                已封存
              </span>
            )}
          </button>
          ) : (
          <span className="cw-conversation-title-button is-static" data-testid="chat-title-static">
            {conversationTitle}
          </span>
          )}
          {!isGroup && (
          <small>{!conversation ? '寫下第一則訊息就會開始紀錄' : (modelStatus === 'unconfigured' ? (
            <button
              type="button"
              className="cw-status-link"
              onClick={() => navigate('/settings/chat/ai-connection')}
              aria-label="尚未連結模型，前往設定連接模型"
              data-testid="header-model-status-link"
            >
              尚未連結模型
            </button>
          ) : stateLabel)}</small>
          )}
        </div>
      </div>
      {!conversation && showModelPill && (
        <button type="button" className={`cw-model-pill ${MODEL_DOT_CLASS[modelStatus] || ''}`} onClick={onModel}>
          <Icon name="model" />
          <span>{modelPillLabel}</span>
        </button>
      )}
      <div className="cw-pill-actions" data-pet-safe-region="interactive">
        {!conversation && showHeaderNewChat && (
          <div className="cw-plus-menu-wrap" ref={plusMenuRef}>
            <button
              type="button"
              className="cw-pill-button"
              onClick={() => { setQuickTrayOpen(false); setPlusMenuOpen((open) => !open); }}
              aria-label="新增對話"
              aria-haspopup="menu"
              aria-expanded={plusMenuOpen}
            >
              <Icon name="plus" />
            </button>
            {plusMenuOpen && (
              <div className="cw-plus-menu" role="menu" aria-label="新增與通話" data-pet-safe-region="interactive">
                <button type="button" role="menuitem" onClick={() => { setPlusMenuOpen(false); onNewChat(); }}>
                  <Icon name="plus" />
                  <span>新對話</span>
                </button>
                {onGameInvite && (
                  <button type="button" role="menuitem" onClick={() => { setPlusMenuOpen(false); onGameInvite(); }}>
                    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M7 9h10a4 4 0 0 1 4 4v4a2 2 0 0 1-3.4 1.4L15 16H9l-2.6 2.4A2 2 0 0 1 3 17v-4a4 4 0 0 1 4-4Z"/><path d="M8 12v3M6.5 13.5h3M16 13h.01M18 15h.01"/></svg>
                    <span>邀请一起玩</span>
                  </button>
                )}
                {onBackground && (
                  <button type="button" role="menuitem" onClick={() => { setPlusMenuOpen(false); onBackground(); }}>
                    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18"/></svg>
                    <span>更換聊天背景</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <div className="cw-plus-menu-wrap" ref={moreMenuRef}>
          <button type="button" className="cw-pill-button" onClick={() => { setQuickTrayOpen(false); setMoreMenuOpen((open) => !open); }} aria-label="更多對話操作" aria-haspopup="menu" aria-expanded={moreMenuOpen}><Icon name="more" /></button>
          {moreMenuOpen && <div className="cw-plus-menu" role="menu" aria-label="對話操作" data-pet-safe-region="interactive">
            {conversation && !isGroup && <div className="cw-plus-menu-meta" role="presentation" data-testid="chat-menu-meta">{conversation.messages.length} 則訊息 · {userName} × {displayPartnerName}</div>}
            {onBackground && <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onBackground(); }}><Icon name="theme"/><span>聊天背景</span></button>}
            {onTheme && <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onTheme(); }}><Icon name="spark"/><span>聊天外觀編輯器</span></button>}
            {onArchive && <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onArchive(); }}><Icon name="book"/><span>{isArchived ? '取消封存' : '封存對話'}</span></button>}
            {onExport && <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); onExport(); }}><Icon name="memory"/><span>匯出對話</span></button>}
            {onClear && <button type="button" className="is-danger" role="menuitem" onClick={() => { setMoreMenuOpen(false); onClear(); }}><Icon name="more"/><span>清除訊息</span></button>}
          </div>}
        </div>
      </div>
      {infoPanel === 'partner' && createPortal(<div className={`cw-character-detail-layer${characterDetailMobile ? ' is-mobile' : ''}`} style={{ left: characterFrame.left, top: characterFrame.top, width: characterFrameWidth, height: characterFrame.bottom - characterFrame.top }}><aside ref={characterCardRef} className="cw-character-quick-card" role="dialog" aria-modal={characterDetailMobile} aria-label="角色 Quick Card" data-pet-safe-region="interactive" style={characterDetailMobile ? undefined : { left: characterDetailLeft - characterFrame.left, top: characterDetailTop - characterFrame.top, width: characterDetailWidth }}>
        <button type="button" className="cw-header-info-close" onClick={() => { setInfoPanel(null); characterTriggerRef.current?.focus(); }} aria-label="關閉">×</button>
        <div className="cw-character-quick-avatar">{activeCharacter?.avatarAssetId ? <FramedAvatar subject={{ characterId: activeCharacter.id }} size={62}><AvatarAssetImage assetId={activeCharacter.avatarAssetId} crop={activeCharacter.avatarCrop} alt={displayPartnerName}/></FramedAvatar> : <IdentityAvatar identityId="lunaris" size={62} label={displayPartnerName}/>}</div>
        <div><p className="cw-header-info-kicker">{activeCharacter?.folderId === 'core' ? '核心陪伴' : '角色'}</p><h2>{displayPartnerName}</h2><p>{activeCharacter?.subtitle || 'Rune 角色'}</p><small>{stateLabel}{providerLabel ? ` · ${providerLabel}` : ''}</small></div>
        <div className="cw-character-quick-actions"><button type="button" onClick={() => { setInfoPanel(null); setCharacterLibraryOpen(true); }}>查看角色卡</button><button type="button" onClick={() => { setInfoPanel(null); setCharacterLibraryOpen(true); }}>編輯</button><button type="button" onClick={onModel}>模型狀態</button><button type="button" onClick={() => activeCharacter && onStartCharacterChat(activeCharacter.id)}>開始新對話</button></div>
      </aside></div>, document.body)}
      <CharacterLibrary open={characterLibraryOpen} onClose={() => setCharacterLibraryOpen(false)} onStartChat={(id) => { setCharacterLibraryOpen(false); onStartCharacterChat(id); }}/>
    </header>
    {/* The tray is anchored as a zero-height sibling of the header instead of a child:
        .cw-pill-header carries its own backdrop-filter, which makes it the backdrop
        root for its descendants — a nested backdrop-filter there could only sample
        the header itself and would never diffuse the messages behind the tray. */}
    {isGroup && conversation && onMore && (
      <div className="cw-quick-tray-anchor" ref={quickTrayAnchorRef}>
        <GroupQuickTray
          open={quickTrayOpen}
          conversation={conversation}
          memberCount={groupCount}
          statusLabel={trayStatusLabel}
          participants={previewParticipants}
          maxHeight={quickTrayMaxHeight}
          reducedMotion={reducedMotion}
          onEditGroup={openFullGroupSettings}
          onStartDm={onStartDm}
          onOpenDmList={onOpenDmList}
          dmCount={dmCount}
        />
      </div>
    )}
    </>
  );
}

export function ChatWorkspaceEmptyActions({ onPickPartner, onCreatePartner }: ChatWorkspaceEmptyActionsProps) {
  return (
    <div className="cw-empty-state">
      <div className="cw-empty-state-icon" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="32" cy="32" r="28" opacity="0.15" />
          <circle cx="32" cy="26" r="10" />
          <path d="M18 52c0-8 6-14 14-14s14 6 14 14" />
          <path d="M42 22a10 10 0 0 0 10-10M52 12l4-4" opacity="0.5" />
        </svg>
      </div>
      <h2 className="cw-empty-state-title sr-only">還沒有連接對話夥伴</h2>
      <p className="cw-empty-state-desc">
        選擇一位已有角色，<br />或建立新的聊天夥伴。
      </p>
      <div className="cw-empty-state-actions">
        <button type="button" className="cw-primary-action" onClick={onPickPartner}>
          <Icon name="user" />
          <span>選擇現有夥伴</span>
        </button>
        <button type="button" className="cw-empty-secondary-btn" onClick={onCreatePartner}>
          <Icon name="plus" />
          <span>建立新夥伴</span>
        </button>
      </div>
    </div>
  );
}
