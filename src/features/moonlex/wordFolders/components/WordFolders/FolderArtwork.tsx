import { useId } from 'react';
import type { Word } from '../../types';
export function FolderArtwork({ words, showLabels = false, compact = false }: { words: readonly Word[]; showLabels?: boolean; compact?: boolean }) { const prefix = useId().replaceAll(':',''); return (<svg xmlns="http://www.w3.org/2000/svg" viewBox={compact?"166 174 404 404":"130 100 475 475"} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
<defs>
 <linearGradient id={`${prefix}-rear`} x1="0" y1="218" x2="0" y2="505" gradientUnits="userSpaceOnUse"><stop stopColor="#29292b" style={{stopColor:"var(--gf-rear0,#29292b)"}}/><stop offset=".28" stopColor="#1e1e20" style={{stopColor:"var(--gf-rear1,#1e1e20)"}}/><stop offset="1" stopColor="#111113" style={{stopColor:"var(--gf-rear2,#111113)"}}/></linearGradient>
 <linearGradient id={`${prefix}-paper`} x1="0" y1="210" x2="0" y2="473" gradientUnits="userSpaceOnUse"><stop stopColor="#f3f3f3"/><stop offset="1" stopColor="#dcdcdc"/></linearGradient>
 <linearGradient id={`${prefix}-glass`} x1="0" y1="282" x2="0" y2="522" gradientUnits="userSpaceOnUse"><stop stopColor="#adadad" style={{stopColor:"var(--gf-glass0,#adadad)"}} stopOpacity=".42"/><stop offset=".24" stopColor="#8c8c8c" style={{stopColor:"var(--gf-glass1,#8c8c8c)"}} stopOpacity=".35"/><stop offset=".65" stopColor="#333333" style={{stopColor:"var(--gf-glass2,#333333)"}} stopOpacity=".64"/><stop offset="1" stopColor="#171717" style={{stopColor:"var(--gf-glass3,#171717)"}} stopOpacity=".94"/></linearGradient>
 <linearGradient id={`${prefix}-depth`} x1="0" y1="282" x2="0" y2="522" gradientUnits="userSpaceOnUse"><stop stopColor="white" stopOpacity="0"/><stop offset=".24" stopColor="white" stopOpacity=".1"/><stop offset=".7" stopColor="white" stopOpacity=".88"/><stop offset="1" stopColor="white"/></linearGradient>
 <linearGradient id={`${prefix}-edge`} x1="170" y1="280" x2="565" y2="510" gradientUnits="userSpaceOnUse"><stop stopColor="#fff" style={{stopColor:"var(--gf-highlight,#fff)"}} stopOpacity=".65"/><stop offset=".5" stopColor="#fff" style={{stopColor:"var(--gf-highlight,#fff)"}} stopOpacity=".28"/><stop offset="1" stopColor="#fff" style={{stopColor:"var(--gf-highlight,#fff)"}} stopOpacity=".045"/></linearGradient>
 <linearGradient id={`${prefix}-reflection`} x1="170" y1="315" x2="465" y2="490" gradientUnits="userSpaceOnUse"><stop stopColor="#fff" style={{stopColor:"var(--gf-highlight,#fff)"}} stopOpacity=".3"/><stop offset=".42" stopColor="#fff" style={{stopColor:"var(--gf-highlight,#fff)"}} stopOpacity=".06"/><stop offset="1" stopColor="#fff" style={{stopColor:"var(--gf-highlight,#fff)"}} stopOpacity="0"/></linearGradient>
 <radialGradient id={`${prefix}-vignette`}><stop offset=".4" stopColor="#000" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".25"/></radialGradient>
 <filter id={`${prefix}-ambient`} x="-25%" y="-120%" width="150%" height="340%" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="14"/></filter>
 <filter id={`${prefix}-paperShadow`} x="-25%" y="-15%" width="160%" height="150%" colorInterpolationFilters="sRGB"><feDropShadow dx="1.5" dy="4" stdDeviation="4" floodColor="#000" floodOpacity=".23"/></filter>
 <filter id={`${prefix}-frost`} x="-15%" y="-30%" width="130%" height="160%" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation="12"/></filter>
 <path id={`${prefix}-pocketShape`} d="M188 282 H370 C388 282 391 295 399 310 C406 329 412 335 426 335 H547 Q565 335 564 355 L553 502 Q552 522 532 522 H203 Q183 522 182 502 L170 302 Q169 282 188 282Z"/>
 <clipPath id={`${prefix}-pocketClip`} clipPathUnits="userSpaceOnUse"><use href={`#${prefix}-pocketShape`}/></clipPath>
 <mask id={`${prefix}-bottomMask`} maskUnits="userSpaceOnUse" x="160" y="275" width="420" height="255"><rect x="160" y="275" width="420" height="255" fill={`url(#${prefix}-depth)`}/></mask>
 <g id={`${prefix}-paper1`}><g transform="rotate(-4 315 350)"><rect x="215" y="225" width="200" height="254" rx="6" fill={`url(#${prefix}-paper)`}/><rect x="215.5" y="225.5" width="199" height="253" rx="5.5" fill="none" stroke="#fff" strokeOpacity=".6"/><rect x="238" y="242" width="118" height="7" rx="3.5" fill="#c6c6c6"/><g className="detail" fill="#cecece"><rect x="238" y="263" width="151" height="3" rx="1.5"/><rect x="238" y="274" width="135" height="3" rx="1.5"/><rect x="238" y="285" width="143" height="3" rx="1.5"/><rect x="238" y="314" width="151" height="3" rx="1.5"/><rect x="238" y="325" width="106" height="3" rx="1.5"/></g></g></g>
 <g id={`${prefix}-paper2`}><g transform="rotate(2 430 360)"><rect x="397" y="235" width="68" height="240" rx="5" fill={`url(#${prefix}-paper)`}/><path d="M407 254 H450 M407 266 H444 M407 278 H449" stroke="#c8c8c8" strokeWidth="3" strokeLinecap="round" className="detail"/></g></g>
 <g id={`${prefix}-paper3`}><g transform="rotate(3 490 370)"><rect x="460" y="262" width="61" height="212" rx="5" fill={`url(#${prefix}-paper)`}/><path d="M470 282 H510 M470 293 H505 M470 304 H509" stroke="#c6c6c6" strokeWidth="3" strokeLinecap="round" className="detail"/></g></g>
 <g id={`${prefix}-paperStack`}><use href={`#${prefix}-paper3`}/><use href={`#${prefix}-paper2`}/><use href={`#${prefix}-paper1`}/></g>
</defs>
<ellipse className="ambient-shadow" cx="369" cy="528" rx="179" ry="13" fill="#000" opacity=".15" filter={`url(#${prefix}-ambient)`}/>
<ellipse className="ambient-glow" display="none" cx="369" cy="529" rx="179" ry="13" fill="#fff" opacity=".055" filter={`url(#${prefix}-ambient)`}/>
<g className="assembly">
 <rect x="188" y="218" width="360" height="285" rx="18" fill={`url(#${prefix}-rear)`}/>
 <rect className="rear-rim" opacity="0" x="188.6" y="218.6" width="358.8" height="283.8" rx="17.4" fill="#fff" fillOpacity=".035" stroke="#fff" style={{stroke:"var(--gf-highlight,#fff)",fill:"var(--gf-highlight,#fff)"}} strokeOpacity=".18" strokeWidth="1.2"/>
 <rect x="191" y="222" width="354" height="277" rx="16" fill={`url(#${prefix}-vignette)`}/>
 <path d="M190 239 Q190 219 208 219 H529 Q546 219 547 237" fill="none" stroke="#fff" strokeWidth="1" strokeOpacity=".15" style={{stroke:"var(--gf-highlight,#fff)"}}/>
 <g className="documents"><g className="document-shadow" filter={`url(#${prefix}-paperShadow)`}><use href={`#${prefix}-paperStack`}/></g></g>
 <g className="word-peeks">{words.slice(0,3).map((word,i)=><g key={word.id} transform={`translate(${i*40} ${i*10}) rotate(${i*3-3} 320 360)`}><rect x="213" y="232" width="220" height="254" rx="12" fill="#fbfaf5" stroke="#d8e1dd"/>{showLabels && <text x="228" y="260" fontSize="16" fill="#7c8b8c" fontFamily="Georgia,serif" textLength="177" lengthAdjust="spacingAndGlyphs">{word.word}</text>}</g>)}</g><g className="pocket">
  <use href={`#${prefix}-pocketShape`} fill="#666" style={{fill:"var(--gf-base,#666)"}} fillOpacity=".23"/>
  <g clipPath={`url(#${prefix}-pocketClip)`}>
   <g className="frost-copy" filter={`url(#${prefix}-frost)`}><g className="frost-documents"><use href={`#${prefix}-paperStack`}/></g></g>
   <use href={`#${prefix}-pocketShape`} fill={`url(#${prefix}-glass)`}/>
   <rect x="165" y="280" width="405" height="250" fill="#151515" style={{fill:"var(--gf-depth,#151515)"}} mask={`url(#${prefix}-bottomMask)`}/>
   <rect className="reflection" x="165" y="280" width="405" height="245" fill={`url(#${prefix}-reflection)`}/>
  </g>
  <use href={`#${prefix}-pocketShape`} fill="none" stroke={`url(#${prefix}-edge)`} strokeWidth="1"/>
  <use className="small-rim" opacity="0" href={`#${prefix}-pocketShape`} fill="none" stroke="#fff" strokeWidth="2" style={{stroke:"var(--gf-highlight,#fff)"}}/>
  <path d="M185 283 H370 C388 283 391 295 398 310 C405 329 412 336 426 336 H548" fill="none" stroke="#fff" strokeOpacity=".29" style={{stroke:"var(--gf-highlight,#fff)"}} strokeWidth=".9"/>
  <path d="M203 520 H532" fill="none" stroke="#000" strokeOpacity=".18"/>
 </g>
</g>
</svg>);}
