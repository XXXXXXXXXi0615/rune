import { type ChatReasoningEffort } from '@/ai/modelCapabilities';
import { useState, useRef, useEffect, forwardRef, useImperativeHandle, useCallback } from 'react';
import { t } from '@/i18n';
import { useAppStore, selectAgentDisplayName } from '@/store/useAppStore';
import { useVoiceRecorder, type RecordedVoice } from '@/hooks/useVoiceRecorder';
import { ScriptedVoiceEditor } from '@/components/chat/ScriptedVoiceEditor';
import { WAVEFORM_PEAK_COUNT } from '@/utils/voiceMessage';
import type { VoiceMessagePayload } from '@/types';
import { LunartideThinkingOrb } from '@/features/agentActivity/LunartideThinkingOrb';
import { emitAgentActivity, resetAgentActivity } from '@/features/agentActivity/agentActivityState';
import { ChatPerch, type ChatPerchState } from '@/components/chat/ChatPerch';
import { ChatModelPicker, type ChatPickerModel } from '@/components/chat/ChatModelPicker';

export interface ChatInputHandle {
  hasDraft: () => boolean;
  insertEmoji: (emoji: string) => void;
  insertText: (text: string) => void;
}

interface ChatInputProps {
  onSend: (text: string) => void | boolean;
  onAttach: (target: 'image' | 'sticker', trigger: HTMLButtonElement) => void;
  isBusy: boolean;
  placeholder?: string;
  onVoiceSend?: (voice: RecordedVoice) => void;
  onVoiceError?: (message: string) => void;
  onScriptedVoice?: (payload: VoiceMessagePayload) => void;
  onStartCall?: (kind: 'voice' | 'video') => void;
  hasPayload?: boolean;
  onPastedUrl?: (url: string) => void;
  aiState?: 'idle' | 'thinking' | 'streaming' | 'error';
  hasConversation?: boolean;
  agentAvailable?: boolean;
  modelLabel?: string;
  reasoningEffort: ChatReasoningEffort;
  reasoningUnavailable?: string;
  onReasoningChange: (value: ChatReasoningEffort) => void;
  onOpenEngine: () => void;
  modelSettingsLabel: string;
  onOpenModelSettings: () => void;
  replyName?: string;
  onNarrate?: (text: string) => void;
  onStop?: () => void;
  models?: ChatPickerModel[];
  selectedModelId?: string;
  onSelectModel?: (id: string) => void;
  modelUnconfigured?: boolean;
}

const AGENT_PLACEHOLDERS = [
  '輸入訊息…',
  '寫下你的想法…',
];

