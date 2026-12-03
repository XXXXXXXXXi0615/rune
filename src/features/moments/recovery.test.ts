import { beforeEach, expect, it, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import type { MomentPost } from './domain';

const mocks = vi.hoisted(() => ({ get: vi.fn(), remove: vi.fn(), save: vi.fn(), validate: vi.fn() }));
vi.mock('@/store/assets', () => ({ getAsset: mocks.get, deleteAsset: mocks.remove }));
vi.mock('./imageIntegrity', () => ({ validateMomentImageContent: mocks.validate }));
vi.mock('./repository', () => ({ saveMomentPost: mocks.save, loadMoments: vi.fn(), removeMomentComment: vi.fn(), removeMomentPost: vi.fn(), saveMomentComment: vi.fn() }));
import { useMomentsStore } from './store';

const post: MomentPost = { id: 'p', authorId: 'user:self', createdAt: 1, text: 'unchanged', visibility: 'only-me', likedBy: ['user:self'], commentIds: ['c'], media: [{ id: 'm', assetId: 'heic', order: 0, crop: { x: 40, y: 60, zoom: 1.4, aspect: '4:5' } }] };
const source = new NodeBlob([Uint8Array.from([0,0,0,32,102,116,121,112,104,101,105,99])], { type: 'image/png' });
const draft = { text: post.text, visibility: post.visibility, media: post.media.map(m => ({ ...m, assetId: 'png' })) };
async function recovery() {
  const hash = await webcrypto.subtle.digest('SHA-256', await source.arrayBuffer());
  return { originalAssetId: 'heic', originalSha256: Buffer.from(hash).toString('hex'), expectedPost: post };
}
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('crypto', webcrypto);
  mocks.save.mockResolvedValue(undefined); mocks.remove.mockResolvedValue(undefined); mocks.validate.mockResolvedValue({ width: 850, height: 477 });
  mocks.get.mockImplementation(async id => id === 'heic' ? source : new NodeBlob(['png'], { type: 'image/png' }));
  useMomentsStore.setState({ posts: [post], comments: [] });
});
it('retains only the verified removed source while preserving post metadata', async () => {
  await useMomentsStore.getState().updatePost('p', draft, 'user:self', await recovery());
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(useMomentsStore.getState().posts[0]).toEqual({ ...post, media: draft.media, updatedAt: expect.any(Number) });
});
it('compares snapshot values independently of serialized object key order', async () => {
  const expectedPost = JSON.parse(JSON.stringify(post, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item));
  await useMomentsStore.getState().updatePost('p', draft, 'user:self', { ...await recovery(), expectedPost });
  expect(mocks.remove).not.toHaveBeenCalled();
});
it('ordinary update still deletes its unreferenced old image', async () => {
  await useMomentsStore.getState().updatePost('p', draft);
  expect(mocks.remove).toHaveBeenCalledWith('heic');
});
it('failed canonical post write preserves original post and performs no cleanup', async () => {
  mocks.save.mockRejectedValueOnce(new Error('write failed'));
  await expect(useMomentsStore.getState().updatePost('p', draft, 'user:self', await recovery())).rejects.toThrow('write failed');
  expect(useMomentsStore.getState().posts[0]).toBe(post); expect(mocks.remove).not.toHaveBeenCalled();
});
it('rejects an incorrect source checksum before writing', async () => {
  await expect(useMomentsStore.getState().updatePost('p', draft, 'user:self', { ...await recovery(), originalSha256: 'wrong' })).rejects.toThrow('原圖片已變更');
  expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.remove).not.toHaveBeenCalled();
});
it('rejects newer post state', async () => {
  useMomentsStore.setState({ posts: [{ ...post, text: 'newer' }] });
  await expect(useMomentsStore.getState().updatePost('p', draft, 'user:self', await recovery())).rejects.toThrow('動態已變更');
  expect(mocks.save).not.toHaveBeenCalled();
});
it('rejects edits beyond the single image reference', async () => {
  await expect(useMomentsStore.getState().updatePost('p', { ...draft, text: 'different' }, 'user:self', await recovery())).rejects.toThrow('單一資產引用');
  expect(mocks.save).not.toHaveBeenCalled();
});
it('rejects stale state changed during async verification', async () => {
  mocks.validate.mockImplementationOnce(async () => { useMomentsStore.setState({ posts: [{ ...post, likedBy: [] }] }); });
  await expect(useMomentsStore.getState().updatePost('p', draft, 'user:self', await recovery())).rejects.toThrow('動態已變更');
  expect(mocks.save).not.toHaveBeenCalled();
});
