import type { Word } from './types';
/** Tests only; never used by the store-backed entry. */
export const testWords: Word[] = [
  {id:'w1',lang:'en',word:'serendipity',reading:'',phonetic:'/test/',meaning:'巧遇',example:'An example.',exampleZh:'例句。',starred:true,status:'new',today:true},
  {id:'w2',lang:'en',word:'luminous',reading:'',phonetic:'',meaning:'明亮',example:'',exampleZh:'',starred:false,status:'new',today:true},
  {id:'w3',lang:'ja',word:'木漏れ日',reading:'こもれび',phonetic:'',meaning:'林間日光',example:'',exampleZh:'',starred:false,status:'unknown',today:false},
];
