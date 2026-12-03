import {it,expect} from 'vitest';import {swipeDecision} from './swipe';
it.each([[25,3,340,null],[55,3,340,null],[70,1,340,'known'],[-70,-1,340,'unknown'],[125,0,340,'known'],[40,0,340,null],[118,0,340,null],[119,0,340,'known'],[120,0,340,'known'],[0,0,0,null],[Infinity,1,340,null]])('swipe threshold %s %s %s',(dx,v,width,result)=>expect(swipeDecision(dx,v,width)).toBe(result));
