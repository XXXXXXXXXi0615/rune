import { InteractiveBlurReveal } from '@/components/effects/InteractiveBlurReveal';
import {
  resolveRuneLoginHeroAsset,
  type RuneLoginPortraitState,
} from '@/components/branding/runeBrandAssets';
import './MoonGateFrostArtwork.css';

export function MoonGateFrostArtwork({ state }: { state: RuneLoginPortraitState }) {
  const artwork = resolveRuneLoginHeroAsset();

  return (
    <div
      className="rlg-portrait moon-gate-frost-artwork"
      data-portrait-state={state}
      data-hero-asset="fullbody-v1-clean"
      data-testid="rune-login-portrait"
    >
      <span
        className="moon-gate-frost-artwork__pet-safe-face"
        data-pet-safe-region="login-portrait-face"
        aria-hidden="true"
      />
      <InteractiveBlurReveal
        className="moon-gate-frost-artwork__reveal"
        imageSrc={artwork}
        alt=""
        variant="rune"
        imageFit="contain"
      />
    </div>
  );
}
