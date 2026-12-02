import React,{useEffect,useRef} from 'react';

// Animate SVG geometry without re-rendering the page or touching research data.
export function useSvgMotion(draw){
 const root=useRef(null),paint=useRef(draw);paint.current=draw;
 useEffect(()=>{
  const node=root.current,media=matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,visible=true,last=0,elapsed=0,disposed=false;
  const render=()=>paint.current(node,media.matches?0:elapsed);
  const tick=now=>{
   if(disposed)return;
   if(!last)last=now;
   if(now-last>=32){elapsed+=Math.min(now-last,64)/1000;last=now;render();}
   frame=requestAnimationFrame(tick);
  };
  const sync=()=>{cancelAnimationFrame(frame);last=0;render();if(!disposed&&visible&&!document.hidden&&!media.matches)frame=requestAnimationFrame(tick);};
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();});
  observer.observe(node);media.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);sync();
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();media.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);};
 },[]);
 return root;
}

export function MovingHelix({center=80,start=10,end=90,amplitude=20,turns=1.3,count=12,stroke=2,nodeSize=2.5,speed=1.15}){
 const at=(u,t,side)=>center+side*amplitude*Math.sin(u*turns*Math.PI*2+t*speed);
 const path=(t,side)=>Array.from({length:97},(_,i)=>`${i?'L':'M'}${at(i/96,t,side).toFixed(2)},${(start+(end-start)*i/96).toFixed(2)}`).join(' ');
 const ref=useSvgMotion((root,t)=>{
  root.querySelector('.helix-thread-a').setAttribute('d',path(t,1));
  root.querySelector('.helix-thread-b').setAttribute('d',path(t,-1));
  root.querySelectorAll('.moving-pair').forEach((pair,i)=>{
   const u=i/(count-1),x1=at(u,t,1),x2=at(u,t,-1),depth=Math.cos(u*turns*Math.PI*2+t*speed);
   const [line,a,b]=pair.children;line.setAttribute('x1',x1);line.setAttribute('x2',x2);
   a.setAttribute('cx',x1);b.setAttribute('cx',x2);
   a.setAttribute('r',nodeSize*(.85+.2*depth));b.setAttribute('r',nodeSize*(.85-.2*depth));
   a.setAttribute('opacity',.8+.2*depth);b.setAttribute('opacity',.8-.2*depth);
  });
 });
 return <g ref={ref} className="moving-helix" fill="none" strokeLinecap="round">
  <path className="helix-thread-a" d={path(0,1)} stroke="#75f5da" strokeWidth={stroke}/>
  <path className="helix-thread-b" d={path(0,-1)} stroke="#c1a2ff" strokeWidth={stroke}/>
  {Array.from({length:count},(_,i)=>{const u=i/(count-1),y=start+(end-start)*u;return <g className="moving-pair" key={i}><line x1={at(u,0,1)} x2={at(u,0,-1)} y1={y} y2={y} stroke="#98bbea" strokeWidth={stroke*.65} opacity=".7"/><circle cx={at(u,0,1)} cy={y} r={nodeSize} fill="#8cffe7"/><circle cx={at(u,0,-1)} cy={y} r={nodeSize} fill="#d4bcff"/></g>;})}
 </g>;
}

const vertices=[[-.8,-.5,.4],[0,-.95,-.15],[.85,-.45,.25],[.75,.6,-.5],[0,.95,.45],[-.85,.55,-.35],[.15,0,.95]];
const bonds=[[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[0,6],[1,6],[2,6],[3,6],[4,6],[5,6],[0,3],[2,5]];
export function MovingProtein({x=80,y=50,size=33,speed=.7}){
 const points=t=>vertices.map(([a,b,c])=>{
  const angle=t*speed,tilt=.35*Math.sin(t*speed*.64),xx=a*Math.cos(angle)+c*Math.sin(angle),z=-a*Math.sin(angle)+c*Math.cos(angle),yy=b*Math.cos(tilt)-z*Math.sin(tilt),zz=b*Math.sin(tilt)+z*Math.cos(tilt),scale=1+zz*.14;
  return [x+xx*size*scale,y+yy*size*scale,zz];
 });
 const ref=useSvgMotion((root,t)=>{const p=points(t);root.querySelectorAll('line').forEach((line,i)=>{const [a,b]=bonds[i];line.setAttribute('x1',p[a][0]);line.setAttribute('y1',p[a][1]);line.setAttribute('x2',p[b][0]);line.setAttribute('y2',p[b][1]);});root.querySelectorAll('circle').forEach((circle,i)=>{circle.setAttribute('cx',p[i][0]);circle.setAttribute('cy',p[i][1]);circle.setAttribute('r',size*(.15+.035*p[i][2]));circle.setAttribute('opacity',.8+p[i][2]*.16);});});
 const p=points(0);
 return <g ref={ref} className="moving-protein">{bonds.map(([a,b],i)=><line key={i} x1={p[a][0]} y1={p[a][1]} x2={p[b][0]} y2={p[b][1]} stroke="#bba7ed" strokeWidth={size*.035} opacity=".7"/>)}{p.map(([cx,cy],i)=><circle key={i} cx={cx} cy={cy} r={size*.15} fill={i%2?'#74efce':'#c6a5fc'}/>)}</g>;
}

export function MovingGene(){
 const scan=useSvgMotion((root,t)=>root.setAttribute('transform',`translate(${Math.sin(t*.8)*38} 0)`));
 return <><g transform="translate(20 50) rotate(-90)"><MovingHelix center={0} start={0} end={120} amplitude={20} turns={1.5} count={15} stroke={1.7} nodeSize={2}/></g><g ref={scan} className="gene-scan"><rect x="63" y="22" width="34" height="56" rx="10" fill="#6ee3d114" stroke="#7debd3" strokeWidth="1.3"/></g></>;
}
