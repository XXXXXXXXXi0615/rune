export type StudyMode = 'shelf' | 'pulling' | 'review' | 'returning';
export type ShelfState = {mode: 'shelf' | 'review' | 'returning'; folderId: string; epoch: number} | {mode:'pulling';folderId:string;epoch:number;progress:number;settle:'tracking'|'complete'};
export type ShelfAction = {type:'select';id:string}|{type:'pull';auto?:boolean}|{type:'progress';progress:number}|{type:'complete'}|{type:'opened'|'return'|'rest';epoch?:number};
export function shelfReducer(s:ShelfState,a:ShelfAction):ShelfState {
 switch(a.type){
 case 'select':return s.mode==='shelf'?{...s,folderId:a.id}:s;
 case 'pull':return s.mode==='shelf'?{mode:'pulling',folderId:s.folderId,epoch:s.epoch+1,progress:0,settle:a.auto?'complete':'tracking'}:s;
 case 'progress':return s.mode==='pulling'&&s.settle==='tracking'?{...s,progress:clamp(a.progress)}:s;
 case 'complete':return s.mode==='pulling'?{...s,settle:'complete'}:s;
 case 'opened':return s.mode==='pulling'&&(a.epoch===undefined||a.epoch===s.epoch)?{mode:'review',folderId:s.folderId,epoch:s.epoch}:s;
 case 'return':return s.mode==='shelf'||s.mode==='returning'?s:{mode:'returning',folderId:s.folderId,epoch:s.epoch+1};
 case 'rest':return s.mode==='returning'&&(a.epoch===undefined||a.epoch===s.epoch)?{mode:'shelf',folderId:s.folderId,epoch:s.epoch}:s;
 }
}
export const clamp=(n:number)=>Math.min(1,Math.max(0,n));
/** dy and velocity are positive upward; velocity is px/s, not pointer-event px/ms. */
export const pullProgress=(dy:number)=>clamp(dy/160);
export const shouldCompletePull=(progress:number,velocity:number)=>progress>=.35||velocity>500;
export const reviewSwipe=(dx:number,velocity:number):'known'|'unknown'|null=>Math.abs(dx)>=100?dx>0?'known':'unknown':Math.abs(velocity)>500?(velocity>0?'known':'unknown'):null;
export interface Rect {left:number;top:number;width:number;height:number}
export function pullRect(p:number,from:Rect,to:Rect):Rect {
 const t=clamp(p),lift=Math.min(1,t/.22),f=clamp((t-.22)/.78);
 return {left:from.left+(to.left-from.left)*f,top:from.top-48*lift+(to.top-from.top+48)*f,width:from.width+(to.width-from.width)*f,height:from.height+(to.height-from.height)*f};
}
export function flipTransform(from:Rect,to:Rect):string {return `translate3d(${from.left-to.left}px,${from.top-to.top}px,0) scale(${from.width/Math.max(1,to.width)},${from.height/Math.max(1,to.height)})`;}
/** Unit-mass spring (k=260,c=26); sampled into WAAPI transforms, no per-frame layout. */
export function portalFlight(progress:number,from:Rect,to:Rect):{duration:number;frames:Keyframe[]} {
 const p=clamp(progress),start=pullRect(p,from,to),lift=pullRect(.22,from,to),liftMs=p<.22?120*(.22-p)/.22:0,flightMs=p<.22?320:Math.max(100,320*(1-p)/.78),duration=liftMs+flightMs;
 const origin=liftMs>0?lift:start,frames:Keyframe[]=[{transform:flipTransform(start,to),opacity:1,offset:0}];
 if(liftMs>0)frames.push({transform:flipTransform(lift,to),opacity:1,offset:liftMs/duration});
 for(let i=1;i<=24;i++){const t=i/24*.44,w=Math.sqrt(260-13*13),s=i===24?1:1-Math.exp(-13*t)*(Math.cos(w*t)+13/w*Math.sin(w*t));const r={left:origin.left+(to.left-origin.left)*s,top:origin.top+(to.top-origin.top)*s,width:origin.width+(to.width-origin.width)*s,height:origin.height+(to.height-origin.height)*s};frames.push({transform:flipTransform(r,to),opacity:1,offset:(liftMs+flightMs*i/24)/duration});}
 return {duration,frames};
}