function formatElapsed(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(
  function ChatInput({ onSend, onAttach, isBusy, placeholder: placeholderOverride, onVoiceSend, onVoiceError, onScriptedVoice, onStartCall, hasPayload = false, onPastedUrl, aiState = 'idle', hasConversation = true, agentAvailable = true, modelLabel, onOpenModelSettings, replyName, onNarrate, onStop, models = [], selectedModelId, onSelectModel, modelUnconfigured }, ref) {
    const [text, setText] = useState('');
    const [openPanel, setOpenPanel] = useState<'voice' | 'call' | 'attach' | null>(null);
    const modeSheetOpen = openPanel === 'voice';
    const callSheetOpen = openPanel === 'call';
    const attachOpen = openPanel === 'attach';
    const [scriptedOpen, setScriptedOpen] = useState(false);
    const [placeholder] = useState(() => {
      const agentName = selectAgentDisplayName(useAppStore.getState().partner);
      const pool = [`問 ${agentName} 任何事`, ...AGENT_PLACEHOLDERS];
      return pool[Math.floor(Math.random() * pool.length)];
    });
    const inputAreaRef = useRef<HTMLDivElement>(null);
    const voiceTriggerRef = useRef<HTMLButtonElement>(null);
    const callTriggerRef = useRef<HTMLButtonElement>(null);
    const attachTriggerRef = useRef<HTMLButtonElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const handsFreeRef = useRef(false);
    const handleVoiceComplete = useCallback((voice: RecordedVoice) => onVoiceSend?.(voice), [onVoiceSend]);
    const handleVoiceError = useCallback((message: string) => onVoiceError?.(message), [onVoiceError]);
    const recorder = useVoiceRecorder(handleVoiceComplete, handleVoiceError);
    const status = recorder.status;
    const isRecording = recorder.isBusy;
    const voiceActivityIdRef = useRef(`voice:${crypto.randomUUID()}`);
    const composingRef = useRef(false);
    const [focused, setFocused] = useState(false);
    const [draftPaused, setDraftPaused] = useState(false);
    const [sending, setSending] = useState(false);
    const [received, setReceived] = useState(false);
    const [sleepy, setSleepy] = useState(false);
    const previousAiState = useRef(aiState);
    const activityTimer = useRef<number | undefined>(undefined);
    const streaming = aiState === 'thinking' || aiState === 'streaming';

    const markActive = useCallback(() => {
      setSleepy(false);
      if (activityTimer.current) window.clearTimeout(activityTimer.current);
      activityTimer.current = window.setTimeout(() => setSleepy(true), 180_000);
    }, []);

    useEffect(() => {
      markActive();
      return () => { if (activityTimer.current) window.clearTimeout(activityTimer.current); };
    }, [markActive]);

    useEffect(() => {
      if (!text) { setDraftPaused(false); return; }
      setDraftPaused(false);
      markActive();
      const timer = window.setTimeout(() => setDraftPaused(true), 1_200);
      return () => window.clearTimeout(timer);
    }, [markActive, text]);

    useEffect(() => {
      const previous = previousAiState.current;
      previousAiState.current = aiState;
      if ((previous === 'thinking' || previous === 'streaming') && aiState === 'idle') {
        setReceived(true);
        const timer = window.setTimeout(() => setReceived(false), 1_800);
        return () => window.clearTimeout(timer);
      }
    }, [aiState]);

    useEffect(() => {
      if (status === 'requesting-permission' || status === 'recording' || status === 'lock-ready' || status === 'locked' || status === 'paused') {
        emitAgentActivity({ type: 'voice_listening', requestId: voiceActivityIdRef.current });
      } else {
        resetAgentActivity(voiceActivityIdRef.current);
        if (status === 'idle') voiceActivityIdRef.current = `voice:${crypto.randomUUID()}`;
      }
    }, [status]);

    useEffect(() => () => resetAgentActivity(voiceActivityIdRef.current), []);

    useEffect(() => {
      if (!isBusy && !isRecording && !streaming) textareaRef.current?.focus();
    }, [isBusy, isRecording, streaming]);

    useEffect(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = '0px';
      el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
    }, [text]);

    useEffect(() => {
      if (handsFreeRef.current && status === 'recording') {
        handsFreeRef.current = false;
        recorder.commitLock();
      }
    }, [status, recorder]);

    useEffect(() => {
      const area = inputAreaRef.current;
      if (!area) return;
      const viewport = window.visualViewport;
      let shift = 0;
      const measure = () => {
        const { top, bottom } = area.getBoundingClientRect();
        const visibleTop = viewport?.offsetTop ?? 0;
        const visibleBottom = visibleTop + (viewport?.height ?? window.innerHeight);
        const keyboardInset = viewport && window.innerHeight - viewport.height > 100 && viewport.scale === 1;
        const baseTop = top + shift;
        const baseBottom = bottom + shift;
        shift = keyboardInset ? Math.min(
          Math.max(0, baseBottom - visibleBottom + 8),
          Math.max(0, baseTop - visibleTop - 8),
        ) : 0;
        area.style.setProperty('--chat-c1-shift', shift + 'px');
        area.style.setProperty('--chat-c1-panel-room', Math.max(0, baseTop - shift - visibleTop - 16) + 'px');
      };
      const observer = new ResizeObserver(measure);
      observer.observe(area);
      measure();
      window.addEventListener('resize', measure);
      viewport?.addEventListener('resize', measure);
      viewport?.addEventListener('scroll', measure);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', measure);
        viewport?.removeEventListener('resize', measure);
        viewport?.removeEventListener('scroll', measure);
      };
    }, []);

    useEffect(() => {
      if (!openPanel) return;
      const onPointerDown = (event: PointerEvent) => {
        if (!inputAreaRef.current?.contains(event.target as Node)) setOpenPanel(null);
      };
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || composingRef.current) return;
        event.preventDefault();
        setOpenPanel(null);
        const trigger = openPanel === 'attach' ? attachTriggerRef : openPanel === 'voice' ? voiceTriggerRef : callTriggerRef;
        requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
      };
      document.addEventListener('pointerdown', onPointerDown);
      document.addEventListener('keydown', onKeyDown);
      return () => {
        document.removeEventListener('pointerdown', onPointerDown);
        document.removeEventListener('keydown', onKeyDown);
      };
    }, [openPanel]);

    useImperativeHandle(ref, () => ({
      hasDraft: () => Boolean(text.trim() || hasPayload),
      insertEmoji: (emoji: string) => {
        const el = textareaRef.current;
        if (!el) return;
        const start = el.selectionStart ?? text.length;
        const end = el.selectionEnd ?? text.length;
        const newText = text.slice(0, start) + emoji + text.slice(end);
        setText(newText);
        setTimeout(() => {
          el.focus();
          el.selectionStart = el.selectionEnd = start + emoji.length;
        }, 0);
      },
      insertText: (value: string) => {
        const el = textareaRef.current;
        if (!el) return;
        const start = el.selectionStart ?? text.length;
        const end = el.selectionEnd ?? text.length;
        const newText = text.slice(0, start) + value + text.slice(end);
        setText(newText);
        setTimeout(() => {
          el.focus();
          el.selectionStart = el.selectionEnd = start + value.length;
        }, 0);
      },
    }), [text, hasPayload]);

    const handleSend = () => {
      const trimmed = text.trim();
      if ((!trimmed && !hasPayload) || isBusy || streaming) return;
      if (onSend(trimmed) === false) return;
      setText('');
      setSending(true);
      markActive();
      window.setTimeout(() => setSending(false), 650);
    };

    const handleKeyDown = (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !composingRef.current) {
        event.preventDefault();
        if (streaming) onStop?.();
        else handleSend();
      }
    };

    const canSend = (text.trim().length > 0 || hasPayload) && !isBusy && !streaming;
    const perchState: ChatPerchState = sending ? 'sending'
      : streaming ? 'waiting'
        : received ? 'received'
          : text.length > 0 ? (draftPaused ? 'paused' : 'typing')
            : focused ? 'focused'
              : sleepy ? 'sleepy'
                : 'idle';
    const contextualPlaceholder = replyName ? `回覆 ${replyName}……`
      : !hasConversation ? '選擇夥伴後即可開始聊天。'
        : !agentAvailable ? '先留下來，連上後再回覆。'
          : streaming ? '它正在整理要說的話……'
            : draftPaused ? '繼續，我還在。'
              : focused ? '我在聽。'
                : '想說什麼就說。';

    const startHandsFreeRecording = () => {
      setOpenPanel(null);
      handsFreeRef.current = true;
      void recorder.start();
    };

    const openScriptedEditor = () => {
      setOpenPanel(null);
      setScriptedOpen(true);
    };

    const recordingState = status === 'cancel-ready' ? 'cancelling' : status;
    const showLockedActions = status === 'locked' || status === 'paused';
    const unconfigured = modelUnconfigured ?? !modelLabel;

    return (
      <div className="chat-input-area chat-c1 chat-prompt" ref={inputAreaRef}>
        <ChatPerch state={perchState} />
        {isRecording ? (
          <div
            className={`chat-voice-recording${status === 'cancel-ready' ? ' is-cancelling' : ''}`}
            role="status"
            aria-live="polite"
            data-recording-state={recordingState}
          >
            <LunartideThinkingOrb activity="listening" decorative />
            <span className="chat-voice-recording__time">{formatElapsed(recorder.elapsedMs)}</span>
            <span className="chat-voice-recording__wave" aria-hidden="true">
              {Array.from({ length: WAVEFORM_PEAK_COUNT }, (_, index) => (
                <i key={index} style={{ height: `${Math.max(3, (recorder.liveWaveform.at(index - WAVEFORM_PEAK_COUNT) || 0.06) * 28)}px` }} />
              ))}
            </span>
            {showLockedActions ? (
              <span className="chat-voice-recording__actions">
                <button type="button" onClick={recorder.cancel}>取消</button>
                <button type="button" onClick={status === 'paused' ? recorder.resume : recorder.pause}>{status === 'paused' ? '繼續' : '暫停'}</button>
                <button type="button" className="is-primary" onClick={recorder.send}>發送</button>
              </span>
            ) : (
              <span className="chat-voice-recording__hint">
                {status === 'cancel-ready' ? '放開取消' : status === 'lock-ready' ? '放開鎖定' : status === 'finalizing' ? '處理中…' : status === 'requesting-permission' ? '請允許麥克風…' : '左滑取消 · 上滑鎖定'}
              </span>
            )}
          </div>
        ) : (
          <div className={`chat-prompt-box tg-composer${streaming ? ' is-streaming' : ''}`} data-status={streaming ? 'streaming' : 'idle'}>
            <div className="tg-input-capsule chat-prompt-field">
              <textarea
                ref={textareaRef}
                value={text}
                disabled={!hasConversation}
                onChange={(event) => setText(event.target.value)}
                onFocus={() => { setFocused(true); markActive(); }}
                onBlur={() => setFocused(false)}
                onKeyDown={handleKeyDown}
                onCompositionStart={() => { composingRef.current = true; }}
                onCompositionEnd={() => { composingRef.current = false; }}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData('text').trim();
                  if (/^https?:\/\/\S+$/i.test(pasted)) onPastedUrl?.(pasted);
                }}
                placeholder={placeholderOverride || contextualPlaceholder || placeholder}
                aria-label={t('chat.inputLabel')}
                rows={1}
                className="tg-textarea"
              />
            </div>
            <div className="chat-prompt-toolbar">
              <button
                ref={attachTriggerRef}
                type="button"
                className="chat-prompt-icon-btn"
                aria-label="附件"
                aria-expanded={attachOpen}
                aria-haspopup="menu"
                data-testid="composer-paperclip"
                data-composer-tool="attach"
                onClick={() => setOpenPanel((panel) => panel === 'attach' ? null : 'attach')}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.2 11.2 12 20.4a5.3 5.3 0 0 1-7.5-7.5l9.9-9.9a3.5 3.5 0 1 1 5 5l-9.9 9.8a1.8 1.8 0 0 1-2.5-2.5l8.5-8.5" /></svg>
              </button>
              <ChatModelPicker
                models={models}
                value={selectedModelId}
                unconfigured={unconfigured}
                onChange={onSelectModel}
                onUnconfiguredClick={onOpenModelSettings}
              />
              {onNarrate && canSend && (
                <button type="button" className="tg-btn tg-btn-narrate" onClick={() => { onNarrate(text.trim()); setText(''); }} aria-label="旁白" data-testid="composer-narrate" title="以旁白身分發送">
                  <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                className={`chat-prompt-send${streaming ? ' is-stop' : ''}${canSend || streaming ? ' is-ready' : ''}`}
                onClick={() => { if (streaming) onStop?.(); else handleSend(); }}
                aria-label={streaming ? '停止生成' : t('chat.send')}
                disabled={streaming ? !onStop : !canSend}
                data-testid={streaming ? 'composer-stop' : 'composer-send'}
              >
                {streaming ? (
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 19V5m-6 6 6-6 6 6" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        )}

        {attachOpen && !isRecording && (
          <div className="chat-attach-menu" role="menu" aria-label="附件" data-testid="composer-paperclip-menu" data-pet-safe-region="interactive">
            <button type="button" role="menuitem" data-composer-tool="image" onClick={(event) => { setOpenPanel(null); onAttach('image', event.currentTarget); }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="4" /><circle cx="8" cy="9" r="1.5" /><path d="m21 15-5-5-8 8" /></svg>
              <span>圖片</span>
            </button>
            <button type="button" role="menuitem" data-composer-tool="sticker" onClick={(event) => { setOpenPanel(null); onAttach('sticker', event.currentTarget); }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M5 3h14a2 2 0 0 1 2 2v9a7 7 0 0 1-7 7H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M14 21v-5a2 2 0 0 1 2-2h5" /></svg>
              <span>貼圖</span>
            </button>
            <button type="button" role="menuitem" data-composer-tool="voice" ref={voiceTriggerRef} onClick={() => setOpenPanel('voice')}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /></svg>
              <span>語音</span>
            </button>
            <button type="button" role="menuitem" data-composer-tool="call" ref={callTriggerRef} onClick={() => setOpenPanel('call')}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M7.2 3.8 9.7 7a2 2 0 0 1-.1 2.5l-1.3 1.4a15.5 15.5 0 0 0 4.8 4.8l1.4-1.3a2 2 0 0 1 2.5-.1l3.2 2.5a2 2 0 0 1 .4 2.7l-.8 1.1a3 3 0 0 1-2.8 1.2C9.4 20.7 3.3 14.6 2.2 7a3 3 0 0 1 1.2-2.8l1.1-.8a2 2 0 0 1 2.7.4Z" /></svg>
              <span>通話</span>
            </button>
          </div>
        )}

        {modeSheetOpen && !isRecording && (
          <div className="chat-voice-mode" role="menu" aria-label="語音訊息模式" data-testid="voice-mode-sheet" data-pet-safe-region="interactive">
            <button type="button" role="menuitem" onClick={startHandsFreeRecording}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /></svg>
              <span>真實錄音</span>
              <small>用麥克風錄一段語音</small>
            </button>
            <button type="button" role="menuitem" onClick={openScriptedEditor}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M4 5h16M4 12h10M4 19h16" /></svg>
              <span>文字演繹</span>
              <small>寫一段文字，用聲音演出來</small>
            </button>
          </div>
        )}

        {callSheetOpen && !isRecording && (
          <div className="chat-voice-mode chat-call-mode" role="menu" aria-label="即時通話模式" data-testid="call-mode-sheet" data-pet-safe-region="interactive">
            <button type="button" role="menuitem" onClick={() => { setOpenPanel(null); onStartCall?.('voice'); }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M7.2 3.8 9.7 7a2 2 0 0 1-.1 2.5l-1.3 1.4a15.5 15.5 0 0 0 4.8 4.8l1.4-1.3a2 2 0 0 1 2.5-.1l3.2 2.5a2 2 0 0 1 .4 2.7l-.8 1.1a3 3 0 0 1-2.8 1.2C9.4 20.7 3.3 14.6 2.2 7a3 3 0 0 1 1.2-2.8l1.1-.8a2 2 0 0 1 2.7.4Z" /></svg>
              <span>語音通話</span>
              <small>開始即時語音通話</small>
            </button>
            <button type="button" role="menuitem" onClick={() => { setOpenPanel(null); onStartCall?.('video'); }}>
              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="3" /><path d="m16 10 5-3v10l-5-3Z" /></svg>
              <span>視訊通話</span>
              <small>開始即時視訊通話</small>
            </button>
          </div>
        )}

        {scriptedOpen && (
          <ScriptedVoiceEditor
            onClose={() => setScriptedOpen(false)}
            onSubmit={(payload) => {
              setScriptedOpen(false);
              onScriptedVoice?.(payload);
            }}
          />
        )}
      </div>
    );
  }
);
