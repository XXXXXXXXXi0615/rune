import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { MomentMediaItem } from '@/features/moments/domain';
import { getAsset } from '@/store/assets';
import { MomentImageViewer } from './MomentImageViewer';

const momentAssetUrlCache = new Map<string, Promise<string | undefined>>();
function resolveMomentAssetUrl(assetId: string): Promise<string | undefined> {
  if (!assetId) return Promise.resolve(undefined);
  const cached = momentAssetUrlCache.get(assetId); if (cached) return cached;
  const pending = getAsset(assetId).then((blob) => blob ? URL.createObjectURL(blob) : undefined).catch(() => undefined);
  momentAssetUrlCache.set(assetId, pending); return pending;
}

export function useMomentMediaUrl(assetId: string) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let active = true;
    void resolveMomentAssetUrl(assetId).then((resolved) => { if (active) setUrl(resolved); });
    return () => { active = false; };
  }, [assetId]);
  return url;
}

function useMomentMediaUrls(items: MomentMediaItem[]) {
  const [urls, setUrls] = useState<(string | undefined)[]>([]);
  useEffect(() => {
    let active = true;
    void Promise.all(items.map((item) => resolveMomentAssetUrl(item.assetId))).then((next) => { if (active) setUrls(next); });
    return () => { active = false; };
  }, [items]);
  return urls;
}

function MomentMedia({ item, index, total, onOpen }: { item: MomentMediaItem; index: number; total: number; onOpen: () => void }) {
  const url = useMomentMediaUrl(item.assetId); const crop = item.crop;
  const [failedUrl, setFailedUrl] = useState<string>();
  const failed = url !== undefined && failedUrl === url;
  const [natural, setNatural] = useState<{width:number;height:number}>();
  const width = item.width || natural?.width, height = item.height || natural?.height;
  const ratio = width && height ? width / height : 1;
  const aspectRatio = total === 1 ? (crop?.aspect === '1:1' ? '1' : crop?.aspect === '4:5' ? '4 / 5' : ratio < 1 ? '4 / 5' : String(Math.min(2.4, ratio))) : undefined;
  const portrait = total === 1 && (crop?.aspect === '4:5' || (crop?.aspect !== '1:1' && ratio < 1));
  const style = {
    ...(aspectRatio ? { aspectRatio } : {}),
    '--moment-media-index': index,
  } as CSSProperties;
  return <button type="button" className="moment-media-cell" data-preview-shape={portrait ? 'portrait' : 'landscape'} onClick={onOpen} aria-label={`開啟圖片 ${index + 1}，共 ${total} 張`} style={style}>
    {failed ? <span role="status">圖片無法載入</span> : url ? <img onLoad={event => setNatural({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})} onError={() => setFailedUrl(url)} src={url} alt={`動態圖片 ${index + 1}`} draggable={false} style={crop ? { objectPosition: `${crop.x}% ${crop.y}%`, transform: `scale(${crop.zoom})` } : undefined} /> : <span className="moment-media-loading" aria-label={`動態圖片 ${index + 1} 載入中`} />}
  </button>;
}

export function MomentMediaGrid({ media, detail = false }: { media: MomentMediaItem[]; detail?: boolean }) {
  const ordered = useMemo(() => [...media].sort((a, b) => a.order - b.order).slice(0, 9), [media]);
  const resolvedUrls = useMomentMediaUrls(ordered);
  const [viewerIndex, setViewerIndex] = useState<number>();
  if (!ordered.length) return null;
  const availableMedia = resolvedUrls
    .map((url, originalIndex) => url ? { url, originalIndex } : undefined)
    .filter((item): item is { url: string; originalIndex: number } => Boolean(item));
  const availableUrls = availableMedia.map((item) => item.url);
  const count = ordered.length;
  return <><div className={`moment-media-grid moment-media-grid--${count}${detail ? ' is-detail' : ''}`} data-media-count={count}>
    {ordered.map((item, index) => <MomentMedia key={item.id} item={item} index={index} total={count} onOpen={() => {
      const availableIndex = availableMedia.findIndex((entry) => entry.originalIndex === index);
      if (availableIndex >= 0) setViewerIndex(availableIndex);
    }} />)}
  </div>{viewerIndex !== undefined && availableUrls.length > 0 && <MomentImageViewer urls={availableUrls} index={Math.min(viewerIndex, availableUrls.length - 1)} onIndex={setViewerIndex} onClose={() => setViewerIndex(undefined)} />}</>;
}
