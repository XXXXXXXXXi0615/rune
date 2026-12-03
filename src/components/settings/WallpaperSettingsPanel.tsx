import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { compressImageFile } from '@/utils/imageCompression';
import { deleteWallpaper, getWallpaper, saveWallpaper, validateWallpaperFile } from '@/storage/wallpaperStorage';
import { useWallpaperStore } from '@/store/useWallpaperStore';
import type { WallpaperSettings } from '@/features/wallpaper/wallpaperTypes';
import '@/features/wallpaper/wallpaper.css';

function sameSettings(left: WallpaperSettings, right: WallpaperSettings): boolean {
  return Object.entries(left).every(([key, value]) => right[key as keyof WallpaperSettings] === value);
}

export function WallpaperSettingsPanel() {
  const applied = useWallpaperStore((state) => state.applied);
  const draft = useWallpaperStore((state) => state.draft);
  const beginDraft = useWallpaperStore((state) => state.beginDraft);
  const updateDraft = useWallpaperStore((state) => state.updateDraft);
  const applyDraft = useWallpaperStore((state) => state.applyDraft);
  const cancelDraft = useWallpaperStore((state) => state.cancelDraft);
  const settings = draft ?? applied;
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewWallpaperIdRef = useRef<string | null>(null);
  const createdDraftIds = useRef(new Set<string>());
  const removeAfterApplyId = useRef<string | null>(null);
  const [inlineError, setInlineError] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [applyState, setApplyState] = useState<'idle' | 'success'>('idle');
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    beginDraft();
    return () => {
      mountedRef.current = false;
      cancelDraft();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      createdDraftIds.current.forEach((id) => void deleteWallpaper(id).catch(() => undefined));
    };
  }, [beginDraft, cancelDraft]);

  useEffect(() => {
    if (!settings.wallpaperId || previewWallpaperIdRef.current === settings.wallpaperId) return;
    let active = true;
    void getWallpaper(settings.wallpaperId, true).then((blob) => {
      if (!active) return;
      if (!blob) { setInlineError('找不到已保存的圖片，請重新選擇圖片。'); return; }
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      previewWallpaperIdRef.current = settings.wallpaperId;
      setLocalPreviewUrl(url);
    }).catch(() => { if (active) setInlineError('無法讀取已保存的圖片，請重新選擇圖片。'); });
    return () => { active = false; };
  }, [settings.wallpaperId]);

  const isDirty = useMemo(() => !sameSettings(settings, applied), [applied, settings]);
  const update = (patch: Partial<WallpaperSettings>) => { setInlineError(''); setNotice(''); setApplyState('idle'); updateDraft(patch); };

  const replaceLocalPreview = (file: File) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    previewWallpaperIdRef.current = null;
    setLocalPreviewUrl(url);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file || working) return;
    const validationError = validateWallpaperFile(file);
    if (validationError) { setInlineError(validationError); return; }
    setWorking(true); setInlineError(''); setNotice(''); replaceLocalPreview(file);
    try {
      const original = await compressImageFile(file, { maxWidth: 2560, maxHeight: 2560, outputType: 'image/webp', quality: 0.88 });
      const thumbnail = await compressImageFile(file, { maxWidth: 420, maxHeight: 260, outputType: 'image/webp', quality: 0.72 });
      const id = await saveWallpaper(original, thumbnail, file);
      if (!mountedRef.current) { await deleteWallpaper(id); return; }
      createdDraftIds.current.add(id);
      if (settings.wallpaperId && createdDraftIds.current.has(settings.wallpaperId)) {
        createdDraftIds.current.delete(settings.wallpaperId);
        await deleteWallpaper(settings.wallpaperId);
      }
      if (settings.wallpaperId && settings.wallpaperId === applied.wallpaperId) {
        removeAfterApplyId.current = settings.wallpaperId;
      }
      update({ wallpaperId: id, backgroundKind: 'custom' });
      previewWallpaperIdRef.current = id;
      setNotice('圖片已建立預覽，按下「套用」後才會保存設定。');
    } catch {
      if (!mountedRef.current) return;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null; setLocalPreviewUrl(null);
      previewWallpaperIdRef.current = null;
      if (settings.wallpaperId) {
        const stored = await getWallpaper(settings.wallpaperId, true).catch(() => null);
        if (stored) {
          const restoredUrl = URL.createObjectURL(stored);
          previewUrlRef.current = restoredUrl;
          previewWallpaperIdRef.current = settings.wallpaperId;
          setLocalPreviewUrl(restoredUrl);
        }
      }
      setInlineError('圖片處理失敗。請確認檔案未損毀，或改用較小的 PNG、JPG、JPEG 或 WebP 圖片。');
    } finally { if (mountedRef.current) setWorking(false); }
  };

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => { void handleFile(event.target.files?.[0]); event.target.value = ''; };
  const removeImage = () => {
    if (settings.wallpaperId && settings.wallpaperId === applied.wallpaperId) removeAfterApplyId.current = settings.wallpaperId;
    if (settings.wallpaperId && createdDraftIds.current.has(settings.wallpaperId)) { createdDraftIds.current.delete(settings.wallpaperId); void deleteWallpaper(settings.wallpaperId).catch(() => undefined); }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null; previewWallpaperIdRef.current = null; setLocalPreviewUrl(null); update({ wallpaperId: null, backgroundKind: 'theme' }); setNotice('已移除草稿圖片，尚未保存。');
  };
  const cancel = () => { createdDraftIds.current.forEach((id) => void deleteWallpaper(id).catch(() => undefined)); createdDraftIds.current.clear(); removeAfterApplyId.current = null; if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current); previewUrlRef.current = null; previewWallpaperIdRef.current = null; setLocalPreviewUrl(null); cancelDraft(); beginDraft(); setInlineError(''); setNotice('已捨棄未套用的變更。'); };

  const apply = async () => {
    if (!isDirty || working) return;
    setInlineError('');
    try {
      applyDraft();
      const retiredId = removeAfterApplyId.current;
      removeAfterApplyId.current = null; createdDraftIds.current.clear();
      if (retiredId) void deleteWallpaper(retiredId).catch(() => undefined);
      setApplyState('success'); setNotice('背景已套用。');
    } catch {
      setInlineError('保存失敗，請稍後重新套用。');
    }
  };

  return <div className="wallpaper-settings wallpaper-settings--simple" data-testid="wallpaper-settings">
    <input ref={inputRef} className="wallpaper-file-input" type="file" aria-label="選擇背景圖片" accept="image/png,image/jpeg,image/webp,image/avif,.png,.jpg,.jpeg,.webp,.avif" disabled={working} onChange={onInputChange} />
    <p className="background-help">選擇一張圖片作為背景，按「套用」保存。</p>
    <div className="background-thumbnail">
      {settings.wallpaperId && localPreviewUrl
        ? <img src={localPreviewUrl} alt="背景圖片預覽" onError={() => setInlineError('圖片預覽載入失敗，請重新選擇圖片。')} />
        : <span>{settings.wallpaperId ? '正在讀取圖片…' : '尚未選擇背景圖片'}</span>}
    </div>
    <div className="background-image-actions">
      <button type="button" onClick={() => inputRef.current?.click()} disabled={working}><span>{working ? '正在處理圖片…' : settings.wallpaperId ? '更換圖片' : '選擇圖片'}</span></button>
      <button type="button" onClick={removeImage} disabled={working || !settings.wallpaperId}><span>移除圖片</span></button>
    </div>
    <p className="background-help">支援 PNG、JPG、WebP、AVIF，上限 20 MB。</p>
    <p className="background-message" role="status"><span>{inlineError || notice}</span></p>
    <div className="background-save-actions">
      <button type="button" onClick={cancel} disabled={!isDirty || working}><span>取消</span></button>
      <button type="button" className="background-apply" onClick={() => void apply()} disabled={!isDirty || working}><span>{applyState === 'success' ? '已套用' : '套用'}</span></button>
    </div>
  </div>;
}
