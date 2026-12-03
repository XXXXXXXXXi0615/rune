/**
 * AvatarImage — source precedence (Home Pair Identity avatar binding closure).
 *
 *  1. IndexedDB-backed avatarConfig wins
 *  2. missing / failed avatarConfig degrades to canonicalSrc
 *  3. failed canonicalSrc degrades to the initial-letter avatar (when opted in)
 *  4. only a source-less identity reaches the placeholder sphere
 *  5. default behaviour (no new props) is unchanged
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { getPetImage } from '@/store/petImages';

vi.mock('@/store/petImages', () => ({ getPetImage: vi.fn() }));

const mockedGetPetImage = vi.mocked(getPetImage);
const CANONICAL = '/branding/rune/rune-orb-neutral.png';
const INDEXED_AVATAR = { storage: 'indexeddb' as const, key: 'avatar-agent-1', name: 'a.webp', type: 'image/webp', size: 10, updatedAt: 1 };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  URL.createObjectURL = vi.fn(() => 'blob:mock-avatar');
  URL.revokeObjectURL = vi.fn();
  mockedGetPetImage.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function render(jsx: React.ReactElement) {
  act(() => { root.render(jsx); });
}

async function flush() {
  await act(async () => { await Promise.resolve(); });
}

function img() { return container.querySelector('img'); }
function sphere() { return container.querySelector('svg'); }
function initial() { return container.querySelector('.capsule-avatar__initial'); }

describe('AvatarImage source precedence', () => {
  it('renders the bound IndexedDB avatar when one is available', async () => {
    mockedGetPetImage.mockResolvedValue(new Blob(['x'], { type: 'image/webp' }));
    render(<AvatarImage avatarConfig={INDEXED_AVATAR} canonicalSrc={CANONICAL} fallbackStyle="initial" initial="S" color="user" />);
    await flush();

    expect(mockedGetPetImage).toHaveBeenCalledWith('avatar-agent-1');
    expect(img()?.getAttribute('src')).toBe('blob:mock-avatar');
    expect(img()?.classList.contains('capsule-avatar__canonical')).toBe(false);
    expect(sphere()).toBeNull();
    expect(initial()).toBeNull();
  });

  it('falls back to the canonical avatar when no IndexedDB avatar is bound', () => {
    render(<AvatarImage canonicalSrc={CANONICAL} fallbackStyle="initial" initial="S" color="user" />);

    expect(img()?.getAttribute('src')).toBe(CANONICAL);
    expect(img()?.classList.contains('capsule-avatar__canonical')).toBe(true);
    expect(sphere()).toBeNull();
    expect(initial()).toBeNull();
  });

  it('falls back to the canonical avatar when the bound avatar fails to load', async () => {
    mockedGetPetImage.mockResolvedValue(null);
    render(<AvatarImage avatarConfig={INDEXED_AVATAR} canonicalSrc={CANONICAL} fallbackStyle="initial" initial="S" color="user" />);
    await flush();

    expect(img()?.getAttribute('src')).toBe(CANONICAL);
    expect(sphere()).toBeNull();
  });

  it('degrades to the initial-letter avatar when the canonical avatar fails to load', () => {
    render(<AvatarImage canonicalSrc={CANONICAL} fallbackStyle="initial" initial="shuri" color="user" />);
    expect(img()?.getAttribute('src')).toBe(CANONICAL);
    expect(initial()).toBeNull();

    act(() => { img()?.dispatchEvent(new Event('error')); });
    expect(initial()?.textContent).toBe('S');
    expect(sphere()).toBeNull();
  });

  it('renders the initial-letter avatar when no canonical source is configured', () => {
    render(<AvatarImage fallbackStyle="initial" initial="理" color="char" />);
    expect(initial()?.textContent).toBe('理');
    expect(img()).toBeNull();
    expect(sphere()).toBeNull();
  });

  it('reaches the sphere only when there is neither a source nor an initial', () => {
    render(<AvatarImage fallbackStyle="initial" initial="" color="user" />);
    expect(sphere()).not.toBeNull();
    expect(initial()).toBeNull();
  });

  it('keeps the placeholder sphere as the default last resort', () => {
    render(<AvatarImage initial="S" color="user" />);
    expect(sphere()).not.toBeNull();
    expect(img()).toBeNull();
    expect(initial()).toBeNull();
  });

  it('keeps the sphere when a canonical source is configured but not opted into a letter fallback', () => {
    render(<AvatarImage canonicalSrc={CANONICAL} initial="S" color="user" />);
    expect(img()?.getAttribute('src')).toBe(CANONICAL);

    act(() => { img()?.dispatchEvent(new Event('error')); });
    expect(sphere()).not.toBeNull();
    expect(initial()).toBeNull();
  });

  it('labels the avatar as an image role when a label is provided', () => {
    render(<AvatarImage canonicalSrc={CANONICAL} label="目前使用者：shuri" initial="S" color="user" />);
    const host = container.querySelector('.capsule-avatar');
    expect(host?.getAttribute('role')).toBe('img');
    expect(host?.getAttribute('aria-label')).toBe('目前使用者：shuri');
  });
});
