import { resolveRuneOrbAvatarAsset } from '@/components/branding/runeBrandAssets';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { useRuneUtilityStore } from '@/store/useRuneUtilityStore';

/** Home projection of the canonical Rune Launcher trigger. */
export function HomeRuneLauncherButton() {
  const launcherOpen = useRuneUtilityStore((state) => state.open || state.switcherOpen);
  const toggleLauncher = useRuneUtilityStore((state) => state.toggleLauncher);

  return (
    <button
      type="button"
      className="route-status-island home-rune-launcher"
      data-testid="route-status-island"
      data-pet-safe-region="interactive"
      aria-label="開啟 Rune 功能選單"
      aria-haspopup="dialog"
      aria-expanded={launcherOpen}
      aria-controls="rune-launcher-panel"
      onClick={toggleLauncher}
    >
      <AvatarImage
        canonicalSrc={resolveRuneOrbAvatarAsset()}
        initial="R"
        color="char"
        size={38}
      />
    </button>
  );
}
