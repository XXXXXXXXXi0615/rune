/**
 * Receipt PNG renderer.
 *
 * The receipt is drawn twice from ONE model: the DOM card for on-screen
 * preview and this canvas painter for export. Both consume `ReceiptModel`.
 *
 * Why canvas instead of html-to-image:
 * - no new dependency
 * - no <foreignObject> support differences between Chromium and WebKit
 * - no webfont inlining; system CJK fonts work in `fillText` on both engines
 *
 * Sizing is a single pass: `paint()` runs once in measurement mode to learn the
 * final cursor, then the canvas is sized and painted for real. The drawing code
 * is identical in both passes, so the image can never clip its own footer.
 */

import { formatNumber, type ReceiptModel } from './quickRecord';

const PAPER = '#fdfaf3';
const INK = '#2b251d';
const INK_2 = '#6b6153';
const RULE = '#d8cebc';
const FONT = '"PingFang TC","Noto Sans TC","Hiragino Sans CNS","Microsoft JhengHei",system-ui,sans-serif';

const WIDTH = 360;
const PAD = 22;
const SCALE = 2;
const INNER = WIDTH - PAD * 2;
const DISCLAIMER = '這是你在 Rune 的私人紀錄，不是商家開立的正式交易憑證，不能用於報帳或退換貨。';

function font(size: number, weight = 400): string {
  return `${weight} ${size}px ${FONT}`;
}

function wrap(text: string, maxWidth: number, ctx: CanvasRenderingContext2D): string[] {
  const lines: string[] = [];
  let current = '';
  for (const char of [...text]) {
    const next = current + char;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = char;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function dateParts(iso: string): { date: string; time: string } {
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime())) return { date: iso.slice(0, 10), time: '' };
  return {
    date: `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`,
    time: `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`,
  };
}

/** paints top→bottom and returns the total canvas height */
function paint(model: ReceiptModel, ctx: CanvasRenderingContext2D, draw: boolean): number {
  const text = (value: string, x: number, y: number, options: { size?: number; weight?: number; color?: string; align?: CanvasTextAlign } = {}) => {
    const size = options.size ?? 12;
    const weight = options.weight ?? 400;
    ctx.font = font(size, weight);
    if (!draw) return;
    const previousAlign = ctx.textAlign;
    ctx.textAlign = options.align ?? 'left';
    ctx.fillStyle = options.color ?? INK;
    ctx.fillText(value, x, y);
    ctx.textAlign = previousAlign;
  };

  const rule = (y: number) => {
    if (!draw) return;
    ctx.save();
    ctx.strokeStyle = RULE;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(PAD, y + 0.5);
    ctx.lineTo(WIDTH - PAD, y + 0.5);
    ctx.stroke();
    ctx.restore();
  };

  const solidRule = (y: number) => {
    if (!draw) return;
    ctx.save();
    ctx.strokeStyle = RULE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, y + 0.5);
    ctx.lineTo(WIDTH - PAD, y + 0.5);
    ctx.stroke();
    ctx.restore();
  };

  /* header */
  let y = PAD + 17;
  ctx.font = font(17, 700);
  const headerLines = wrap(model.merchant, INNER - 84, ctx);
  for (const line of headerLines) {
    text(line, PAD, y, { size: 17, weight: 700 });
    y += 22;
  }

  /* private badge */
  ctx.font = font(9.5, 600);
  const badgeWidth = ctx.measureText('私人紀錄').width + 13;
  if (draw) {
    ctx.save();
    ctx.strokeStyle = RULE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(WIDTH - PAD - badgeWidth, PAD + 3, badgeWidth, 18, 9);
    else ctx.rect(WIDTH - PAD - badgeWidth, PAD + 3, badgeWidth, 18);
    ctx.stroke();
    ctx.restore();
  }
  text('私人紀錄', WIDTH - PAD - badgeWidth + 6.5, PAD + 16, { size: 9.5, weight: 600, color: INK_2 });

  /* meta */
  y += 7;
  const parts = dateParts(model.occurredAt);
  const metaRows = [`${parts.date}${parts.time ? ` ${parts.time}` : ''}`];
  if (model.paymentLabel) metaRows.push(model.paymentLabel);
  for (const row of metaRows) {
    text(row, PAD, y, { size: 10.5, color: INK_2 });
    y += 15;
  }

  y += 9;
  rule(y);
  y += 16;

  /* table head: the name owns the left, the amount owns the right. Quantity and
     unit price live on the line's second row, exactly like the DOM receipt. */
  text('品項', PAD, y, { size: 9.5, weight: 600, color: INK_2 });
  text('金額', WIDTH - PAD, y, { size: 9.5, weight: 600, color: INK_2, align: 'right' });
  y += 15;

  ctx.font = font(13);
  for (const line of model.lines) {
    const nameLines = wrap(line.name, INNER - 92, ctx);
    let cursor = y;
    for (const value of nameLines) {
      text(value, PAD, cursor, { size: 13 });
      cursor += 18;
    }
    text(formatNumber(line.amountMinor, model.currency), WIDTH - PAD, y, { size: 13, weight: 600, align: 'right' });
    text(`×${line.quantity} · 單價 ${formatNumber(line.unitMinor, model.currency)}`, PAD, cursor, { size: 10.5, color: INK_2 });
    y = cursor + 12;
  }

  y += 3;
  rule(y);
  y += 18;

  const row = (label: string, value: string) => {
    text(label, PAD, y, { size: 12, color: INK_2 });
    text(value, WIDTH - PAD, y, { size: 12, align: 'right' });
    y += 18;
  };
  row('小計', formatNumber(model.subtotalMinor, model.currency));
  if (model.discountMinor !== 0) {
    const sign = model.discountMinor > 0 ? '−' : '+';
    row(model.discountMinor > 0 ? '折扣' : '加價', `${sign}${formatNumber(Math.abs(model.discountMinor), model.currency)}`);
  }
  if (model.taxMinor !== 0) row('稅', formatNumber(model.taxMinor, model.currency));

  y += 2;
  solidRule(y);
  y += 20;
  const totalText = `${model.currency} ${formatNumber(model.totalMinor, model.currency)}`;
  let totalSize = 16;
  ctx.font = font(totalSize, 700);
  /* the total must never wrap or run off the paper — shrink instead */
  while (totalSize > 11 && ctx.measureText(totalText).width > INNER * 0.62) {
    totalSize -= 1;
    ctx.font = font(totalSize, 700);
  }
  text('總額', PAD, y, { size: 16, weight: 700 });
  text(totalText, WIDTH - PAD, y, { size: totalSize, weight: 700, align: 'right' });
  y += 22;

  /* the note is part of the paper: if it is on screen it must be in the PNG */
  if (model.note) {
    y += 4;
    ctx.font = font(11);
    for (const value of wrap(model.note, INNER, ctx)) {
      text(value, PAD, y, { size: 11, color: INK_2 });
      y += 15;
    }
  }

  y += 8;
  rule(y);
  y += 16;

  ctx.font = font(9.5);
  for (const value of wrap(DISCLAIMER, INNER, ctx)) {
    text(value, PAD, y, { size: 9.5, color: INK_2 });
    y += 13;
  }

  return y + PAD + 10;
}

