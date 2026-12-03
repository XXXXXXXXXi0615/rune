import { describe, expect, it } from 'vitest';
import {
  ANNOTATION_OPACITIES,
  containedRect,
  ANNOTATION_SIZES,
  drawStroke,
  strokeBounds,
  toFramePoint,
  type AnnotationStroke,
} from './annotation';

interface RecordedCall {
  readonly name: string;
  readonly args: readonly number[];
}

function stubContext() {
  const calls: RecordedCall[] = [];
  const record = (name: string) => (...args: number[]) => { calls.push({ name, args }); };
  const context = {
    globalAlpha: 1,
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    lineJoin: '',
    save: record('save'),
    restore: record('restore'),
    beginPath: record('beginPath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    stroke: record('stroke'),
    strokeRect: record('strokeRect'),
  } as unknown as CanvasRenderingContext2D;
  return { context, calls };
}

const stroke = (tool: AnnotationStroke['tool'], points: AnnotationStroke['points']): AnnotationStroke => ({
  tool,
  color: '#ffd166',
  size: ANNOTATION_SIZES[1],
  opacity: ANNOTATION_OPACITIES[0],
  points,
});

describe('toFramePoint', () => {
  const rect = { left: 100, top: 50, width: 320, height: 180 };

  it('converts a CSS-scaled pointer position into native frame pixels', () => {
    expect(toFramePoint({ clientX: 260, clientY: 140 }, rect, 640, 360)).toEqual({ x: 320, y: 180 });
    expect(toFramePoint({ clientX: 100, clientY: 50 }, rect, 640, 360)).toEqual({ x: 0, y: 0 });
    expect(toFramePoint({ clientX: 420, clientY: 230 }, rect, 640, 360)).toEqual({ x: 640, y: 360 });
  });

  it('clamps pointers outside the frame instead of drawing off-canvas', () => {
    expect(toFramePoint({ clientX: 900, clientY: 900 }, rect, 640, 360)).toEqual({ x: 640, y: 360 });
    expect(toFramePoint({ clientX: 0, clientY: 0 }, rect, 640, 360)).toEqual({ x: 0, y: 0 });
  });

  it('never produces NaN when the element has no measured box', () => {
    expect(toFramePoint({ clientX: 10, clientY: 10 }, { left: 0, top: 0, width: 0, height: 0 }, 640, 360)).toEqual({ x: 0, y: 0 });
  });
});

describe('containedRect', () => {
  it('is a no-op when the element already matches the frame aspect ratio', () => {
    expect(containedRect({ left: 25, top: 176, width: 340, height: 191.25 }, 640, 360))
      .toEqual({ left: 25, top: 176, width: 340, height: 191.25 });
  });

  it('letterboxes inside a taller box so ink stays aligned with the picture', () => {
    const rect = containedRect({ left: 0, top: 0, width: 400, height: 400 }, 640, 360);
    expect(rect.width).toBeCloseTo(400, 5);
    expect(rect.height).toBeCloseTo(225, 5);
    expect(rect.top).toBeCloseTo(87.5, 5);
    expect(rect.left).toBeCloseTo(0, 5);
  });

  it('letterboxes inside a wider box', () => {
    const rect = containedRect({ left: 10, top: 20, width: 640, height: 200 }, 640, 360);
    expect(rect.width).toBeCloseTo(355.56, 1);
    expect(rect.height).toBeCloseTo(200, 5);
    expect(rect.left).toBeCloseTo(152.2, 0);
  });
});

describe('strokeBounds', () => {
  it('covers every point of a stroke', () => {
    expect(strokeBounds(stroke('highlighter', [{ x: 10, y: 40 }, { x: 90, y: 5 }, { x: 50, y: 80 }]))).toEqual({ left: 10, top: 5, right: 90, bottom: 80 });
  });

  it('reports null for a stroke with no points', () => {
    expect(strokeBounds(stroke('line', []))).toBeNull();
  });
});

describe('drawStroke', () => {
  it('applies the stroke style and restores the context', () => {
    const { context, calls } = stubContext();
    drawStroke(context, stroke('highlighter', [{ x: 0, y: 0 }, { x: 20, y: 30 }]));
    expect(calls[0]?.name).toBe('save');
    expect(calls[calls.length - 1]?.name).toBe('restore');
    expect(context.globalAlpha).toBe(ANNOTATION_OPACITIES[0]);
    expect(context.lineWidth).toBe(ANNOTATION_SIZES[1]);
    expect(context.strokeStyle).toBe('#ffd166');
    expect(calls.filter(call => call.name === 'lineTo')).toHaveLength(1);
  });

  it('draws a rectangle from the anchor to the opposite corner, whichever way it was dragged', () => {
    const { context, calls } = stubContext();
    drawStroke(context, stroke('rect', [{ x: 300, y: 200 }, { x: 120, y: 60 }]));
    const rect = calls.find(call => call.name === 'strokeRect');
    expect(rect?.args).toEqual([120, 60, 180, 140]);
    expect(rect?.args.every(value => value >= 0)).toBe(true);
  });

  it('draws a straight line between the first and last point only', () => {
    const { context, calls } = stubContext();
    drawStroke(context, stroke('line', [{ x: 5, y: 6 }, { x: 40, y: 50 }, { x: 90, y: 10 }]));
    expect(calls.filter(call => call.name === 'moveTo')).toEqual([{ name: 'moveTo', args: [5, 6] }]);
    expect(calls.filter(call => call.name === 'lineTo')).toEqual([{ name: 'lineTo', args: [90, 10] }]);
  });

  it('skips an empty stroke', () => {
    const { context, calls } = stubContext();
    drawStroke(context, stroke('highlighter', []));
    expect(calls).toEqual([]);
  });
});
