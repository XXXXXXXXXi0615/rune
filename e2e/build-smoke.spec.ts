import { expect, test } from '@playwright/test';

const PREVIEW = 'http://127.0.0.1:4173';

test.describe('Production Build Smoke', () => {

  test('1 /focus loads with build marker', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    // Seed data before page load for /focus
    await page.addInitScript(() => {
      const today = (()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})();
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id:'v1', date:today, startTime: Date.now()-1e5, endTime:Date.now(), actualFocusMinutes:30, plannedFocusMinutes:30, plannedRounds:1, roundsCompleted:1, interruptions:0, status:'completed', task:'Build smoke voyage' }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide-focus-career-v1');
      localStorage.removeItem('lunartide-discipline-alerts-v1');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state:{ dailyTargetMl:2000, totalMlToday:500, activeDate:today, logs:[], lastDrinkAt:null }, version:1 }));
    });
    await page.goto(PREVIEW + '/focus');
    await page.waitForTimeout(4000);

    const build = await page.locator('[data-build-id]').getAttribute('data-build-id');
    expect(build).toBe('phase-1.1b-final');
  });

  test('2 Recent Voyages no zero-minute', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      const today = (()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})();
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [
        { id:'v1', date:today, startTime: Date.now()-1e5, endTime:Date.now(), actualFocusMinutes:30, plannedFocusMinutes:30, plannedRounds:1, roundsCompleted:1, interruptions:0, status:'completed', task:'Valid focus' },
        { id:'z1', date:today, startTime: Date.now()-1, endTime:Date.now(), actualFocusMinutes:0, plannedFocusMinutes:25, plannedRounds:1, roundsCompleted:0, interruptions:1, status:'completed', task:'Zero voyage' },
      ];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide-focus-career-v1');
      localStorage.removeItem('lunartide-discipline-alerts-v1');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state:{ dailyTargetMl:2000, totalMlToday:500, activeDate:today, logs:[], lastDrinkAt:null }, version:1 }));
    });
    await page.goto(PREVIEW + '/focus');
    await page.waitForTimeout(4000);

    const text = await page.locator('.discipline-voyages').textContent() ?? '';
    expect(text).not.toContain('Zero voyage');
    expect(text).toContain('Valid focus');
  });

  test('3 hydration alert badge = 1', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      const today = (()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})();
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id:'v1', date:today, startTime:Date.now()-1e5, endTime:Date.now(), actualFocusMinutes:30, plannedFocusMinutes:30, plannedRounds:1, roundsCompleted:1, interruptions:0, status:'completed', task:'Valid' }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide-focus-career-v1');
      localStorage.removeItem('lunartide-discipline-alerts-v1');
      // Seed legacy + new alerts
      localStorage.setItem('lunartide-discipline-alerts-v1', JSON.stringify({ state:{ alerts:[
        { id:'old', ruleKey:`hydration:${today}:0.25`, title:'今日潮位偏低', message:'Old', severity:'info', source:'hydration', copySource:'rule_engine', createdAt: Date.now()-1e5, acknowledgedAt:null, resolvedAt:null },
        { id:'old2', ruleKey:`hydration:${today}:0.5`, title:'今日潮位偏低', message:'Old2', severity:'info', source:'hydration', copySource:'rule_engine', createdAt: Date.now()-5e4, acknowledgedAt:null, resolvedAt:null },
        { id:'new', ruleKey:`hydration-low:${today}`, title:'今日潮位偏低', message:'New', severity:'info', source:'hydration', copySource:'rule_engine', createdAt: Date.now()-1e4, acknowledgedAt:null, resolvedAt:null },
      ] }, version:2 }));
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state:{ dailyTargetMl:2000, totalMlToday:100, activeDate:today, logs:[], lastDrinkAt:null }, version:1 }));
    });
    await page.goto(PREVIEW + '/focus');
    await page.waitForTimeout(4000);

    const badge = Number(await page.locator('.discipline-card--alerts').getAttribute('data-badge-count') ?? '99');
    expect(badge).toBeLessThanOrEqual(1);
  });

  test('4 TIDEBOUND card not present', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      const today = (()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})();
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id:'v1', date:today, startTime:Date.now()-1e5, endTime:Date.now(), actualFocusMinutes:30, plannedFocusMinutes:30, plannedRounds:1, roundsCompleted:1, interruptions:0, status:'completed', task:'Valid' }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide-focus-career-v1');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state:{ dailyTargetMl:2000, totalMlToday:500, activeDate:today, logs:[], lastDrinkAt:null }, version:1 }));
    });
    await page.goto(PREVIEW + '/focus');
    await page.waitForTimeout(4000);

    const hero = page.locator('.discipline-console__hero');
    const heroText = await hero.textContent() ?? '';
    expect(heroText).not.toContain('待命');
  });

  test('5 console.error = 0 on prod build', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      const today = (()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})();
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id:'v1', date:today, startTime:Date.now()-1e5, endTime:Date.now(), actualFocusMinutes:30, plannedFocusMinutes:30, plannedRounds:1, roundsCompleted:1, interruptions:0, status:'completed', task:'Valid' }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide-focus-career-v1');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state:{ dailyTargetMl:2000, totalMlToday:500, activeDate:today, logs:[], lastDrinkAt:null }, version:1 }));
    });
    await page.goto(PREVIEW + '/focus');
    await page.waitForTimeout(3000);
    expect(errors).toEqual([]);
  });

  test('6 pageerror = 0 on prod build', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      const today = (()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})();
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id:'v1', date:today, startTime:Date.now()-1e5, endTime:Date.now(), actualFocusMinutes:30, plannedFocusMinutes:30, plannedRounds:1, roundsCompleted:1, interruptions:0, status:'completed', task:'Valid' }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide-focus-career-v1');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state:{ dailyTargetMl:2000, totalMlToday:500, activeDate:today, logs:[], lastDrinkAt:null }, version:1 }));
    });
    await page.goto(PREVIEW + '/focus');
    await page.waitForTimeout(3000);
    expect(pageErrors).toEqual([]);
  });
});
