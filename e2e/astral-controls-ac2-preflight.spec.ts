import { expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';

test('canonical concurrent user and agent likes preserve both committed actors',async({page},info)=>{
 await seedHeader(page);await openHeader(page);
 const trace=await page.evaluate(async()=>{
  const {useMomentsStore}=await import('/src/features/moments/store.ts');
  const {loadMoments}=await import('/src/features/moments/repository.ts');
  const store=useMomentsStore;
  const id=await store.getState().publishPost({text:'AC2 isolated concurrency fixture',media:[],visibility:'everyone'});
  const before=store.getState().posts.find(p=>p.id===id)!.likedBy;
  const events:any[]=[];
  const user=store.getState().toggleLike(id).then(()=>events.push({operation:'user',resolved:true,likedBy:[...store.getState().posts.find(p=>p.id===id)!.likedBy]}));
  const agent=store.getState().setLike(id,true,'agent:current').then(()=>events.push({operation:'agent',resolved:true,likedBy:[...store.getState().posts.find(p=>p.id===id)!.likedBy]}));
  await Promise.all([user,agent]);
  const current=[...store.getState().posts.find(p=>p.id===id)!.likedBy];
  const persisted=(await loadMoments()).posts.find(p=>p.id===id)!.likedBy;
  return {id,before,events,current,persisted,expectedActors:['user:self','agent:current']};
 });
 expect(trace.before).toEqual([]);expect(trace.events).toHaveLength(2);expect(trace.current).toHaveLength(2);expect(trace.current).toEqual(expect.arrayContaining(trace.expectedActors));expect(trace.persisted).toHaveLength(2);expect(trace.current).toEqual(trace.persisted);
 await page.goto('/chat/moments');await expect(page.getByText('AC2 isolated concurrency fixture',{exact:true})).toBeVisible();
 await mkdir('docs/reports/evidence/astral-controls-ac21',{recursive:true});await writeFile(`docs/reports/evidence/astral-controls-ac21/${info.project.name}-canonical-concurrency.json`,JSON.stringify(trace,null,2));await page.screenshot({path:`docs/reports/evidence/astral-controls-ac21/${info.project.name}-existing-feed.png`});
});
