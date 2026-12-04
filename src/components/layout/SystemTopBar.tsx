import { ThemeToggle } from '@/components/home/ThemeToggle';
import { FocusCapsule } from '@/components/layout/FocusCapsule';
import { HomeRuneLauncherButton } from '@/components/layout/HomeRuneLauncherButton';
import { RouteStatusIsland } from '@/components/layout/RouteStatusIsland';
import { UsageHost } from '@/components/usage/UsageHost';
import { useLocation } from 'react-router-dom';
import { isChatRoute } from '@/utils/chatRoutes';

/**
 * System top bar — dual-capsule composition.
 *
 * Home composition:
 *   [Rune Launcher] [Capsule ① Agent ↔ User] [Capsule ② Daily Status · Theme]
 *
 * The wide Rune wordmark capsule was retired here (Rune identity stays as the
 * compact avatar anchor; the Rune wordmark component itself is untouched and
 * still used by login/Settings branding). The Utility Island owns the primary
 * capsule and the freed horizontal space.
 *
 * Capsule ② owns Daily Status AND the appearance toggle, so the toggle is
 * handed to `UsageHost` as a slot instead of being a detached header group.
 * `.stb-right` is retained as the slot wrapper so the existing shell geometry
 * contracts (mobile shell containment, no avatar overlap) keep holding.
 *
 * The bar is a container so the utility capsule can contract its copy against
 * the FRAME width — the app shell is a max-430px frame at every outer viewport,
 * so outer-viewport media queries are not a valid sizing input here.
 */
export function SystemTopBar() {
  const location = useLocation();
  const home = location.pathname === '/';
  const chat = isChatRoute(location.pathname);
  return (
    <header className="system-top-bar">
      {home ? <HomeRuneLauncherButton /> : <RouteStatusIsland />}
      {chat ? <div className="stb-chat-header-slot" data-testid="stb-chat-header-slot" /> : null}
      <div className="stb-utility">
        <UsageHost
          showPairIdentity={home}
          themeSlot={<span className="stb-right"><ThemeToggle /></span>}
          focusSlot={<FocusCapsule />}
        />
      </div>
      {home && <div id="home-music-island-slot" className="stb-music-slot" />}
    </header>
  );
}
