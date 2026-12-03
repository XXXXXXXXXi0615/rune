import type {Word,JudgeResult,FinishSummary} from '../types';
export interface Receipt {word:Word;result:JudgeResult;before:readonly Word[]}
export interface ReviewQueue {words:readonly Word[];queue:readonly Word[];receipts:readonly Receipt[];revision:number}
export const createReviewQueue=(words:readonly Word[]):ReviewQueue=>({words:[...words],queue:[...words],receipts:[],revision:0});
/** Presentation-only queue; canonical persistence/review algorithm remains owned by the store. */
export function judgeQueue(s:ReviewQueue,result:JudgeResult):ReviewQueue {const word=s.queue[0];if(!word)return s;return {...s,queue:result==='unknown'?[...s.queue.slice(1),word]:s.queue.slice(1),receipts:[...s.receipts,{word,result,before:s.queue}],revision:s.revision+1};}
export function undoQueue(s:ReviewQueue):ReviewQueue {const last=s.receipts.at(-1);return last?{...s,queue:last.before,receipts:s.receipts.slice(0,-1),revision:s.revision+1}:s;}
export const skipQueue=(s:ReviewQueue):ReviewQueue=>({...s,queue:s.queue.slice(1),revision:s.revision+1});
export function queueSummary(s:ReviewQueue):FinishSummary{return {total:s.words.length,known:new Set(s.receipts.filter(x=>x.result==='known').map(x=>x.word.id)).size,unknown:new Set(s.receipts.filter(x=>x.result==='unknown').map(x=>x.word.id)).size,unknownIds:[...new Set(s.receipts.filter(x=>x.result==='unknown').map(x=>x.word.id))]};}
