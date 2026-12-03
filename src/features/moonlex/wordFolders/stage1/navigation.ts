/** A narrow navigation seam: production uses browser history; only the offline QA harness injects memory/hash history. */
export interface StudyNavigation {read:()=>URL;push:(url:URL)=>void;replace:(url:URL)=>void;back:()=>void;listen:(listener:()=>void)=>()=>void}
export const browserStudyNavigation:StudyNavigation={
 read:()=>new URL(window.location.href),
 push:url=>{const state=window.history.state;window.history.pushState({...((state&&typeof state==='object')?state:{}),moonlexStage1:true},'',url);},
 replace:url=>window.history.replaceState(window.history.state,'',url),
 back:()=>window.history.back(),
 listen:listener=>{window.addEventListener('popstate',listener);return()=>window.removeEventListener('popstate',listener);},
};
