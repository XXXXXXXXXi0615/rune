type SpeakListener = () => void;

const listeners = new Set<SpeakListener>();
let activeId: string | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;

export function canSpeakReply() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
}

export function getSpeakingReplyId() {
  return activeId;
}

export function subscribeSpeaking(listener: SpeakListener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function emit() {
  listeners.forEach((listener) => listener());
}

function pickZhVoice(): SpeechSynthesisVoice | undefined {
  try {
    const voices = window.speechSynthesis.getVoices();
    return voices.find((voice) => voice.lang.toLowerCase().startsWith('zh'));
  } catch {
    return undefined;
  }
}

export function stopSpeaking() {
  if (!canSpeakReply()) {
    activeId = null;
    activeUtterance = null;
    emit();
    return;
  }
  try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  activeId = null;
  activeUtterance = null;
  emit();
}

export function toggleSpeakReply(id: string, text: string) {
  if (!canSpeakReply()) return;
  if (activeId === id) {
    stopSpeaking();
    return;
  }
  stopSpeaking();
  const utterance = new SpeechSynthesisUtterance(text);
  const zh = pickZhVoice();
  if (zh) {
    utterance.voice = zh;
    utterance.lang = zh.lang;
  } else {
    utterance.lang = 'zh-TW';
  }
  const clearIfCurrent = () => {
    if (activeUtterance === utterance) {
      activeId = null;
      activeUtterance = null;
      emit();
    }
  };
  utterance.onend = clearIfCurrent;
  utterance.onerror = clearIfCurrent;
  activeId = id;
  activeUtterance = utterance;
  emit();
  window.speechSynthesis.speak(utterance);
}
