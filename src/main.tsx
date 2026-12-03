import { StrictMode, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { restoreTypography } from '@/features/typography/applyTypography';
import { restoreAppearanceColors } from '@/features/typography/appearanceColors';
import { restoreFontScale } from '@/features/typography/restoreFontScale';
import './styles/global.css';
import './styles/chat.css';
import './styles/chat-prompt.css';
import './styles/chat-moments.css';
import './components/journal/DailyLog.css';
import './components/journal/useDailyLogLeaveGuard';
import './styles/memory.css'
import './styles/calendar.css';
import './styles/music.css';
import './styles/settings.css';
import './styles/home.css';
import './styles/moonread.css';
import './styles/mobile-shell.css';
import './styles/frosted.css';
import './features/wallpaper/wallpaper.css';
import './styles/pet.css';
import './styles/diary.css';
import './styles/diary-lock.css';
import './styles/auth.css';
import './styles/moon-gate.css';
import './themes/lunartide.css';
import './themes/theme-presets.css';
import App from './App';
import { ThemePresetProvider } from './themes/ThemePresetProvider';
import { runAssetMigration, runClawdDecommissionMigration } from './store/migration';
import { useAppStore } from './store/useAppStore';
import { initializeRuneExitNavigation } from './features/auth/runeExitNavigation';

import { initializeMobileShell } from './native/mobileShell';
import { onShellReady, signalBootSplashRemoved, signalShellReady } from './components/layout/BootOverlayCoordinator';
import { createRuneBootAwakening } from './components/layout/RuneBootAwakening';
import { installMomentsAgentDevHarness } from './features/moments/agentTools';

initializeRuneExitNavigation();

if (import.meta.env.DEV) {
  window.__store = useAppStore;
  installMomentsAgentDevHarness();
}

const DEV_SW_CLEANUP_KEY = 'lunartide-dev-sw-cleaned';

async function clearDevelopmentCaches() {
  if (!('caches' in window)) return;
  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
}

const APP_SHELL_CACHE_NAME = 'lunartide-v3';

function isCacheableAppAsset(value: string) {
  try {
    const url = new URL(value, location.href);
    return url.origin === location.origin && /\.(?:css|js|json|png|pbf|svg|woff2|webmanifest)$/.test(url.pathname);
  } catch {
    return false;
  }
}

async function cacheLoadedAppShell() {
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open(APP_SHELL_CACHE_NAME);
    const urls = new Set([location.href, `${location.origin}${import.meta.env.BASE_URL}index.html`, `${location.origin}${import.meta.env.BASE_URL}manifest.json`]);
    for (const element of document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[href]')) {
      const value = element.getAttribute('src') ?? element.getAttribute('href');
      if (value && isCacheableAppAsset(value)) urls.add(new URL(value, location.href).href);
    }
    for (const entry of performance.getEntriesByType('resource')) {
      if (isCacheableAppAsset(entry.name)) urls.add(entry.name);
    }
    await Promise.allSettled([...urls].map(url => cache.add(url)));
  } catch (error) {
    console.warn('[lunartide] App shell cache preparation failed', error);
  }
}

async function configureServiceWorker() {
  if (import.meta.env.PROD) {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
        .catch((error) => {
          console.warn('[lunartide] Service Worker registration failed', error);
        })
        .finally(() => void cacheLoadedAppShell());
    }, { once: true });
    return;
  }

  if (!import.meta.env.DEV) return;

  if (!('serviceWorker' in navigator)) {
    await clearDevelopmentCaches();
    return;
  }

  const wasControlled = navigator.serviceWorker.controller !== null;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));
  await clearDevelopmentCaches();

  if (wasControlled && sessionStorage.getItem(DEV_SW_CLEANUP_KEY) !== 'true') {
    sessionStorage.setItem(DEV_SW_CLEANUP_KEY, 'true');
    window.location.reload();
    return;
  }

  sessionStorage.removeItem(DEV_SW_CLEANUP_KEY);
}

void configureServiceWorker().catch((error) => {
  console.warn('[lunartide] Service Worker cleanup failed', error);
});

void initializeMobileShell().catch((error) => {
  console.warn('[lunartide] Native shell initialization failed', error);
});

const splashEl = document.getElementById('pre-splash');
const runeBootAwakening = createRuneBootAwakening(splashEl);
const splashSubEl = document.getElementById('pre-splash-sub');
const splashLogoEl = document.querySelector<HTMLImageElement>('.boot-splash__main-logo');
const appRootEl = document.getElementById('root');
let splashDismissed = false;
let splashRemoveTimer: number | undefined;
let splashMessageTimer: number | undefined;
let splashFailureTimer: number | undefined;

