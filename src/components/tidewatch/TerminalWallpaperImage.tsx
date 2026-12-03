import { useEffect, useRef } from 'react';
import { terminalCropStyle, type TerminalWallpaper } from '@/features/tidewatch/terminalWallpaper';

export function TerminalWallpaperImage({ wallpaper, className, alt }: {
  wallpaper: TerminalWallpaper; className: string; alt: string;
}) {
  const { original, crop } = wallpaper;
  const imageRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    const url = URL.createObjectURL(original);
    image.src = url;
    return () => { image.removeAttribute('src'); URL.revokeObjectURL(url); };
  }, [original]);
  return <img ref={imageRef} className={className} alt={alt} draggable={false} style={terminalCropStyle(crop)} />;
}
