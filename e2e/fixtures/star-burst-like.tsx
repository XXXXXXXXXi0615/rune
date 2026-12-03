import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StarBurstLike, type StarBurstLikeProps } from '../../src/components/ui/rune/StarBurstLike';
let calls: boolean[] = [];
let props: StarBurstLikeProps = { liked: false, label: '讚', onActivate: next => { calls.push(next); } };
const root = createRoot(document.getElementById('root')!);
const render = () => root.render(<StrictMode><StarBurstLike {...props} /></StrictMode>);
(window as any).__star = { patch: (next:Partial<StarBurstLikeProps>) => { props = { ...props, ...next }; render(); }, calls: () => calls, resetCalls: () => { calls = []; }, unmount: () => root.unmount() };
render();
