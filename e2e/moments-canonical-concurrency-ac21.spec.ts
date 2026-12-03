import { expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
const cases=['two-actors','repeat-actor','repeat-toggle','like-unlike','like-comment','like-edit','like-delete','delete-before-like','delete-comment-like','delete-before-comment-edit','failed-write'] as const;
for(const scenario of cases)test(`${scenario}: serialized canonical state matches actual IndexedDB`,async({page},info)=>{
 await seedHeader(page);await openHeader(page);
 const result=await page.evaluate(async scenario=>{
  const {useMomentsStore:S}=await import('/src/features/moments/store.ts');const {loadMoments}=await import('/src/features/moments/repository.ts');const state=()=>S.getState();
  let media:any[]=[];
  if(['two-actors','like-comment','like-edit'].includes(scenario)){const {savePortableAsset}=await import('/src/store/assets.ts');const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;canvas.getContext('2d')!.fillRect(0,0,16,16);const blob=await new Promise<Blob>(resolve=>canvas.toBlob(b=>resolve(b!),'image/png'));const assetId=await savePortableAsset(blob,'image/png');media=[{id:'media-fixture',assetId,order:0,width:16,height:16,crop:{x:50,y:50,zoom:1,aspect:'1:1'}}];}
  const id=await state().publishPost({text:'AC21 fixture',visibility:'everyone',media});const initialMedia=state().posts.find(p=>p.id===id)!.media;let results:any[]=[];
  if(scenario==='two-actors')results=await Promise.all([state().setLike(id,true,'agent:one'),state().setLike(id,true,'agent:two')]);
  if(scenario==='repeat-actor')results=await Promise.all([state().setLike(id,true,'user:self'),state().setLike(id,true,'user:self')]);
  if(scenario==='repeat-toggle')results=await Promise.all([state().toggleLike(id),state().toggleLike(id)]);
  if(scenario==='like-unlike')results=await Promise.all([state().setLike(id,true,'user:self'),state().setLike(id,false,'user:self')]);
  if(scenario==='like-comment')results=await Promise.all([state().toggleLike(id),state().addComment(id,'comment fixture')]);
  if(scenario==='like-edit')results=await Promise.all([state().toggleLike(id),state().updatePost(id,{text:'edited fixture',visibility:'only-me',media:initialMedia})]);
  if(scenario==='like-delete')results=await Promise.all([state().toggleLike(id),state().deletePost(id)]);
  if(scenario==='delete-before-like')results=await Promise.allSettled([state().deletePost(id),state().toggleLike(id)]);
  if(scenario==='delete-comment-like'){const c=await state().addComment(id,'to delete');results=await Promise.all([state().deleteComment(c),state().toggleLike(id)]);}
  if(scenario==='delete-before-comment-edit')results=await Promise.allSettled([state().deletePost(id),state().addComment(id,'late'),state().updatePost(id,{text:'late edit',visibility:'everyone',media:[]})]);
  if(scenario==='failed-write'){
   const original=IDBObjectStore.prototype.put;let abort=true;IDBObjectStore.prototype.put=function(...args:any[]){const request=original.apply(this,args as any);if(this.name==='posts'&&abort){abort=false;this.transaction.abort();}return request;};
   try{results=await Promise.allSettled([state().toggleLike(id),state().setLike(id,true,'agent:current')]);}finally{IDBObjectStore.prototype.put=original;}
  }
  const persisted=await loadMoments();const post=state().posts.find(p=>p.id===id)??null;const disk=persisted.posts.find(p=>p.id===id)??null;
  return {id,scenario,initialMedia,results:results.map(r=>r?.status?{status:r.status,reason:r.reason?String(r.reason):undefined}:r),post,disk,comments:state().comments.filter(c=>c.postId===id),diskComments:persisted.comments.filter(c=>c.postId===id)};
 },scenario);
 expect(result.post).toEqual(result.disk);if(['two-actors','like-comment','like-edit'].includes(scenario))expect(result.post!.media).toEqual(result.initialMedia);expect(result.comments).toEqual(result.diskComments);
 if(scenario==='two-actors')expect(result.post!.likedBy).toEqual(['agent:one','agent:two']);
 if(scenario==='repeat-actor')expect(result.post!.likedBy).toEqual(['user:self']);
 if(['like-unlike','repeat-toggle'].includes(scenario))expect(result.post!.likedBy).toEqual([]);
 if(['like-comment','like-edit','delete-comment-like'].includes(scenario))expect(result.post!.likedBy).toEqual(['user:self']);
 if(scenario==='like-comment'){expect(result.comments).toHaveLength(1);expect(result.post!.commentIds).toEqual([result.comments[0].id]);}
 if(scenario==='like-edit'){expect(result.post!.text).toBe('edited fixture');expect(result.post!.visibility).toBe('only-me');}
 if(scenario==='delete-comment-like'){expect(result.comments).toEqual([]);expect(result.post!.commentIds).toEqual([]);}
 if(['like-delete','delete-before-like','delete-before-comment-edit'].includes(scenario)){expect(result.post).toBeNull();expect(result.comments).toEqual([]);}
 if(scenario==='delete-before-like')expect(result.results.map(r=>r.status)).toEqual(['fulfilled','rejected']);
 if(scenario==='delete-before-comment-edit')expect(result.results.map(r=>r.status)).toEqual(['fulfilled','rejected','rejected']);
 if(scenario==='failed-write'){expect(result.results.map(r=>r.status)).toEqual(['rejected','fulfilled']);expect(result.post!.likedBy).toEqual(['agent:current']);}
 await mkdir('docs/reports/evidence/astral-controls-ac21',{recursive:true});await writeFile(`docs/reports/evidence/astral-controls-ac21/${info.project.name}-${scenario}.json`,JSON.stringify(result,null,2));
 await page.reload();const reloaded=await page.evaluate(async id=>{const {loadMoments}=await import('/src/features/moments/repository.ts');const {useMomentsStore:S}=await import('/src/features/moments/store.ts');await S.getState().hydrate();return {disk:(await loadMoments()).posts.find(p=>p.id===id)??null,memory:S.getState().posts.find(p=>p.id===id)??null};},result.id);expect(reloaded.disk).toEqual(result.disk);expect(reloaded.memory).toEqual(result.disk);
});
