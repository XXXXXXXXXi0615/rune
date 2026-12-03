import type {Rect} from './flow';
export interface ReviewLayout {frame:Rect;card:Rect;rating:Rect;tray:Rect;showTray:boolean}
/** Viewport/dock own vertical space; a collapsed app-main content rect must not shrink the card. */
export function reviewLayout(frame:Rect):ReviewLayout {
 const top=80,gap=16,button=56,bottom=8;
 const wantedWidth=Math.min(Math.max(1,frame.width-40),330),maxHeight=Math.min(390,wantedWidth*1.3);
 const available=frame.height-bottom-button-gap-top;
 const showTray=available-maxHeight>=64;
 const ratingTop=frame.height-bottom-button-(showTray?64:0);
 const height=Math.max(1,Math.min(maxHeight,ratingTop-gap-top));
 const width=Math.min(wantedWidth,height/1.05);
 const cardTop=top+Math.max(0,(ratingTop-gap-top-height)/2);
 return {frame,card:{left:frame.left+(frame.width-width)/2,top:frame.top+cardTop,width,height},rating:{left:frame.left+16,top:frame.top+ratingTop,width:Math.max(1,frame.width-32),height:button},tray:{left:frame.left+frame.width-80,top:frame.top+frame.height-64,width:64,height:56},showTray};
}
export function viewportFrame(input:{left:number;width:number;top:number;viewportHeight:number;dockTop:number}):Rect {
 const bottom=Math.min(input.viewportHeight,input.dockTop);const top=Math.min(Math.max(0,input.top),Math.max(0,bottom-220));
 return {left:input.left,top,width:Math.max(1,input.width),height:Math.max(1,bottom-top)};
}