export function renderReceiptCanvas(model: ReceiptModel): HTMLCanvasElement {
  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) throw new Error('CANVAS_UNAVAILABLE');
  const height = Math.ceil(paint(model, measureCtx, false));

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
  ctx.scale(SCALE, SCALE);

  /* paper with a scalloped bottom edge */
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  const tooth = 12;
  ctx.moveTo(0, 0);
  ctx.lineTo(WIDTH, 0);
  ctx.lineTo(WIDTH, height - 8);
  for (let x = WIDTH; x > 0; x -= tooth) {
    ctx.lineTo(x - tooth / 2, height);
    ctx.lineTo(x - tooth, height - 8);
  }
  ctx.closePath();
  ctx.fill();

  ctx.textBaseline = 'alphabetic';
  paint(model, ctx, true);
  return canvas;
}

export async function exportReceiptPng(model: ReceiptModel): Promise<Blob> {
  const canvas = renderReceiptCanvas(model);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG_ENCODE_FAILED'));
    }, 'image/png');
  });
}

export function receiptToText(model: ReceiptModel): string {
  const { date, time } = dateParts(model.occurredAt);
  const totals = [`總額  ${model.currency} ${formatNumber(model.totalMinor, model.currency)}`];
  if (model.discountMinor !== 0) {
    totals.unshift(`${model.discountMinor > 0 ? '折扣' : '加價'}  ${model.discountMinor > 0 ? '−' : '+'}${formatNumber(Math.abs(model.discountMinor), model.currency)}`);
  }
  if (model.taxMinor !== 0) totals.unshift(`稅  ${formatNumber(model.taxMinor, model.currency)}`);
  return [
    model.merchant,
    `${date}${time ? ` ${time}` : ''}${model.paymentLabel ? ` · ${model.paymentLabel}` : ''}`,
    '-----------------------------',
    ...model.lines.map((line) => `${line.name}\n  ×${line.quantity}  單價 ${formatNumber(line.unitMinor, model.currency)}  ${formatNumber(line.amountMinor, model.currency)}`),
    '-----------------------------',
    `小計  ${formatNumber(model.subtotalMinor, model.currency)}`,
    ...totals,
    '',
    ...(model.note ? [model.note, ''] : []),
    '這是你在 Rune 的私人紀錄，不是商家開立的正式交易憑證，沒有發票號碼。',
  ].join('\n');
}