const EXIT_DURATION_MS = 180;
const REDUCED_EXIT_DURATION_MS = 180;
const MESSAGE_DELAY_MS = 1500;
const ERROR_TIMEOUT_MS = 8000;

function waitForSplashLogo(): Promise<void> {
  if (!splashEl) return Promise.resolve();
  if (!splashLogoEl) return Promise.reject(new Error('Boot splash logo element is missing'));

  const decodeLogo = () => splashLogoEl.decode?.() ?? Promise.resolve();

  if (splashLogoEl.complete) {
    if (splashLogoEl.naturalWidth === 0) return Promise.reject(new Error('Boot splash logo failed to load'));
    return decodeLogo();
  }

  return new Promise<void>((resolve, reject) => {
    splashLogoEl.addEventListener('load', () => { void decodeLogo().then(resolve, reject); }, { once: true });
    splashLogoEl.addEventListener('error', () => reject(new Error('Boot splash logo failed to load')), { once: true });
  });
}

const splashLogoReady = waitForSplashLogo().then(
  () => ({ error: null as Error | null }),
  (error: unknown) => ({ error: error instanceof Error ? error : new Error(String(error)) }),
);

function isReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function clearTimers() {
  if (splashRemoveTimer) { window.clearTimeout(splashRemoveTimer); splashRemoveTimer = undefined; }
  if (splashMessageTimer) { window.clearTimeout(splashMessageTimer); splashMessageTimer = undefined; }
  if (splashFailureTimer) { window.clearTimeout(splashFailureTimer); splashFailureTimer = undefined; }
}

function removeSplash() {
  clearTimers();
  runeBootAwakening?.dispose();
  if (splashEl) splashEl.dataset.splashPhase = 'hidden';
  splashEl?.remove();
  appRootEl?.removeAttribute('inert');
  document.documentElement.classList.remove('boot-lock');
  document.documentElement.removeAttribute('data-boot-splash-active');
  signalBootSplashRemoved();
  // Expose cleanup evidence for e2e
  (window as typeof window & { __bootCleanup?: Record<string, unknown> }).__bootCleanup = {
    splashRemoved: true,
    bootLockClass: document.documentElement.classList.contains('boot-lock'),
    bootSplashAttr: document.documentElement.hasAttribute('data-boot-splash-active'),
    rootInert: appRootEl?.hasAttribute('inert') ?? false,
    activeTimers: (splashRemoveTimer ? 1 : 0) + (splashMessageTimer ? 1 : 0) + (splashFailureTimer ? 1 : 0),
  };
}

function dismissSplash() {
  if (splashDismissed || !splashEl) return;
  splashDismissed = true;
  if (splashEl.dataset.splashPhase === 'hidden') return;
  runeBootAwakening?.stop();
  splashEl.dataset.splashPhase = 'exiting';
  document.documentElement.removeAttribute('data-boot-splash-active');
  splashRemoveTimer = window.setTimeout(
    removeSplash,
    isReducedMotion() ? REDUCED_EXIT_DURATION_MS : EXIT_DURATION_MS,
  );
}

// BFCache detection — pageshow with persisted=true means BFCache restore, not hard reload
let bfcacheRestored = false;
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    bfcacheRestored = true;
    if (splashEl && !splashDismissed) {
      removeSplash();
    }
  }
});

// Visibility gate: if page loaded while hidden, handle visibility change
let pageWasHiddenOnLoad = document.visibilityState === 'hidden';
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && pageWasHiddenOnLoad && !bfcacheRestored) {
    pageWasHiddenOnLoad = false;
  }
});

