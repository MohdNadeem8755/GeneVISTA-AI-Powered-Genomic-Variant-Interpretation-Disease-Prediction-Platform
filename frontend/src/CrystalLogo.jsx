import React,{useId} from 'react';
import {MovingHelix} from './AnimatedBiology';

// Transparent SVG mark; facets provide depth without a solid badge background.
export default function CrystalLogo(){
 const id=useId().replace(/:/g,'');
 return <span className="motion-logo crystal-logo" aria-hidden="true">
  <svg className="crystal-shell" viewBox="0 0 100 100">
   <defs>
    <linearGradient id={id+'-edge'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#e2fff9"/><stop offset=".35" stopColor="#58efdb"/><stop offset=".7" stopColor="#a88aff"/><stop offset="1" stopColor="#f1caff"/></linearGradient>
    <linearGradient id={id+'-glass'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#6dfde1" stopOpacity=".18"/><stop offset=".5" stopColor="#9192ff" stopOpacity=".02"/><stop offset="1" stopColor="#bd85ff" stopOpacity=".2"/></linearGradient>
   </defs>
   <g className="crystal-facets" strokeLinejoin="round">
    <path d="M50 4L86 25V70L50 94L14 73V27Z" fill={'url(#'+id+'-glass)'} stroke={'url(#'+id+'-edge)'} strokeWidth="1.6"/>
    <path d="M14 27L23 32V67L50 83V94L14 73Z" fill="#58efd6" fillOpacity=".13"/>
    <path d="M86 25L77 32V66L50 83V94L86 70Z" fill="#c394ff" fillOpacity=".18"/>
    <path d="M50 4L86 25L77 32L50 16L23 32L14 27Z" fill="#d4ffff" fillOpacity=".09"/>
    <path d="M50 16L77 32V66L50 83L23 67V32Z" fill="none" stroke={'url(#'+id+'-edge)'} strokeWidth=".75" opacity=".6"/>
    <path d="M14 27L23 32M86 25L77 32M50 83V94" stroke="#c9c6ff" strokeWidth=".8" opacity=".8"/>
    <path className="crystal-glint" d="M18 26L49 8M83 31V67" fill="none" stroke="#e7fff9" strokeWidth="1.5" strokeLinecap="round"/>
   </g>
  </svg>
  <svg className="crystal-dna" viewBox="0 0 100 100"><MovingHelix center={50} start={24} end={74} amplitude={13} turns={1.25} count={11} stroke={3.2} nodeSize={1.8} speed={.65}/></svg>
  <svg className="crystal-spark" viewBox="0 0 100 100"><path d="M84 15V25M79 20H89" stroke="#bffff3" strokeWidth="1.1" strokeLinecap="round"/><circle cx="15" cy="77" r="1.8" fill="#bb9fff"/></svg>
 </span>;
}
