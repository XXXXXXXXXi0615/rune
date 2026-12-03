import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RuneGlassSurface } from './RuneGlassSurface';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

it.each(['frost', 'moon', 'crystal'] as const)('renders the %s variant with one shared structure', (variant) => {
  act(() => root.render(<RuneGlassSurface variant={variant}>content</RuneGlassSurface>));
  const surface = host.querySelector<HTMLElement>('.rune-glass-surface')!;
  expect(surface.dataset.runeGlassVariant).toBe(variant);
  expect(surface.querySelectorAll('.rune-glass-surface__optics')).toHaveLength(1);
  expect(surface.querySelector('.rune-glass-surface__content')?.textContent).toBe('content');
});

it('forwards attributes, class names and refs without taking semantic ownership', () => {
  const ref = { current: null as HTMLDivElement | null };
  act(() => root.render(
    <RuneGlassSurface ref={ref} className="consumer" role="region" aria-label="Material preview">
      <button type="button">Keep native behavior</button>
    </RuneGlassSurface>,
  ));
  expect(ref.current).toBe(host.querySelector('.rune-glass-surface'));
  expect(ref.current?.classList.contains('consumer')).toBe(true);
  expect(ref.current?.getAttribute('role')).toBe('region');
  expect(ref.current?.getAttribute('aria-label')).toBe('Material preview');
  expect(host.querySelector('button')?.getAttribute('type')).toBe('button');
});

it('does not intercept child pointer or keyboard activation', () => {
  const activate = vi.fn();
  act(() => root.render(<RuneGlassSurface><button type="button" onClick={activate}>Action</button></RuneGlassSurface>));
  const button = host.querySelector('button')!;
  act(() => button.click());
  expect(activate).toHaveBeenCalledTimes(1);
  expect(host.querySelector('.rune-glass-surface__optics')?.getAttribute('aria-hidden')).toBe('true');
});

it('exposes an ownerless reduced-transparency presentation fallback', () => {
  act(() => root.render(<RuneGlassSurface reducedTransparency>Readable</RuneGlassSurface>));
  expect(host.querySelector('.rune-glass-surface')?.getAttribute('data-rune-glass-transparency')).toBe('reduced');
});

it('exposes the scrim safety contract without taking ownership', () => {
  act(() => root.render(<RuneGlassSurface scrim>Over media</RuneGlassSurface>));
  expect(host.querySelector('.rune-glass-surface')?.getAttribute('data-rune-glass-scrim')).toBe('on');

  act(() => root.render(<RuneGlassSurface>Over canvas</RuneGlassSurface>));
  expect(host.querySelector('.rune-glass-surface')?.hasAttribute('data-rune-glass-scrim')).toBe(false);
});

it('supports local safety while keeping boolean scrim backward compatible', () => {
  act(() => root.render(<RuneGlassSurface scrim="local">Layered chrome</RuneGlassSurface>));
  expect(host.querySelector('.rune-glass-surface')?.getAttribute('data-rune-glass-scrim')).toBe('local');

  act(() => root.render(<RuneGlassSurface scrim>Protected media</RuneGlassSurface>));
  expect(host.querySelector('.rune-glass-surface')?.getAttribute('data-rune-glass-scrim')).toBe('on');
});

it('keeps local variant overrides independent per instance', () => {
  act(() => root.render(
    <>
      <RuneGlassSurface variant="frost" data-testid="a">A</RuneGlassSurface>
      <RuneGlassSurface variant="crystal" data-testid="b">B</RuneGlassSurface>
    </>,
  ));
  expect(host.querySelector('[data-testid="a"]')?.getAttribute('data-rune-glass-variant')).toBe('frost');
  expect(host.querySelector('[data-testid="b"]')?.getAttribute('data-rune-glass-variant')).toBe('crystal');
});

it('defaults to the moon material when no variant is supplied', () => {
  act(() => root.render(<RuneGlassSurface>Default</RuneGlassSurface>));
  expect(host.querySelector('.rune-glass-surface')?.getAttribute('data-rune-glass-variant')).toBe('moon');
});

it('mounts without registering listeners, RAF, intervals or observers', () => {
  const windowAdd = vi.spyOn(window, 'addEventListener');
  const documentAdd = vi.spyOn(document, 'addEventListener');
  const raf = vi.spyOn(window, 'requestAnimationFrame');
  const interval = vi.spyOn(window, 'setInterval');

  act(() => root.render(<RuneGlassSurface variant="crystal">Static</RuneGlassSurface>));

  expect(windowAdd).not.toHaveBeenCalled();
  expect(documentAdd).not.toHaveBeenCalled();
  expect(raf).not.toHaveBeenCalled();
  expect(interval).not.toHaveBeenCalled();
});

it('leaves no document nodes after 50 mount and unmount cycles', () => {
  for (let index = 0; index < 50; index += 1) {
    act(() => root.render(<RuneGlassSurface variant="moon">{index}</RuneGlassSurface>));
    act(() => root.render(null));
  }
  expect(host.childElementCount).toBe(0);
  expect(document.querySelectorAll('.rune-glass-surface')).toHaveLength(0);
  expect(document.querySelectorAll('canvas, svg filter')).toHaveLength(0);
});

