import { test } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const names = ['哈欠连天','超大伸懒腰','照镜子','原地专心玩魔方','荡秋千','撸猫','吃西瓜','涮火锅','吃冰淇淋融化','小提琴演奏','轻快摇摆舞','扑克魔术','写代码','原地小憩沉眠'];

test('gallery posters + durations', async ({ page }) => {
  await page.goto('/login');
  const out = await page.evaluate(async (list) => {
    const result: Record<string, { duration: number; poster: string }> = {};
    for (const name of list) {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.src = `/prototypes/login-pet-gallery/webm/${encodeURIComponent(name)}.webm`;
      v.style.cssText = 'position:fixed;left:-9999px;width:320px';
      document.body.appendChild(v);
      await new Promise<void>((resolve) => {
        if (v.readyState >= 2) return resolve();
        v.addEventListener('loadeddata', () => resolve(), { once: true });
        setTimeout(resolve, 5000);
      });
      v.currentTime = Math.min(1.2, Math.max(0.2, (v.duration || 10) * 0.15));
      await new Promise<void>((resolve) => {
        v.addEventListener('seeked', () => resolve(), { once: true });
        setTimeout(resolve, 700);
      });
      const c = document.createElement('canvas');
      c.width = 320; c.height = 180;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, 320, 180);
      ctx.drawImage(v, 0, 0, 320, 180);
      const frame = ctx.getImageData(0, 0, 320, 180);
      for (let i = 3; i < frame.data.length; i += 4) if (frame.data[i] < 8) frame.data[i] = 0;
      ctx.putImageData(frame, 0, 0);
      result[name] = { duration: Number((v.duration || 0).toFixed(3)), poster: c.toDataURL('image/png') };
      v.remove();
    }
    return result;
  }, names);
  for (const [name, data] of Object.entries(out)) {
    writeFileSync(`public/prototypes/login-pet-gallery/poster/${name}.png`, Buffer.from(data.poster.split(',')[1], 'base64'));
    console.log('CLIP ' + name + ' ' + data.duration);
  }
  writeFileSync('/tmp/gallery-durations.json', JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.duration])), null, 2));
});
