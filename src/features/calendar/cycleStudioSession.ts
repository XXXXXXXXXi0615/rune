import { localDateKey } from '@/utils/date';

export type CycleStudioSession = {
  open: boolean;
  date: string;
  anchor: HTMLButtonElement | null;
};

const PREF_KEY = 'lunartide-calendar-display-v1';

let session: CycleStudioSession = { open: false, date: localDateKey(), anchor: null };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listen) => listen());
}

export function getCycleStudioSession(): CycleStudioSession {
  return session;
}

export function subscribeCycleStudioSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function openCycleStudio(options?: { date?: string; anchor?: HTMLButtonElement | null }) {
  const today = localDateKey();
  const date = options?.date && options.date <= today ? options.date : today;
  session = { open: true, date, anchor: options?.anchor ?? null };
  emit();
}

export function closeCycleStudio() {
  if (!session.open) return;
  // Keep the anchor so the closing panel can return focus to its opener.
  session = { ...session, open: false };
  emit();
}

export function loadCyclePredictionsVisible(): boolean {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') as { cyclePredictions?: boolean };
    return prefs.cyclePredictions !== false;
  } catch {
    return true;
  }
}

export function saveCyclePredictionsVisible(show: boolean) {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') as Record<string, unknown>;
    localStorage.setItem(PREF_KEY, JSON.stringify({ ...prefs, cyclePredictions: show }));
    window.dispatchEvent(new CustomEvent('cycle-predictions-updated'));
  } catch { /* ignore */ }
}
