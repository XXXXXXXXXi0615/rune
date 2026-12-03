import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { RuneBrandLogo } from '@/components/branding/RuneBrandLogo';
import { resolveRuneBrandAsset } from '@/components/branding/runeBrandAssets';
vi.mock('@/components/branding/runeBrandAssets', () => ({ resolveRuneBrandAsset: vi.fn(() => '/avatar.png') }));
let node: HTMLDivElement, root: Root;
beforeEach(() => { vi.mocked(resolveRuneBrandAsset).mockReturnValue('/avatar.png'); node = document.createElement('div'); document.body.append(node); root = createRoot(node); });
afterEach(() => { act(() => root.unmount()); node.remove(); });
it('loaded canonical image removes legacy fallback rather than covering it', () => {
  act(() => root.render(<RuneBrandLogo />));
  expect(node.querySelector('.rune-brand-logo__legacy')).not.toBeNull();
  act(() => node.querySelector('img')!.dispatchEvent(new Event('load')));
  expect(node.querySelector('.rune-brand-logo__legacy')).toBeNull();
  expect(node.querySelectorAll('img')).toHaveLength(1);
});
it('failed source keeps the existing fallback with no broken image layer', () => {
  act(() => root.render(<RuneBrandLogo />));
  act(() => node.querySelector('img')!.dispatchEvent(new Event('error')));
  expect(node.querySelector('.rune-brand-logo__legacy')).not.toBeNull();
  expect(node.querySelectorAll('img')).toHaveLength(0);
});
it('absent source uses the existing fallback only', () => {
  vi.mocked(resolveRuneBrandAsset).mockReturnValue(''); act(() => root.render(<RuneBrandLogo />));
  expect(node.querySelector('.rune-brand-logo__legacy')).not.toBeNull();
  expect(node.querySelectorAll('img')).toHaveLength(0);
});
it('already-failed hidden candidate returns to fallback even without an error event', () => {
  const complete = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  act(() => root.render(<RuneBrandLogo />));
  expect(node.querySelector('.rune-brand-logo__legacy')).not.toBeNull();
  expect(node.querySelectorAll('img')).toHaveLength(0);
  complete.mockRestore();
});