if (splashEl) {
  if (bfcacheRestored) {
    removeSplash();
  } else {
    document.documentElement.classList.add('boot-lock');
    document.documentElement.dataset.bootSplashActive = 'true';
    appRootEl?.setAttribute('inert', '');
    splashEl.dataset.splashPhase = 'entering';
    requestAnimationFrame(() => { if (!splashDismissed) splashEl.dataset.splashPhase = 'visible'; });

    splashMessageTimer = window.setTimeout(() => {
      if (!splashDismissed && splashSubEl) {
        splashSubEl.textContent = '正在整理本機記憶……';
        splashSubEl.classList.add('visible');
      }
    }, MESSAGE_DELAY_MS);

    splashFailureTimer = window.setTimeout(() => {
      if (!splashDismissed && splashSubEl) {
        splashEl.dataset.splashPhase = 'error-stopped';
        splashSubEl.innerHTML =
          '月潮沒有順利醒來<br><button onclick="location.reload()" style="margin-top:12px;padding:8px 16px;border:1px solid #a09d96;border-radius:8px;background:transparent;color:#a09d96;cursor:pointer;font-size:13px;margin-right:8px">重試</button><button onclick="localStorage.clear();sessionStorage.clear();location.reload()" style="margin-top:12px;padding:8px 16px;border:1px solid #a09d96;border-radius:8px;background:transparent;color:#a09d96;cursor:pointer;font-size:13px">清除資料後重試</button>'
        splashSubEl.classList.add('visible');
      }
    }, ERROR_TIMEOUT_MS);
  }
} else {
  appRootEl?.removeAttribute('inert');
  document.documentElement.classList.remove('boot-lock');
  document.documentElement.removeAttribute('data-boot-splash-active');
  signalBootSplashRemoved();
}

function ShellReadySignal({ children }: { children: ReactNode }) {
  useEffect(() => signalShellReady(), []);
  return children;
}

const stopWaitingForShell = onShellReady(() => {
  void splashLogoReady.then(async ({ error }) => {
    if (!error) {
      // Hold the boot splash until Rune lands (capped inside RuneBootAwakening).
      await runeBootAwakening?.whenLanded();
      dismissSplash();
      return;
    }
    console.error('[lunartide] Boot splash logo failed', error);
    if (splashEl) splashEl.dataset.splashPhase = 'error-stopped';
    if (splashSubEl) {
      splashSubEl.innerHTML = '月潮標誌載入失敗<br><button onclick="location.reload()" style="margin-top:12px;padding:8px 16px;border:1px solid rgba(231,225,215,.45);border-radius:999px;background:rgba(255,255,255,.04);color:#e7e1d7;cursor:pointer;font-size:13px">重試</button>';
      splashSubEl.classList.add('visible');
    }
  });
});

runClawdDecommissionMigration();
runAssetMigration().then(() => {
  // Apply persisted typography BEFORE React mounts, so CSS vars are set pre-splash-dismissal.
  restoreTypography();
  restoreAppearanceColors();
  // Restore the canonical font-scale preference pre-paint. Without this the
  // first frame renders at 1.0 and the AppShell effect re-scales it ~350ms
  // later, which reads to the user as "my text size setting was not saved".
  restoreFontScale();

  // Boot-restore theme mode + appearance preset before React paints (avoid FOUT/flash).
  try {
    const raw = localStorage.getItem('lunartide_data');
    const theme: string | undefined = raw ? JSON.parse(raw)?.state?.theme : undefined;
    const resolvedMode = theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : (theme || 'dark');
    if (resolvedMode === 'dark' || resolvedMode === 'light') {
      document.documentElement.setAttribute('data-theme', resolvedMode);
    }
    const presetRaw = localStorage.getItem('lunartide-theme-preset');
    const presetState = presetRaw ? JSON.parse(presetRaw) : undefined;
    const presetId = presetState?.state?.presetId;
    const canonicalPresetIds = ['lunar-tide', 'amber-dusk', 'verdant-tide', 'eclipse', 'rosy-mist'];
    document.documentElement.dataset.appearancePreset = canonicalPresetIds.includes(presetId)
      ? presetId
      : presetId === 'tide-island' || presetId === 'island-breeze' ? 'amber-dusk' : 'lunar-tide';
  } catch { /* localStorage may be unavailable */ }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemePresetProvider>
        <ShellReadySignal><App /></ShellReadySignal>
      </ThemePresetProvider>
    </StrictMode>,
  );
}).catch((error) => {
  console.error('[lunartide] Asset migration failed', error);
  stopWaitingForShell();
  if (splashSubEl) {
    if (splashEl) splashEl.dataset.splashPhase = 'error-stopped';
    splashSubEl.innerHTML = '月潮沒有順利醒來<br><button onclick="location.reload()" style="margin-top:12px;padding:8px 16px;border:1px solid rgba(231,225,215,.45);border-radius:999px;background:rgba(255,255,255,.04);color:#e7e1d7;cursor:pointer;font-size:13px">重試</button>';
    splashSubEl.classList.add('visible');
  }
});
