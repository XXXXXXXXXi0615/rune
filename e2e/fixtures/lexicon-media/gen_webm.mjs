// Local real-WebM fixture generator using the repo's installed Playwright chromium.
// Run from the repo root so module resolution finds playwright:
//   node gen_webm.mjs <outPath> [durationSeconds]
// Renders a 640x360 canvas animation (moving shape + burned-in elapsed clock +
// progress bar) captured via canvas.captureStream(25) + MediaRecorder.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

// Resolve playwright from the repo's node_modules regardless of script location.
const require = createRequire('/Users/shidaoxiang/Desktop/noctivelle-app/package.json');
const { chromium } = require('playwright');

const outPath = process.argv[2];
const seconds = Number(process.argv[3] ?? 6);
if (!outPath) {
  console.error('usage: node gen_webm.mjs <outPath> [durationSeconds]');
  process.exit(2);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('about:blank');

const result = await page.evaluate(async (secs) => {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(25);
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  let mimeType = null;
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) { mimeType = c; break; }
  }
  if (!mimeType) return { error: 'no supported webm mimeType' };

  const chunks = [];
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_200_000 });
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { rec.onstop = res; });
  rec.start();

  const cues = [
    [0, 3, 'The tide rises slowly under a silver moon'],
    [3, 6, 'Rune keeps every new word in a quiet ledger'],
    [6, secs, 'A small light can change the whole night'],
  ];
  const start = performance.now();
  await new Promise((resolve) => {
    function frame(now) {
      const t = (now - start) / 1000;
      ctx.fillStyle = '#081726';
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = 'rgba(13,36,51,0.85)';
      ctx.fillRect(0, 0, 640, 180);
      // Moving tide line (proves frames advance).
      ctx.strokeStyle = '#73b8d1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= 640; x += 4) {
        const y = 90 + Math.sin(x / 60 + t * 1.6) * 22;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // Moving shape.
      ctx.fillStyle = '#dceff5';
      ctx.beginPath();
      ctx.arc(80 + ((t * 80) % 480), 150, 14, 0, Math.PI * 2);
      ctx.fill();
      const cue = cues.find(([a, b]) => t >= a && t < b) ?? cues[cues.length - 1];
      ctx.textAlign = 'center';
      ctx.fillStyle = '#dceff5';
      ctx.font = '26px Helvetica, Arial, sans-serif';
      ctx.fillText(cue[2], 320, 250);
      ctx.fillStyle = '#73b8d1';
      ctx.font = '20px Helvetica, Arial, sans-serif';
      const m = String(Math.floor(t / 60)).padStart(2, '0');
      const s = String(Math.floor(t % 60)).padStart(2, '0');
      ctx.fillText(`${m}:${s}`, 320, 320);
      // Progress bar.
      ctx.fillStyle = '#dceff5';
      ctx.fillRect(60, 40, Math.min(t / secs, 1) * 520, 4);
      if (t < secs) requestAnimationFrame(frame); else resolve();
    }
    requestAnimationFrame(frame);
  });
  rec.stop();
  await done;
  const blob = new Blob(chunks, { type: mimeType });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    bin += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return { mimeType, size: buf.length, base64: btoa(bin) };
}, seconds);

await browser.close();

if (result.error) {
  console.error('FAIL', result.error);
  process.exit(1);
}
writeFileSync(outPath, Buffer.from(result.base64, 'base64'));
console.log(`OK ${outPath} mimeType=${result.mimeType} bytes=${result.size}`);
