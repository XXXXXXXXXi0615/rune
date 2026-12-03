import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { AvatarFramePicker } from '@/components/identity/AvatarFramePicker';
import { IdentityMotionCard } from '@/components/identity/IdentityMotionCard';
import { frameSubjectForPartner, type AvatarFrameSubject, type StoredAvatarFrame } from '@/features/stash/avatarFrameApply';
import { useAvatarFrameSelectionDraft } from '@/features/stash/useAvatarFrameSelectionDraft';
import {
  AGENT_AVATAR_ACCEPT,
  AgentAvatarError,
  storeAgentAvatar,
} from '@/features/agentIdentity/agentAvatar';
import { AGENT_DEFAULT_DISPLAY_NAME, SYSTEM_AGENT_NAME } from '@/store/agentIdentity';
import { deletePetImages, savePetImage } from '@/store/petImages';
import {
  selectAgentAvatar,
  selectAgentDisplayName,
  useAppStore,
} from '@/store/useAppStore';
import { useToastStore } from '@/store/useToastStore';
import { t } from '@/i18n';
import type { AvatarImageMeta } from '@/types';
import { compressImageFile, compressedImageName } from '@/utils/imageCompression';
import { resolveCurrentUserAvatar } from '@/utils/resolveCurrentUserAvatar';
import './UnifiedIdentityEditor.css';

/**
 * Unified Identity Editor — the Home header identity card shell.
 *
 * The same floating shell opens as one card at a time:
 *   User card  → `useAppStore.profile`  via `updateProfile`
 *   Agent card → `useAppStore.partner`  via `updateAgentProfile` (+ storeAgentAvatar)
 *
 * The opened entry (S / 智) chooses which body is mounted. There is no tab
 * switcher. Persistence owners stay untouched and fully separate; the shell
 * never holds a merged mutable identity object, and a card cannot commit into
 * the other card's canonical record.
 *
 * Material: Rune Dark Pearl Glass, declared locally in
 * `UnifiedIdentityEditor.css`. No global modal CSS is reused and no other
 * floating window's material is touched.
 */

export type UnifiedIdentityTab = 'user' | 'agent';
type MotionPhase = 'opening' | 'open' | 'closing';

interface UnifiedIdentityEditorProps {
  /** Which single card the editor opens as (the avatar that was clicked). */
  initialTab: UnifiedIdentityTab;
  /** When the parent asks to show the other card, swap the body — never remount the shell. */
  requestedTab?: UnifiedIdentityTab;
  onClose: () => void;
}

const CARD_TITLE: Record<UnifiedIdentityTab, string> = {
  user: '我的資料',
  agent: '智能體',
};

const FOCUSABLE =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), button:not([disabled]), a[href]';

const ALLOWED_AVATAR_TYPES = ['image/png', 'image/webp', 'image/jpeg'];
const MAX_SELECTED_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_COMPRESSED_IMAGE_BYTES = 1024 * 1024;
const AGENT_NAME_MAX_LENGTH = 24;
const OPEN_MOTION_MS = 440;
const CLOSE_MOTION_MS = 320;

/** Only visible controls take part in the focus trap. */
function isFocusable(node: HTMLElement): boolean {
  return node.offsetParent !== null;
}

/** Draft blob keys live in the shell so unmount can always clean up. */
interface DraftKeySet {
  current: Set<string>;
}

interface IdentityPreview {
  displayName: string;
  avatar?: AvatarImageMeta;
  initial: string;
  color: string;
  frameFor: AvatarFrameSubject | null;
  frame: StoredAvatarFrame | null;
}

interface IdentityPaneProps {
  /** Always true for the mounted card (the other card is unmounted). */
  active: boolean;
  draftKeys: DraftKeySet;
  onDirtyChange: (dirty: boolean) => void;
  onPreviewChange: (preview: IdentityPreview) => void;
  onAttemptClose: () => void;
  onCommitted: () => void;
}

function frameSubjectKey(subject: AvatarFrameSubject | null | undefined): string {
  if (!subject) return '';
  return subject === 'user' ? 'user' : subject.characterId;
}

