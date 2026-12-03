import { test } from '@playwright/test';

test('check DOM structure', async ({ page }) => {
  const seedData = {
    state: { auth: { authEnabled: true, username: 'U', passwordHash: '7a4d09cc57199ab3a559bb3203ea4ff733b713e098e731237c54f962a321eeae', isUnlocked: false }, settingsVersion: 2, journalSchemaVersion: 1, journalWorkspaceEntries: [{ id:'e1',kind:'diary',author:'user',title:'T',content:'C',tags:[],createdAt:new Date('2026-07-13T10:00:00').toISOString(),updatedAt:new Date('2026-07-13T10:00:00').toISOString(),attachments:[],favorite:false,pinned:false,archived:false,aiAccess:'private',lifecycle:'active',source:'manual',visibility:'normal' }], locations: [], forumMigrationVersion: 1, forumCleanupVersion: 1, theme:'dark',accentColor:'coral',themeConfig:{accent:'',backgroundPreset:'default',glassIntensity:'medium',radius:'soft',bubbleStyle:'glass',fontScale:'normal'},language:'zh-TW',userName:'U',avatarSize:44,bgOpacity:1,homeCustomCSS:'',profile:{displayName:'U',status:'',bio:'',avatarInitial:'U',avatarColor:'user'},water:{goalMl:2000,cupMl:200,todayMl:0,updatedDate:'2026-07-13',reminderOn:false,reminderInterval:60,dailyLogs:{}},healthRecords:[],mealEntries:[],dietReceipts:[],dietSettings:{settlementTime:'manual'},sleepReceipts:[],memoryEntries:[],diaryEntries:[],forumPosts:[],forumReplies:[],forumNotifications:[],chatContacts:[],conversations:[],activeConversationId:null,messages:[],music:{currentTrack:null,queue:[],shuffle:false,repeat:'off',volume:0.7},timer:null,focusSession:null,activityLogs:[],rewardConfig:{rules:[],entries:[],lastReset:''},petWidget:{visible:true,mood:'idle',moodImages:{},images:{}},bgBlur:0,dashboardLayout:{widgets:[]},hiddenWidgets:[],stickerPacks:[],customFonts:[],tideCheckIns:[],tidePointLedger:[],todos:[],todoTicketSequence:0,countdowns:[],customEvents:[] },
    version: 0,
  };
  
  await page.addInitScript((data) => {
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
  }, seedData);

  await page.goto('/diary');
  await page.waitForFunction(() => !document.querySelector('.auth-gate'), { timeout: 10000 });
  await page.waitForTimeout(3000);

  // Mine tab
  await page.locator('button', { hasText: '我的手记' }).click();
  await page.waitForTimeout(1000);

  // Dump ALL class names
  const classes = await page.evaluate(() => {
    const el = document.querySelector('.journal-workspace');
    if (!el) return 'NO_WORKSPACE';
    const allEls = el.querySelectorAll('*');
    const classNames = new Set<string>();
    allEls.forEach(e => e.className && typeof e.className === 'string' && e.className.split(/\s+/).forEach(c => classNames.add(c)));
    return [...classNames];
  });
  console.log('Classes found:', classes.slice(0, 50).join(', '));
  
  // Find card-like elements
  const cards = await page.evaluate(() => {
    const el = document.querySelector('.journal-workspace');
    if (!el) return [];
    // Look for items that contain entry data
    const children = el.querySelectorAll('[class*="card"], [class*="Card"], [class*="entry"], [class*="Entry"], [class*="item"], [class*="Item"]');
    return Array.from(children).slice(0, 10).map(c => c.className + ' text:' + (c.textContent?.slice(0, 30) || ''));
  });
  console.log('Card-like elements:', cards);

  // Check week groups
  const weeks = await page.evaluate(() => {
    const groups = document.querySelectorAll('.jw-week-group, [class*="week"], [class*="Week"]');
    return Array.from(groups).map(g => ({ className: g.className, text: g.textContent?.slice(0, 80) }));
  });
  console.log('Week groups:', JSON.stringify(weeks));
  
  // Find tag input
  const inputs = await page.evaluate(() => {
    const jw = document.querySelector('.journal-editor');
    if (!jw) return 'NO_EDITOR';
    return Array.from(jw.querySelectorAll('input, textarea')).map(i => ({ placeholder: (i as HTMLInputElement).placeholder, type: (i as HTMLInputElement).type, value: (i as HTMLInputElement).value }));
  });
  console.log('Editor inputs:', JSON.stringify(inputs));
});
