import { useState, useSyncExternalStore } from 'react';
import { useAppStore } from '@/store/useAppStore';
import {
  ensureLoginGreeting,
  formatLoginGreeting,
  getLoginGreetingSnapshot,
  normalizeLoginDisplayName,
  shouldPrefillLoginDisplayName,
  subscribeLoginGreeting,
} from '@/features/auth/loginGreeting';

/**
 * Home welcome line.
 *
 * Reuses the `home-welcome` position declared by the Home fixed modules. The
 * sentence is chosen once per login session (never by a timer or re-render) and
 * the name comes from the login session snapshot, falling back to the existing
 * profile display name after a reload.
 */
export function HomeGreeting() {
  const profileName = useAppStore((state) => state.profile.displayName);
  const [initial] = useState(() => ensureLoginGreeting());
  const committed = useSyncExternalStore(subscribeLoginGreeting, getLoginGreetingSnapshot, getLoginGreetingSnapshot);
  const greeting = committed.greeting ?? initial;
  const fallbackName = shouldPrefillLoginDisplayName(profileName) ? normalizeLoginDisplayName(profileName) : '';
  const name = committed.name !== undefined ? committed.name : fallbackName;
  const text = formatLoginGreeting(greeting, name);

  return (
    <p className="home-greeting-line" data-testid="home-greeting" data-greeting-id={greeting.id}>
      {text}
    </p>
  );
}