function sameIdentityPreview(current: IdentityPreview | null, next: IdentityPreview): boolean {
  return Boolean(
    current
    && current.displayName === next.displayName
    && current.avatar === next.avatar
    && current.initial === next.initial
    && current.color === next.color
    && current.frame === next.frame
    && frameSubjectKey(current.frameFor) === frameSubjectKey(next.frameFor),
  );
}

function useAppShellBox() {
  const [box, setBox] = useState(() => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }));
  useLayoutEffect(() => {
    const update = () => {
      const app = document.getElementById('app');
      if (app) {
        const rect = app.getBoundingClientRect();
        setBox({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
        return;
      }
      setBox({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const app = document.getElementById('app');
    const observer = typeof ResizeObserver !== 'undefined' && app ? new ResizeObserver(update) : null;
    if (observer && app) observer.observe(app);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      observer?.disconnect();
    };
  }, []);
  return box;
}

export function UnifiedIdentityEditor({ initialTab, requestedTab, onClose }: UnifiedIdentityEditorProps) {
  const [tab, setTab] = useState<UnifiedIdentityTab>(initialTab);
  const shellBox = useAppShellBox();
  const [motionPhase, setMotionPhase] = useState<MotionPhase>('opening');
  const [dirty, setDirty] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [preview, setPreview] = useState<IdentityPreview | null>(null);


  const panelRef = useRef<HTMLDivElement>(null);
  const discardRef = useRef<HTMLDivElement>(null);
  const userDraftKeys = useRef<Set<string>>(new Set());
  const agentDraftKeys = useRef<Set<string>>(new Set());
  const pendingActionRef = useRef<null | (() => void)>(null);
  const afterCloseRef = useRef<null | (() => void)>(null);
  const motionTokenRef = useRef(0);
  const motionTimerRef = useRef<number | null>(null);
  const closeCompletedRef = useRef(false);
  const motionPhaseRef = useRef<MotionPhase>('opening');

  const profile = useAppStore((s) => s.profile);
  const userName = useAppStore((s) => s.userName);
  const partner = useAppStore((s) => s.partner);
  const userIdentity = resolveCurrentUserAvatar(profile, userName);
  const cardPresentation = tab === 'user'
    ? {
        displayName: profile.displayName || userName || '使用者',
        identity: 'user' as const,
        avatar: userIdentity.avatarImage,
        initial: userIdentity.initial,
        color: userIdentity.color || 'user',
      }
    : {
        displayName: selectAgentDisplayName(partner),
        identity: 'agent' as const,
        avatar: selectAgentAvatar(partner),
        initial: (partner.avatarInitial || selectAgentDisplayName(partner) || '智').charAt(0).toUpperCase(),
        color: partner.avatarColor || 'char',
      };

  const clearMotionTimer = useCallback(() => {
    if (motionTimerRef.current !== null) window.clearTimeout(motionTimerRef.current);
    motionTimerRef.current = null;
  }, []);

  const completeClose = useCallback(() => {
    if (closeCompletedRef.current || motionPhaseRef.current !== 'closing') return;
    closeCompletedRef.current = true;
    clearMotionTimer();
    const afterClose = afterCloseRef.current;
    afterCloseRef.current = null;
    onClose();
    afterClose?.();
  }, [clearMotionTimer, onClose]);

  const beginClosing = useCallback((afterClose?: () => void) => {
    if (motionPhaseRef.current === 'closing' || closeCompletedRef.current) return;
    afterCloseRef.current = afterClose ?? null;
    const token = ++motionTokenRef.current;
    clearMotionTimer();
    motionPhaseRef.current = 'closing';
    setMotionPhase('closing');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    motionTimerRef.current = window.setTimeout(() => {
      if (token === motionTokenRef.current) completeClose();
    }, reduced ? 1 : CLOSE_MOTION_MS + 80);
  }, [clearMotionTimer, completeClose]);

  useEffect(() => {
    const token = ++motionTokenRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    clearMotionTimer();
    motionTimerRef.current = window.setTimeout(() => {
      if (token !== motionTokenRef.current || motionPhaseRef.current !== 'opening') return;
      motionPhaseRef.current = 'open';
      setMotionPhase('open');
    }, reduced ? 1 : OPEN_MOTION_MS);
    return clearMotionTimer;
  }, [clearMotionTimer]);

  /* Latest-value mirrors for the document-level keyboard handler.
     Written in a LAYOUT effect: the mirror must already be correct before the
     browser can dispatch the next key event, otherwise a fast
     `type → Escape` would close the editor and silently drop the draft. */
  const dirtyRef = useRef(false);
  const discardOpenRef = useRef(false);
  useLayoutEffect(() => {
    dirtyRef.current = dirty;
    discardOpenRef.current = discardOpen;
  }, [dirty, discardOpen]);

  useEffect(() => {
    if (!requestedTab || requestedTab === tab) return;
    if (dirtyRef.current) {
      pendingActionRef.current = () => {
        setDirty(false);
        setTab(requestedTab);
      };
      setDiscardOpen(true);
      return;
    }
    setDirty(false);
    setTab(requestedTab);
  }, [requestedTab, tab]);

  /* Uncommitted draft blobs are released on every close path — immediate
     Escape, backdrop click, discard confirm or save. */
  useEffect(() => () => {
    const pending = [...userDraftKeys.current, ...agentDraftKeys.current];
    userDraftKeys.current.clear();
    agentDraftKeys.current.clear();
    if (pending.length > 0) void deletePetImages(pending).catch(() => {});
  }, []);

  /* No background scroll-through while the identity editor is open. */
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  const attemptClose = useCallback(() => {
    pendingActionRef.current = null;
    if (dirtyRef.current) { setDiscardOpen(true); return; }
    beginClosing();
  }, [beginClosing]);

  const keepEditing = useCallback(() => {
    pendingActionRef.current = null;
    setDiscardOpen(false);
  }, []);

  const discardAndContinue = useCallback(() => {
    const pendingAction = pendingActionRef.current;
    pendingActionRef.current = null;
    if (pendingAction) pendingAction();
    else beginClosing();
  }, [beginClosing]);

  /* Hand focus to the active tab as soon as the shell opens and on every switch. */
  useEffect(() => {
    if (motionPhase !== 'open') return undefined;
    const frame = requestAnimationFrame(() => {
      panelRef.current
        ?.querySelector<HTMLElement>('.uid-pane:not(.uid-pane--hidden) [data-uid-autofocus]')
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [motionPhase, tab]);

  useEffect(() => {
    if (!discardOpen) return undefined;
    const frame = requestAnimationFrame(() => {
      discardRef.current?.querySelector<HTMLElement>('button')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [discardOpen]);

  /* Dialog keyboard contract: Escape, plus focus containment in the layer that
     currently owns interaction (the discard confirm while it is showing).
     Draft/confirm state is read through the layout-synced mirrors, so this
     handler can never act on a stale draft flag. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (motionPhaseRef.current === 'closing') return;
        if (discardOpenRef.current) { keepEditing(); return; }
        attemptClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = discardOpenRef.current ? discardRef.current : panelRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isFocusable);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [attemptClose, keepEditing]);

  const onPaneDirtyChange = useCallback((value: boolean) => {
    setDirty(value);
  }, []);

  const onPreviewChange = useCallback((next: IdentityPreview) => {
    setPreview((current) => (sameIdentityPreview(current, next) ? current : next));
  }, []);

  return createPortal(
    <div
      className="uid-overlay"
      data-testid="unified-identity-overlay"
      data-motion-phase={motionPhase}
      style={{
        ['--uid-shell-width' as string]: `${shellBox.width}px`,
        ['--uid-shell-height' as string]: `${shellBox.height}px`,
        ['--uid-shell-left' as string]: `${shellBox.left}px`,
        ['--uid-shell-top' as string]: `${shellBox.top}px`,
      }}
      onClick={attemptClose}
    >
      <div
        ref={panelRef}
        className="uid-panel"
        role="dialog"
        aria-modal="true"
        aria-label={tab === 'user' ? '編輯個人資料' : '編輯智能體'}
        data-testid="profile-editor"
        data-editor-kind="unified"
        data-identity-target={tab}
        data-motion-phase={motionPhase}
        inert={motionPhase === 'closing'}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && motionPhaseRef.current === 'closing') completeClose();
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="uid-head">
          <h2 className="uid-title" data-testid="identity-card-title">{CARD_TITLE[tab]}</h2>
          <button type="button" className="uid-close" onClick={attemptClose} aria-label="關閉">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        <div className="uid-motion-stage" aria-hidden="true" inert>
          <IdentityMotionCard
            {...cardPresentation}
            displayName={preview?.displayName ?? cardPresentation.displayName}
            avatar={preview ? preview.avatar : cardPresentation.avatar}
            initial={preview?.initial ?? cardPresentation.initial}
            color={preview?.color ?? cardPresentation.color}
            frameFor={preview?.frameFor ?? (tab === 'user' ? 'user' : frameSubjectForPartner(partner))}
            frame={preview ? preview.frame : undefined}
          />
        </div>

        {tab === 'user' ? (
          <UserIdentityPane
            active
            draftKeys={userDraftKeys}
            onDirtyChange={onPaneDirtyChange}
            onPreviewChange={onPreviewChange}
            onAttemptClose={attemptClose}
            onCommitted={beginClosing}
          />
        ) : (
          <AgentIdentityPane
            active
            draftKeys={agentDraftKeys}
            onDirtyChange={onPaneDirtyChange}
            onPreviewChange={onPreviewChange}
            onAttemptClose={attemptClose}
            onCommitted={beginClosing}
          />
        )}

        {discardOpen && (
          <div
            className="uid-confirm-layer"
            ref={discardRef}
            role="alertdialog"
            aria-modal="true"
            aria-label="未儲存的修改"
          >
            <div className="uid-confirm-card">
              <p className="uid-confirm-text">你有未儲存的修改，確定要關閉嗎？</p>
              <div className="uid-confirm-actions">
                <button type="button" className="uid-btn uid-btn--ghost" onClick={keepEditing}>繼續編輯</button>
                <button type="button" className="uid-btn uid-btn--danger" onClick={discardAndContinue}>捨棄修改</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ══════════════════════════════════════════════════════════════
   我的資料 card  (canonical owner: useAppStore.profile)
   ══════════════════════════════════════════════════════════════ */
function UserIdentityPane({ active, draftKeys, onDirtyChange, onPreviewChange, onAttemptClose, onCommitted }: IdentityPaneProps) {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const showToast = useToastStore((s) => s.showToast);
  const fileRef = useRef<HTMLInputElement>(null);

  const userAvatar = resolveCurrentUserAvatar(profile);
  const canonicalName = profile.displayName;
  const canonicalAvatar = userAvatar.avatarImage;
  const canonicalInitial = userAvatar.initial;
  const canonicalColor = userAvatar.color;

  const [draftName, setDraftName] = useState(canonicalName);
  const [draftAvatar, setDraftAvatar] = useState<AvatarImageMeta | undefined>(canonicalAvatar);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [removeConfirm, setRemoveConfirm] = useState(false);

  const frameDraft = useAvatarFrameSelectionDraft('user');
  const identityDirty =
    draftName.trim() !== canonicalName ||
    draftAvatar?.key !== canonicalAvatar?.key;
  const dirty = identityDirty || frameDraft.dirty;

  /* Layout phase on purpose: the shell must know a draft is dirty before the
     browser can dispatch another key event (type → Escape in one frame). */
  useLayoutEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useLayoutEffect(() => {
    onPreviewChange({
      displayName: draftName.trim() || canonicalName,
      avatar: draftAvatar,
      initial: canonicalInitial,
      color: canonicalColor,
      frameFor: 'user',
      frame: frameDraft.draftFrame,
    });
  }, [canonicalColor, canonicalInitial, canonicalName, draftAvatar, draftName, frameDraft.draftFrame, onPreviewChange]);

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) { event.target.value = ''; return; }
    if (file.size > MAX_SELECTED_IMAGE_BYTES) { showToast(t('pet.imageStillTooBig')); event.target.value = ''; return; }
    let compressed: Blob;
    try {
      compressed = await compressImageFile(file, { maxWidth: 320, maxHeight: 320, outputType: 'image/webp', quality: 0.82 });
    } catch { showToast(t('pet.imageStillTooBig')); event.target.value = ''; return; }
    if (compressed.size > MAX_COMPRESSED_IMAGE_BYTES) { showToast(t('pet.imageStillTooBig')); event.target.value = ''; return; }

    const key = `avatar-user-${crypto.randomUUID()}`;
    try { await savePetImage(key, compressed); }
    catch {
      setError('頭像無法儲存，原本的頭像已保留。');
      event.target.value = '';
      return;
    }
    setError('');
    const meta: AvatarImageMeta = {
      storage: 'indexeddb',
      key,
      name: compressedImageName(file.name, compressed.type || 'image/png'),
      type: compressed.type || 'image/png',
      size: compressed.size,
      updatedAt: Date.now(),
    };
    if (draftAvatar?.key && draftKeys.current.has(draftAvatar.key)) {
      await deletePetImages([draftAvatar.key]).catch(() => {});
      draftKeys.current.delete(draftAvatar.key);
    }
    draftKeys.current.add(key);
    setDraftAvatar(meta);
    event.target.value = '';
  };

  const handleRemoveAvatar = async () => {
    if (draftAvatar?.key && draftKeys.current.has(draftAvatar.key)) {
      await deletePetImages([draftAvatar.key]).catch(() => {});
      draftKeys.current.delete(draftAvatar.key);
    }
    setDraftAvatar(undefined);
    setRemoveConfirm(false);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!dirty) return;
    const trimmed = draftName.trim();
    if (!trimmed) { setError('請輸入你的名稱'); return; }
    setError('');

    if (identityDirty) {
      const previousKey = canonicalAvatar?.key;
      updateProfile({
        displayName: trimmed,
        avatarInitial: (canonicalInitial || trimmed).charAt(0).toUpperCase(),
        avatarColor: canonicalColor,
        avatarImage: draftAvatar,
      });

      if (previousKey && previousKey !== draftAvatar?.key) await deletePetImages([previousKey]).catch(() => {});
      const stale = [...draftKeys.current].filter((key) => key !== draftAvatar?.key);
      draftKeys.current.clear();
      if (stale.length > 0) await deletePetImages(stale).catch(() => {});
    }

    if (frameDraft.dirty && frameDraft.commit() !== 'ok') {
      setError('頭像框無法儲存，名稱與照片未受影響。');
      return;
    }

    setSaved(true);
    window.setTimeout(() => onCommitted(), 600);
  };


  return (
    <div
      className={`uid-pane${active ? '' : ' uid-pane--hidden'}`}
      id="uid-pane-user"
    >
      <form className="uid-form" onSubmit={handleSubmit} noValidate>
        <div className="uid-body">
          <label className="uid-field">
            <span className="uid-label">顯示名稱</span>
            <input
              className={`uid-input${error ? ' uid-input--error' : ''}`}
              type="text"
              placeholder="你的名稱"
              value={draftName}
              data-uid-autofocus
              onChange={(event) => { setDraftName(event.target.value); setError(''); }}
            />
          </label>
          {error && <span className="uid-error" data-testid="user-identity-error">{error}</span>}

          <div className="uid-field">
            <span className="uid-label">頭像</span>
            <div className="uid-avatar-row">
              <AvatarImage
                avatarConfig={draftAvatar}
                fallbackInitial={canonicalInitial}
                initial={canonicalInitial}
                color={canonicalColor}
                size={52}
                label="使用者"
                frameFor="user"
                frame={frameDraft.draftFrame}
              />
              <div className="uid-avatar-actions">
                <button
                  type="button"
                  className="uid-btn uid-btn--ghost uid-btn--mini"
                  onClick={() => fileRef.current?.click()}
                >
                  {draftAvatar ? '更換照片' : '上傳照片'}
                </button>
                {draftAvatar && (
                  <button
                    type="button"
                    className="uid-btn uid-btn--ghost uid-btn--mini"
                    data-testid="user-avatar-remove"
                    onClick={() => setRemoveConfirm(true)}
                  >
                    移除
                  </button>
                )}
              </div>
            </div>
          </div>
          <input
            ref={fileRef}
            className="uid-file-input"
            type="file"
            accept="image/png,image/webp,image/jpeg"
            aria-label="上傳使用者頭像"
            hidden
            onChange={handleAvatarUpload}
          />
          <AvatarFramePicker draft={frameDraft} />
        </div>

        <footer className="uid-footer">
          <button type="button" className="uid-btn uid-btn--ghost" onClick={onAttemptClose}>{t('sheet.cancel')}</button>
          <button type="submit" className="uid-btn uid-btn--primary" disabled={!dirty}>
            {saved ? t('sheet.saved') : t('sheet.save')}
          </button>
        </footer>
      </form>

      {removeConfirm && (
        <div className="uid-confirm-layer" data-testid="user-avatar-remove-confirm">
          <div className="uid-confirm-card" role="alertdialog" aria-modal="true" aria-label="確認移除頭像">
            <p className="uid-confirm-text">確定要移除目前頭像嗎？移除後將使用預設圖示。</p>
            <div className="uid-confirm-actions">
              <button type="button" className="uid-btn uid-btn--ghost" onClick={() => setRemoveConfirm(false)}>取消</button>
              <button type="button" className="uid-btn uid-btn--danger" onClick={handleRemoveAvatar}>移除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   智能體 card  (canonical owner: useAppStore.partner)
   ══════════════════════════════════════════════════════════════ */
function AgentIdentityPane({
  active,
  draftKeys,
  onDirtyChange,
  onPreviewChange,
  onAttemptClose,
  onCommitted,
}: IdentityPaneProps) {
  const partner = useAppStore((s) => s.partner);
  const updateAgentProfile = useAppStore((s) => s.updateAgentProfile);
  const showToast = useToastStore((s) => s.showToast);
  const fileRef = useRef<HTMLInputElement>(null);

  const canonicalName = selectAgentDisplayName(partner);
  const canonicalAvatar = selectAgentAvatar(partner);
  const fallbackInitial = (partner.avatarInitial || canonicalName || '智').charAt(0).toUpperCase();

  const [draftName, setDraftName] = useState(canonicalName);
  const [draftAvatar, setDraftAvatar] = useState<AvatarImageMeta | undefined>(canonicalAvatar);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const subject = useMemo(() => frameSubjectForPartner(partner), [partner]);
  const frameDraft = useAvatarFrameSelectionDraft(subject);
  const identityDirty =
    draftName.trim() !== canonicalName ||
    draftAvatar?.key !== canonicalAvatar?.key;
  const dirty = identityDirty || frameDraft.dirty;

  /* Layout phase on purpose — see UserIdentityPane. */
  useLayoutEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useLayoutEffect(() => {
    onPreviewChange({
      displayName: draftName.trim() || canonicalName,
      avatar: draftAvatar,
      initial: fallbackInitial,
      color: partner.avatarColor || 'char',
      frameFor: subject,
      frame: frameDraft.draftFrame,
    });
  }, [canonicalName, draftAvatar, draftName, fallbackInitial, frameDraft.draftFrame, onPreviewChange, partner.avatarColor, subject]);

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    let meta: AvatarImageMeta;
    try {
      meta = await storeAgentAvatar(file);
    } catch (cause) {
      showToast(cause instanceof AgentAvatarError ? cause.message : '圖片處理失敗');
      event.target.value = '';
      return;
    }
    if (draftAvatar?.key && draftKeys.current.has(draftAvatar.key)) {
      await deletePetImages([draftAvatar.key]).catch(() => {});
      draftKeys.current.delete(draftAvatar.key);
    }
    draftKeys.current.add(meta.key);
    setDraftAvatar(meta);
    event.target.value = '';
  };

  const handleRemoveAvatar = async () => {
    if (draftAvatar?.key && draftKeys.current.has(draftAvatar.key)) {
      await deletePetImages([draftAvatar.key]).catch(() => {});
      draftKeys.current.delete(draftAvatar.key);
    }
    setDraftAvatar(undefined);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!dirty) return;
    const trimmed = draftName.trim();
    if (!trimmed) { setError('顯示名稱不能為空'); return; }
    if (trimmed.length > AGENT_NAME_MAX_LENGTH) { setError(`名稱最多 ${AGENT_NAME_MAX_LENGTH} 字`); return; }
    setError('');

    if (identityDirty) {
      const previousKey = partner.avatarImage?.key;
      updateAgentProfile({
        displayName: trimmed.slice(0, AGENT_NAME_MAX_LENGTH),
        name: partner.name?.trim() || SYSTEM_AGENT_NAME,
        avatarInitial: (partner.avatarInitial || trimmed || '智').charAt(0).toUpperCase(),
        avatarColor: partner.avatarColor || 'char',
        avatarImage: draftAvatar,
      });

      if (previousKey && previousKey !== draftAvatar?.key) await deletePetImages([previousKey]).catch(() => {});
      const stale = [...draftKeys.current].filter((key) => key !== draftAvatar?.key);
      draftKeys.current.clear();
      if (stale.length > 0) await deletePetImages(stale).catch(() => {});
    }

    if (frameDraft.dirty) {
      if (!subject || frameDraft.commit() !== 'ok') {
        setError('頭像框無法儲存，名稱與照片未受影響。');
        return;
      }
    }

    setError('');
    setSaved(true);
    showToast('智能體設定已保存');
    window.setTimeout(() => { setSaved(false); onCommitted(); }, 500);
  };

  return (
    <div
      className={`uid-pane${active ? '' : ' uid-pane--hidden'}`}
      id="uid-pane-agent"
    >
      <form className="uid-form" onSubmit={handleSubmit} noValidate>
        <div className="uid-body">
          <div className="uid-identity-row">
            <AvatarImage
              avatarConfig={draftAvatar}
              fallbackInitial={fallbackInitial}
              initial={fallbackInitial}
              color={partner.avatarColor || 'char'}
              size={56}
              label={draftName || AGENT_DEFAULT_DISPLAY_NAME}
              frameFor={subject}
              frame={frameDraft.draftFrame}
            />
            <div className="uid-identity-copy">
              <label className="uid-field">
                <span className="uid-label">智能體名稱</span>
                <input
                  className={`uid-input${error ? ' uid-input--error' : ''}`}
                  type="text"
                  value={draftName}
                  maxLength={AGENT_NAME_MAX_LENGTH}
                  placeholder={AGENT_DEFAULT_DISPLAY_NAME}
                  data-uid-autofocus
                  onChange={(event) => { setDraftName(event.target.value); setError(''); }}
                />
              </label>
              {error ? (
                <span className="uid-error" data-testid="agent-identity-error">{error}</span>
              ) : (
                <span className="uid-hint">{draftName.trim().length}/{AGENT_NAME_MAX_LENGTH} 字</span>
              )}
              <div className="uid-avatar-actions">
                <button
                  type="button"
                  className="uid-btn uid-btn--ghost uid-btn--mini"
                  onClick={() => fileRef.current?.click()}
                >
                  更換頭像
                </button>
                {draftAvatar && (
                  <button
                    type="button"
                    className="uid-btn uid-btn--ghost uid-btn--mini"
                    data-testid="agent-avatar-remove"
                    onClick={handleRemoveAvatar}
                  >
                    移除
                  </button>
                )}
              </div>
            </div>
          </div>

          <input
            ref={fileRef}
            className="uid-file-input"
            type="file"
            accept={AGENT_AVATAR_ACCEPT}
            aria-label="上傳智能體頭像"
            hidden
            onChange={handleAvatarUpload}
          />
          {subject ? <AvatarFramePicker draft={frameDraft} /> : null}

        </div>

        <footer className="uid-footer">
          <button type="button" className="uid-btn uid-btn--ghost" onClick={onAttemptClose}>{t('sheet.cancel')}</button>
          <button type="submit" className="uid-btn uid-btn--primary" disabled={!dirty}>
            {saved ? t('sheet.saved') : t('sheet.save')}
          </button>
        </footer>
      </form>
    </div>
  );
}
