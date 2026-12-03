import { useEffect, useRef, useState } from 'react';
import { LunartideLogo } from '@/components/branding/LunartideLogo';
import { resolveRuneBrandAsset, type RuneBrandMood } from '@/components/branding/runeBrandAssets';

interface RuneBrandLogoProps {
  mood?: RuneBrandMood;
  className?: string;
  decorative?: boolean;
  'aria-label'?: string;
}

export function RuneBrandLogo({
  mood = 'neutral',
  className,
  decorative = false,
  'aria-label': ariaLabel = 'Rune',
}: RuneBrandLogoProps) {
  const candidateRef = useRef<HTMLImageElement>(null);
  const neutralSrc = resolveRuneBrandAsset();
  const requestedSrc = resolveRuneBrandAsset(mood);
  const [displayedSrc, setDisplayedSrc] = useState<string | null>(null);
  const [candidateSrc, setCandidateSrc] = useState(requestedSrc);

  useEffect(() => {
    setCandidateSrc(requestedSrc);
  }, [requestedSrc]);

  const handleCandidateError = () => {
    if (candidateSrc !== neutralSrc) {
      setCandidateSrc(neutralSrc);
      return;
    }
    setCandidateSrc('');
    setDisplayedSrc(null);
  };

  useEffect(() => {
    const node = candidateRef.current;
    if (!node || !candidateSrc || candidateSrc === displayedSrc) return;
    // WebKit may finish a hidden failed image without delivering React onError.
    node.addEventListener('error', handleCandidateError);
    if (node.complete && node.naturalWidth === 0) handleCandidateError();
    return () => node.removeEventListener('error', handleCandidateError);
  }, [candidateSrc, displayedSrc, neutralSrc]);

  return (
    <span
      className={['rune-brand-logo', className].filter(Boolean).join(' ')}
      data-rune-brand-mood={mood}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : ariaLabel}
      aria-hidden={decorative || undefined}
    >
      {!displayedSrc && <LunartideLogo className="rune-brand-logo__legacy" decorative />}
      {displayedSrc && (
        <img
          className="rune-brand-logo__image"
          src={displayedSrc}
          alt=""
          draggable={false}
        />
      )}
      {candidateSrc && candidateSrc !== displayedSrc && (
        <img
          ref={candidateRef}
          className="rune-brand-logo__candidate"
          src={candidateSrc}
          alt=""
          aria-hidden="true"
          onLoad={() => setDisplayedSrc(candidateSrc)}
          onError={handleCandidateError}
        />
      )}
    </span>
  );
}
