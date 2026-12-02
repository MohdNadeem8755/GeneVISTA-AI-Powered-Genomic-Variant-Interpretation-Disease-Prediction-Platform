import React from 'react';
import {MovingHelix,MovingGene,MovingProtein} from './AnimatedBiology';
import {InteractiveScience} from './InteractiveScience';
const items=[['DNA','The blueprint','Read the language of life.'],['GENE','The instructions','Explore where changes begin.'],['PROTEIN','The function','Connect variation to biology.']];
export default function BiologyCards(){return <div className="bio-cards">{items.map(([type,title,description],i)=><article className={'bio-card bio-'+i} key={type} aria-label={`${type}: ${description}`}><InteractiveScience label={`Rotate ${type} graphic`}><div className="bio-mini" aria-hidden="true"><svg viewBox="0 0 160 100">{i===0?<MovingHelix/>:i===1?<MovingGene/>:<MovingProtein/>}</svg></div></InteractiveScience><small>0{i+1} / {type}</small><h3>{title}</h3><p>{description}</p><span className="bio-card-glow"/></article>)}</div>;}
