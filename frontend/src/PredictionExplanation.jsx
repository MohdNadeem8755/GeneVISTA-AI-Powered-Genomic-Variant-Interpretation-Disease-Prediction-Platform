import React, {useEffect, useRef, useState} from 'react';
import {fetchApi, errorMessage} from './api.js';
import './explanation.css';

export default function PredictionExplanation({id}) {
 const [state,setState]=useState({});
 const request=useRef(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 async function load() {
  request.current?.abort();
  const controller=new AbortController(); request.current=controller;
  setState({loading:true});
  try {
   const result=await fetchApi(`/api/variants/${id}/annotation-prediction?explain=true`,controller.signal);
   if(!controller.signal.aborted)setState(result.explanation?{data:result.explanation,model:result.model_id}:{error:result.reason||'Explanation unavailable for this variant.'});
  } catch(error) {if(!controller.signal.aborted)setState({error:errorMessage(error)});}
 }
 const data=state.data;
 const maximum=data?Math.max(.001,...data.features.map(row=>Math.abs(row.contribution))):1;
 return <div className="xai-panel">
  <p className="eyebrow">EXPLAINABLE AI · ACTIVE MODEL</p>
  <h3>Why this prediction?</h3>
  <p>See which inputs push this variant’s class probability up or down.</p>
  <button className="secondary" onClick={load} disabled={state.loading}>{state.loading?'Calculating feature contributions…':data?'Recalculate explanation':'Explain this prediction'}</button>
  {state.loading&&<p role="status">Using the saved model and training reference records. This may take a moment.</p>}
  {state.error&&<p role="alert">{state.error}</p>}
  {data&&<>
   <h4>{data.explained_class} · {state.model}</h4>
   <p>Reference probability <strong>{(100*data.baseline_probability).toFixed(2)}%</strong> → This variant <strong>{(100*data.predicted_probability).toFixed(2)}%</strong></p>
   <p>Contributions are percentage-point changes, not accuracy. Teal / + increases; pink / − decreases.</p>
   <div className="xai-bars" aria-label="Feature contribution chart">{data.features.slice(0,10).map(row=><div className="xai-row" key={row.feature}>
    <span>{row.feature.replaceAll('_',' ')}<small>Input: {row.value===null?'Missing / unknown':typeof row.value==='number'?Number(row.value.toPrecision(5)):row.value}</small></span>
    <div className="xai-track"><i className={row.contribution>=0?'positive':'negative'} style={{width:`${Math.abs(row.contribution)/maximum*50}%`,left:row.contribution>=0?'50%':`${50-Math.abs(row.contribution)/maximum*50}%`}}/></div>
    <strong>{row.contribution>=0?'+':''}{(100*row.contribution).toFixed(2)} pp</strong>
   </div>)}</div>
   <p>Top 10 features shown. All {data.features.length} contributions sum with the reference to the displayed probability.</p>
   <details><summary>All contributions and explanation method</summary>
    <p>{data.method} · {data.reference_count} training references · {data.permutation_paths} permutation paths.</p>
    <p>{data.scope}</p><p>{data.limitations}</p>
    <table><thead><tr><th>Feature</th><th>Contribution (pp)</th></tr></thead><tbody>{data.features.map(row=><tr key={row.feature}><td>{row.feature}</td><td>{(100*row.contribution).toFixed(4)}</td></tr>)}</tbody></table>
   </details>
  </>}
 </div>;
}
