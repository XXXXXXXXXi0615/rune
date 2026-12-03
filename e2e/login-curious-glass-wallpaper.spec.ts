import {completeEntryChallenge} from './helpers/entryChallenge';
import {test,expect} from '@playwright/test';
import {prepareInteractiveApp} from './helpers/unlock';
for(const width of [320,375,390,430,768,899,900,901,1440,1920])test(`wallpaper geometry ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:width===1920?1080:900});
 await page.addInitScript(()=>{localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:true,username:'fixture',passwordHash:'7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d',isUnlocked:false,accessString:'synthetic',onboardingComplete:true,legacyOnboarded:false}},version:2}));});
 await page.goto('/login');await prepareInteractiveApp(page);const root=page.locator('.rune-login-gate');const desktop=width>=900;
 await expect(root).toHaveClass(/has-curious-wallpaper/);await expect(page.getByTestId('rune-login-portrait')).toHaveCount(0);await expect(page.locator('.rlg-atmosphere')).toHaveCount(0);expect(await page.locator('.rlg-curious-wallpaper img').first().evaluate((n:HTMLImageElement)=>n.complete&&n.naturalWidth===1672)).toBe(true);

 for(const theme of ['light','dark'])for(const scale of [.85,1,1.25]){
 await page.evaluate(({theme,scale})=>{document.documentElement.dataset.theme=theme;document.documentElement.style.setProperty('--font-scale',String(scale));},{theme,scale});
 await expect(page.locator('#rune-access-input')).toBeVisible();await expect(page.getByTestId('rune-login-recovery-link')).toBeVisible();
 const overflow=await root.evaluate(n=>n.scrollWidth-n.clientWidth);await info.attach(`${theme}-${scale}-overflow`,{body:JSON.stringify({overflow}),contentType:'application/json'});expect(overflow).toBeLessThanOrEqual(1);const panel=await page.locator('.rlg-panel').boundingBox();expect(panel!.x).toBeGreaterThanOrEqual(0);expect(panel!.x+panel!.width).toBeLessThanOrEqual(width+1);
 if(scale===1)await page.screenshot({path:info.outputPath(`${width}-${theme}.png`),fullPage:true});
 }
 const input=page.locator('#rune-access-input');await input.fill('synthetic-invalid');await page.locator('.rlg-access-visibility').click();await expect(input).toHaveAttribute('type','text');
 if(width>=1000){await expect(page.locator('.rlg-drag-handle')).toHaveCount(0);const panel=page.locator('.rlg-panel');const before=await panel.boundingBox();await page.mouse.move(before!.x+before!.width/2,before!.y+12);await page.mouse.down();await page.mouse.move(before!.x+before!.width/2-80,before!.y+80,{steps:6});await page.mouse.up();const after=await panel.boundingBox();expect(Math.abs(after!.x-before!.x)).toBeLessThan(1);expect(Math.abs(after!.y-before!.y)).toBeLessThan(1);await page.setViewportSize({width:390,height:844});await expect(page.locator('.rlg-curious-wallpaper img').first()).toBeVisible();}
});
test('missing wallpaper leaves usable form',async({page})=>{await page.setViewportSize({width:1440,height:900});await page.route('**/rune-login-curious-glass-desktop-v1.png',r=>r.abort());await page.goto('/login');await prepareInteractiveApp(page);await expect(page.locator('.rlg-panel')).toBeVisible();await expect(page.locator('.rlg-curious-wallpaper')).toHaveCSS('background-color','rgb(7, 17, 33)');await expect(page.locator('.rlg-cta')).toBeEnabled();});
test('navigation preserves the wallpaper and business bytes',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.addInitScript(()=>{localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:true,username:'fixture',passwordHash:'7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d',isUnlocked:false,accessString:'synthetic',onboardingComplete:true,legacyOnboarded:false}},version:2}));});await page.goto('/login');await prepareInteractiveApp(page);
 const before=await page.evaluate(()=>({keys:Object.keys(localStorage).sort(),pet:localStorage.getItem('lunartide-companion-pet-v1')}));
 const backdrop=page.locator('.rlg-curious-wallpaper');const rect=await backdrop.boundingBox();await expect(backdrop).toHaveCSS('pointer-events','none');
 const panel=page.locator('.rlg-panel');const original=await panel.boundingBox();await page.mouse.move(original!.x+original!.width/2,original!.y+12);await page.mouse.down();await page.mouse.move(original!.x+original!.width/2-90,original!.y+90,{steps:6});await page.mouse.up();
 expect(Math.abs((await panel.boundingBox())!.x-original!.x)).toBeLessThan(1);expect(Math.abs((await panel.boundingBox())!.y-original!.y)).toBeLessThan(1);
 await expect(page.locator('.rlg-drag-handle')).toHaveCount(0);
 const moved=await backdrop.boundingBox();for(const key of ['x','y','width','height'] as const)expect(Math.abs(moved![key]-rect![key])).toBeLessThan(.1);
 await expect(page.locator('.rlg-audio-control button')).toBeInViewport();await expect(page.getByTestId('login-pet-trigger')).toBeInViewport();
 await page.locator('#rune-access-input').fill('not-the-fixture-credential');await page.locator('.rlg-form .rlg-cta').click();await completeEntryChallenge(page);await expect(page.locator('.rune-login-gate')).toHaveAttribute('data-rune-gate-state','returning_invalid');
 await page.getByTestId('guest-lounge-trigger').click();await expect(page.getByTestId('login-message-board')).toBeVisible();await page.getByRole('button',{name:'關閉留言板'}).click();
 await page.getByTestId('rune-login-recovery-link').click();await expect(page).toHaveURL(/\/recovery$/);
 const after=await page.evaluate(()=>({keys:Object.keys(localStorage).sort(),pet:localStorage.getItem('lunartide-companion-pet-v1')}));expect(after).toEqual(before);
});
for(const size of [{width:390,height:500},{width:844,height:390}])test(`short viewport ${size.width}x${size.height}`,async({page},info)=>{
 await page.setViewportSize(size);await page.goto('/login');await prepareInteractiveApp(page);await expect(page.locator('.rlg-curious-wallpaper img').first()).toBeVisible();await expect(page.getByTestId('rune-login-portrait')).toHaveCount(0);const create=page.getByTestId('rune-create');await create.scrollIntoViewIfNeeded();await expect(create).toBeInViewport();await page.getByTestId('login-pet-trigger').focus();await expect(page.getByTestId('login-pet-trigger')).toBeFocused();await page.screenshot({path:info.outputPath('short.png'),fullPage:true});
});

for(const size of [{width:320,height:844},{width:375,height:844},{width:390,height:844},{width:430,height:932},{width:390,height:500}])test(`P2A avoidance ${size.width}x${size.height}`,async({page},info)=>{
 await page.setViewportSize(size);await page.emulateMedia({reducedMotion:'reduce'});await page.addInitScript(()=>{localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:true,username:'fixture',passwordHash:'7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d',isUnlocked:false,accessString:'synthetic',onboardingComplete:true,legacyOnboarded:false}},version:2}));});await page.goto('/login');await prepareInteractiveApp(page);
 // CSS pixel typography does not inherit --font-scale. Explicitly stress actual
 // rendered text sizes in the isolated document without modifying product CSS.
 await page.evaluate(()=>{document.querySelectorAll<HTMLElement>('.rlg-panel,.rlg-panel *').forEach(n=>n.dataset.p2aFont=getComputedStyle(n).fontSize);});
 for(const theme of ['light','dark'])for(const scale of [.85,1,1.25]){
  await page.evaluate(({theme,scale})=>{document.documentElement.dataset.theme=theme;document.querySelectorAll<HTMLElement>('[data-p2a-font]').forEach(n=>n.style.setProperty('font-size',`${parseFloat(n.dataset.p2aFont!)*scale}px`,'important'));},{theme,scale});
  const control=page.locator('.rlg-audio-control');await expect(control).toHaveCSS('position','fixed');const panel=page.locator('.rlg-panel');
  const check=async(enforceOverlap=true)=>{const m=await page.evaluate(()=>{const a=document.querySelector('.rlg-panel')!.getBoundingClientRect(),b=document.querySelector('.rlg-audio-control')!.getBoundingClientRect();return{overlap:Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)),overflow:document.documentElement.scrollWidth-innerWidth,font:getComputedStyle(document.querySelector('#rune-access-input')!).fontSize};});if(enforceOverlap)expect(m.overlap).toBe(0);expect(m.overflow).toBeLessThanOrEqual(1);return m;};
  await page.evaluate(()=>{window.scrollTo(0,0);document.querySelector<HTMLElement>('.rune-login-gate')?.scrollTo(0,0);document.querySelector<HTMLElement>('.app-main')?.scrollTo(0,0);});await page.waitForTimeout(80);const metrics=await check();await panel.scrollIntoViewIfNeeded();await check(false);
  const audio=control.getByRole('button');await audio.scrollIntoViewIfNeeded();await expect(audio).toBeInViewport();await audio.focus();await expect(audio).toBeFocused();const box=await audio.boundingBox();expect(box!.height).toBeGreaterThanOrEqual(44);expect(await audio.evaluate(n=>{const r=n.getBoundingClientRect();return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
  for(const target of [page.locator('#rune-access-input'),page.getByTestId('rune-login-recovery-link'),page.getByTestId('guest-lounge-trigger')]){await target.scrollIntoViewIfNeeded();await expect(target).toBeInViewport();}
  await info.attach(`${theme}-${scale}`,{body:JSON.stringify(metrics),contentType:'application/json'});
  if(scale===1){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:info.outputPath(`${size.width}x${size.height}-${theme}.png`),fullPage:true});}
 }
 // Synthetic safe-area stress: additive 34px reserve and audio inset, not a real iPhone env().
 await page.addStyleTag({content:'.has-curious-wallpaper .rlg-composition{padding-bottom:138px!important}.rlg-audio-control{bottom:34px!important;left:20px!important}'});const reserve=await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('.rlg-composition')!).paddingBottom));expect(reserve).toBeGreaterThanOrEqual(138);await page.locator('.rlg-audio-control button').scrollIntoViewIfNeeded();await expect(page.locator('.rlg-audio-control button')).toBeInViewport();
});
