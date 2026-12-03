import { beforeEach, describe, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ profile: { coverAssetId: 'old' as string | undefined }, update: vi.fn(), process: vi.fn(), save: vi.fn() }));
vi.mock('@/store/useAppStore', () => ({ useAppStore: { getState: () => ({ profile: f.profile, updateProfile: f.update }) } }));
vi.mock('@/utils/imageCompression', () => ({ compressImageFile: f.process }));
vi.mock('@/store/assets', () => ({ savePortableAsset: f.save, deleteAssets: vi.fn() }));
import { replaceMomentCover, removeMomentCover } from './cover';
const image = () => new File(['test'], 'cover.png', { type: 'image/png' });
beforeEach(() => { vi.clearAllMocks(); f.profile.coverAssetId = 'old'; f.process.mockResolvedValue(new Blob(['encoded'], { type: 'image/webp' })); f.save.mockResolvedValue('new'); f.update.mockImplementation(patch => Object.assign(f.profile, patch)); });
describe('profile cover commit ownership', () => {
  it('stores processed portable bytes before committing profile, retains old asset', async () => {
    await replaceMomentCover(image(), () => true);
    expect(f.profile.coverAssetId).toBe('new'); expect(f.process).toHaveBeenCalledOnce();
    expect(f.save.mock.invocationCallOrder[0]).toBeLessThan(f.update.mock.invocationCallOrder[0]);
  });
  it('unsupported/oversized files never process or commit', async () => {
    await expect(replaceMomentCover(new File(['x'], 'x.gif', { type: 'image/gif' }), () => true)).rejects.toThrow();
    await expect(replaceMomentCover(new File([new Uint8Array(12 * 1024 * 1024 + 1)], 'x.png', { type: 'image/png' }), () => true)).rejects.toThrow();
    expect(f.process).not.toHaveBeenCalled(); expect(f.profile.coverAssetId).toBe('old');
  });
  it('decode failure retains old profile without storing asset', async () => {
    f.process.mockRejectedValue(new Error('decode'));
    await expect(replaceMomentCover(image(), () => true)).rejects.toThrow('decode'); expect(f.save).not.toHaveBeenCalled(); expect(f.update).not.toHaveBeenCalled();
  });
  it('binary save failure retains old canonical reference', async () => {
    f.save.mockRejectedValue(new Error('save'));
    await expect(replaceMomentCover(image(), () => true)).rejects.toThrow('save'); expect(f.profile.coverAssetId).toBe('old'); expect(f.update).not.toHaveBeenCalled();
  });
  it('profile persistence failure after in-memory update restores previous reference', async () => {
    f.update.mockImplementationOnce(patch => { Object.assign(f.profile, patch); throw new Error('persist'); });
    await expect(replaceMomentCover(image(), () => true)).rejects.toThrow('persist'); expect(f.profile.coverAssetId).toBe('old');
  });
  it('disposed or concurrently changed view cannot commit its asset', async () => {
    await expect(replaceMomentCover(image(), () => false)).rejects.toThrow(); expect(f.update).not.toHaveBeenCalled();
    f.save.mockImplementation(async () => { f.profile.coverAssetId = 'other'; return 'new'; });
    await expect(replaceMomentCover(image(), () => true)).rejects.toThrow(); expect(f.profile.coverAssetId).toBe('other');
  });
  it('remove clears reference only and rollback preserves a failed removal', () => {
    removeMomentCover(); expect(f.profile.coverAssetId).toBeUndefined(); f.profile.coverAssetId = 'old';
    f.update.mockImplementationOnce(patch => { Object.assign(f.profile, patch); throw new Error('persist'); });
    expect(removeMomentCover).toThrow(); expect(f.profile.coverAssetId).toBe('old');
  });
});
