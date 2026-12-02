import React,{useId} from 'react';
import {useSvgMotion} from './AnimatedBiology';

// Project two continuous ribbons in depth; the whole icon never turns edge-on.
export default function HelixLogo(){
 const id=useId().replace(/:/g,'');
 function point(u,t,side){const angle=u*Math.PI*2*1.65-t*.82+.55,depth=Math.cos(angle)*side;return {x:50+Math.sin(angle)*side*17*(1+depth*.07),y:10+u*80,z:depth};}
 function ribbon(t,side,front){let d='',connected=false;for(let i=0;i<=120;i++){const p=point(i/120,t,side),visible=front?p.z>=-.06:p.z<=.06;if(visible){d+=`${connected?'L':'M'}${p.x.toFixed(2)},${p.y.toFixed(2)} `;connected=true;}else connected=false;}return d;}
 const ref=useSvgMotion((root,t)=>{
  root.querySelectorAll('[data-side]').forEach(p=>p.setAttribute('d',ribbon(t,Number(p.dataset.side),p.dataset.front==='true')));
  root.querySelectorAll('.logo-base-pair').forEach((g,i)=>{const a=point((i+.5)/15,t,1),b=point((i+.5)/15,t,-1),[bar,light,left,right]=g.children;for(const line of [bar,light]){line.setAttribute('x1',a.x);line.setAttribute('x2',b.x);}left.setAttribute('cx',a.x);right.setAttribute('cx',b.x);left.setAttribute('r',2.6+.3*a.z);right.setAttribute('r',2.6+.3*b.z);});
 });
 const paths=(front,highlight=false)=><>{[1,-1].map(side=><path key={side} data-side={side} data-front={String(front)} d={ribbon(0,side,front)} stroke={highlight?'#efffff':`url(#${id}-${side===1?'mint':'violet'})`} strokeWidth={highlight?1.2:front?6.6:4.6} opacity={highlight?.6:front?1:.5} transform={highlight?'translate(-1.1 -.4)':undefined}/>)}</>;
 return <span className="motion-logo helix-logo" aria-hidden="true"><svg viewBox="0 0 100 100" className="helix-logo-svg"><defs>
 <linearGradient id={id+'-mint'} x1="0" y1="0" x2="1" y2="0"><stop stopColor="#159eae"/><stop offset=".45" stopColor="#65ffe1"/><stop offset="1" stopColor="#beffec"/></linearGradient>
 <linearGradient id={id+'-violet'} x1="0" y1="0" x2="1" y2="0"><stop stopColor="#7144cd"/><stop offset=".5" stopColor="#b390ff"/><stop offset="1" stopColor="#f1d0ff"/></linearGradient>
 <linearGradient id={id+'-bond'} gradientUnits="userSpaceOnUse" x1="30" y1="0" x2="70" y2="0"><stop stopColor="#65dcc8"/><stop offset="1" stopColor="#c7a2ff"/></linearGradient></defs>
 <g ref={ref} fill="none" strokeLinecap="round" strokeLinejoin="round">{paths(false)}{Array.from({length:15},(_,i)=>{const u=(i+.5)/15,a=point(u,0,1),b=point(u,0,-1);return <g key={i} className="logo-base-pair"><line x1={a.x} x2={b.x} y1={a.y} y2={a.y} stroke={'url(#'+id+'-bond)'} strokeWidth="3" opacity=".8"/><line x1={a.x} x2={b.x} y1={a.y-.6} y2={a.y-.6} stroke="#e4edff" strokeWidth=".6" opacity=".55"/><circle cx={a.x} cy={a.y} r="2.6" fill="#9dffe7"/><circle cx={b.x} cy={b.y} r="2.6" fill="#d3b3ff"/></g>})}{paths(true)}{paths(true,true)}</g></svg></span>;
}
