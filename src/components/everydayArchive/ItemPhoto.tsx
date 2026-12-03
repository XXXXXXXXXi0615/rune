import { useEffect, useState } from 'react';
import { getAsset } from '@/store/assets';

/**
 * Loads a canonical item photo by `assetId`. The photo is optional and may be
 * unreadable (legacy migration failure, asset removed); the caller gets a quiet
 * initial-letter fallback rather than a broken-image icon.
 */
export function useItemAssetUrl(assetId?: string): { url?: string; loading: boolean; failed: boolean } {
  const [url, setUrl] = useState<string>();
  const [loading, setLoading] = useState(Boolean(assetId));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    setUrl(undefined);
    setFailed(false);
    if (!assetId) {
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    void getAsset(assetId)
      .then((blob) => {
        if (!active) return;
        if (!blob) {
          setFailed(true);
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId]);

  return { url, loading, failed };
}

export function ItemPhoto({
  assetId,
  name,
  className = '',
}: {
  assetId?: string;
  name: string;
  className?: string;
}) {
  const { url } = useItemAssetUrl(assetId);
  return (
    <span className={`archive-item-photo ${className}`.trim()} aria-hidden="true">
      {url
        ? <img src={url} alt="" />
        : <span className="archive-item-photo__fallback">{name.trim().charAt(0) || '物'}</span>}
    </span>
  );
}
