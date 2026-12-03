import { expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
test('gate focus preserves Rune frame and follows the visual keyboard viewport',async({page},info)=>{
 await page.setViewportSize({width:430,height:844});await seedHeader(page);
 await page.addInitScript(()=>{
  const trace:any[]=[];(window as any).__journalFocusTrace=trace;
  const original=HTMLElement.prototype.focus;
  HTMLElement.prototype.focus=function(options){const app=document.getElementById('app');const before=app?.getBoundingClientRect().toJSON();original.call(this,options);trace.push({id:this.id,testId:this.dataset.testid,before,after:app?.getBoundingClientRect().toJSON(),preventScroll:options?.preventScroll??false});};
 });
 await openHeader(page);await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();
 const before=await page.locator('#app').boundingBox();await page.getByRole('button',{name:'解鎖札記'}).click();await expect(page.getByLabel('Access Key',{exact:true})).toBeFocused();
 await mkdir('docs/reports/evidence/daily-journal-7g',{recursive:true});await writeFile(`docs/reports/evidence/daily-journal-7g/${process.env.JOURNAL7G_DIAG?'before':'after'}-${info.project.name}-focus-trace.json`,JSON.stringify(await page.evaluate(()=>(window as any).__journalFocusTrace),null,2));
 if(process.env.JOURNAL7G_DIAG)return;
 await expect.poll(()=>page.locator('#app').boundingBox()).toEqual(before);
 // Controlled VisualViewport contract: reduced visible height without resizing #app.
 await page.evaluate(()=>{const v=visualViewport!;Object.defineProperty(v,'height',{configurable:true,value:300});Object.defineProperty(v,'offsetTop',{configurable:true,value:120});v.dispatchEvent(new Event('resize'));});
 const gate=page.getByRole('dialog',{name:'私人札記',exact:true});const r=(await gate.boundingBox())!;expect(r.y).toBeGreaterThanOrEqual(132);expect(r.y+r.height).toBeLessThanOrEqual(408);expect(r.height).toBeLessThanOrEqual(276);
 expect(await gate.evaluate(e=>e.scrollHeight>e.clientHeight)).toBe(true);
 await gate.getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'解鎖札記'})).toBeFocused();
});
