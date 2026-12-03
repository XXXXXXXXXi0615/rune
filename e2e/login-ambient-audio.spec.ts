import { prepareInteractiveApp } from './helpers/unlock';
import { test, expect } from '@playwright/test';
for (const width of [390,1440]) test(`login audio lifecycle ${width}`, async ({page},info)=>{
 await page.setViewportSize({width,height:900});
 await page.addInitScript(()=>{performance.setResourceTimingBufferSize(10000);localStorage.clear();sessionStorage.clear();const Native=window.Audio; (window as any).__media=[];window.Audio=class extends Native {constructor(){super();(window as any).__media.push(this);}play(){this.dispatchEvent(new Event('play'));return Promise.resolve();}pause(){this.dispatchEvent(new Event('pause'));}} as typeof Audio;});
 await page.goto('/login'); const control=page.locator('.rlg-audio-control');await expect(control).toBeVisible();await expect(control).toHaveAttribute('data-login-audio-state','idle');
 await control.getByRole('button').click();await expect(control).toHaveAttribute('data-login-audio-state','playing');
 expect(await page.evaluate(()=>(window as any).__media.find((a:HTMLAudioElement)=>a.src.includes('rune-login-ambient')).loop)).toBe(true);
 await control.getByRole('button').click();await expect(control).toHaveAttribute('data-login-audio-state','idle');
 await page.evaluate(async()=>{const {useMusicStore}=await import(performance.getEntriesByType('resource').map(e=>e.name).find(u=>u.includes('/src/store/musicStore.ts'))!);useMusicStore.getState()._syncPlaying(true);});
 await control.getByRole('button').click();await expect(control).toHaveAttribute('data-login-audio-state','idle');
 await page.evaluate(async()=>{const {useMusicStore}=await import(performance.getEntriesByType('resource').map(e=>e.name).find(u=>u.includes('/src/store/musicStore.ts'))!);useMusicStore.setState({isPlaying:false});});
 await control.getByRole('button').click();await expect(control).toHaveAttribute('data-login-audio-state','playing');
 await page.evaluate(async()=>{const {useVoiceStore}=await import(performance.getEntriesByType('resource').map(e=>e.name).find(u=>u.includes('/src/store/voiceStore.ts'))!);useVoiceStore.setState({isPlaying:true});});
 await expect(control).toHaveAttribute('data-login-audio-state','idle');
 await page.screenshot({path:info.outputPath(`login-${width}.png`),fullPage:true});
 await page.goto('/recovery');await expect(control).toHaveCount(0);
});
test('formal asset decodes with native audio',async({page})=>{
 await page.goto('/login');const result=await page.evaluate(()=>new Promise<{duration:number,error:string}>((resolve)=>{const a=new Audio('/audio/login/rune-login-ambient.mp3');a.onloadedmetadata=()=>{resolve({duration:a.duration,error:''});a.removeAttribute('src');a.load();};a.onerror=()=>resolve({duration:0,error:'decode/load failure'});a.preload='auto';}));expect(result.error).toBe('');expect(result.duration).toBeGreaterThan(190);
});
test('native user-initiated play and pause',async({page})=>{
 await page.goto('/login');const control=page.locator('.rlg-audio-control');await control.getByRole('button').click();await expect(control).toHaveAttribute('data-login-audio-state','playing');await control.getByRole('button').click();await expect(control).toHaveAttribute('data-login-audio-state','idle');
});
test('rejected play remains idle with honest error',async({page})=>{
 await page.addInitScript(()=>{HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException('denied','NotAllowedError'));});await page.goto('/login');const root=page.locator('.rlg-audio-control');await root.getByRole('button').click();await expect(root).toHaveAttribute('data-login-audio-state','idle');await expect(root.getByRole('status')).toContainText('瀏覽器未允許');
});
test('pending play cannot revive after pagehide or unmount',async({page})=>{
 await page.addInitScript(()=>{(window as any).__pauses=0;HTMLMediaElement.prototype.play=function(){(window as any).__ambient=this;return new Promise<void>(r=>(window as any).__finish=r);};HTMLMediaElement.prototype.pause=function(){(window as any).__pauses++;};});await page.goto('/login');const root=page.locator('.rlg-audio-control');await root.getByRole('button').click();await expect(root).toHaveAttribute('data-login-audio-state','loading');await root.getByRole('button').click();await expect(root).toHaveAttribute('data-login-audio-state','idle');await page.evaluate(()=>(window as any).__finish());await expect(root).toHaveAttribute('data-login-audio-state','idle');
 await root.getByRole('button').click();await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await expect(root).toHaveAttribute('data-login-audio-state','idle');await page.evaluate(()=>(window as any).__finish());await expect(root).toHaveAttribute('data-login-audio-state','idle');expect(await page.evaluate(()=>(window as any).__pauses)).toBeGreaterThan(0);
});
for(const width of [320,375,430])test(`layout light dark scaled ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:844});await page.goto('/login');await prepareInteractiveApp(page);for(const theme of ['light','dark']){await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.style.setProperty('--font-scale','1.25');},theme);const b=page.locator('.rlg-audio-control button');await expect(b).toBeInViewport();const box=await b.boundingBox();expect(box!.width).toBeGreaterThanOrEqual(44);await b.focus();await expect(b).toBeFocused();await page.screenshot({path:info.outputPath(`login-${width}-${theme}.png`),fullPage:true});}
});
