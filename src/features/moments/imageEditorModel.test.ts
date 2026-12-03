import { describe, expect, it } from 'vitest';
import {
  clampTransform,
  createImageEditorDocument,
  outputSize,
  splitEditorLayers,
  stickerPreviewSize,
  stickerRenderSize,
  textFontSize,
  textStrokeWidth,
  type ImageEditorLayer,
} from './imageEditorModel';

describe('Moments image editor document', () => {
  it('starts as a non-destructive original crop with no layers', () => {
    expect(createImageEditorDocument()).toEqual({
      version: 1,
      crop: { aspect: 'original', x: 50, y: 50, zoom: 1 },
      layers: [],
    });
  });

  it('derives bounded output sizes for every supported crop ratio', () => {
    const image = { naturalWidth: 2400, naturalHeight: 1600 } as HTMLImageElement;
    expect(outputSize(image, 'original')).toEqual({ width: 1800, height: 1200 });
    expect(outputSize(image, '1:1')).toEqual({ width: 1800, height: 1800 });
    expect(outputSize(image, '4:5')).toEqual({ width: 1280, height: 1600 });
  });

  it('keeps movable layers reachable without erasing rotation', () => {
    expect(clampTransform({ x: -1, y: 2, scale: 10, rotation: -32 })).toEqual({
      x: 0.03,
      y: 0.97,
      scale: 4,
      rotation: -32,
    });
  });

  it('bakes brush and mosaic before floating objects so a mosaic never eats a sticker', () => {
    const layers: ImageEditorLayer[] = [
      { id: 'text', kind: 'text', text: 'RUNE', color: '#fff', size: 8, align: 'center', strokeColor: '#000', strokeWidth: 1, background: '#fff', backgroundAlpha: 0, transform: { x: .5, y: .5, scale: 1, rotation: 0 } },
      { id: 'brush', kind: 'brush', color: '#fff', size: 2, points: [{ x: .1, y: .1 }] },
      { id: 'sticker', kind: 'sticker', sticker: 'star', transform: { x: .4, y: .4, scale: 1, rotation: 0 } },
      { id: 'mosaic', kind: 'mosaic', size: 8, strength: 16, points: [{ x: .2, y: .2 }, { x: .3, y: .3 }] },
    ];
    const { surface, objects } = splitEditorLayers(layers);
    expect(surface.map(layer => layer.id)).toEqual(['brush', 'mosaic']);
    expect(objects.map(layer => layer.id)).toEqual(['text', 'sticker']);
    expect(splitEditorLayers([])).toEqual({ surface: [], objects: [] });
  });

  it('derives preview sizes from the same stage side the canvas uses', () => {
    // 390px phone and 760px desktop must keep the same composition.
    expect(textFontSize(8, 390)).toBeCloseTo(31.2, 2);
    expect(textFontSize(8, 614)).toBeCloseTo(49.12, 2);
    expect(textStrokeWidth(1.5, 390)).toBeCloseTo(2.659, 3);
    expect(stickerRenderSize(390) * .9).toBeCloseTo(stickerPreviewSize(390), 6);
    expect(stickerPreviewSize(390) / 390).toBeCloseTo(stickerPreviewSize(760) / 760, 6);
  });
});
