import React from 'react';
import useCurrentResource from './useCurrentResource.js';
import {percentage} from './PredictionResult.jsx';
import PredictionExplanation from './PredictionExplanation.jsx';
export default function AnnotationPrediction({selected}) {
 const id=selected?.data?.variation_id;
 const {data:state,error,refresh,checkedAt}=useCurrentResource(id?`/api/variants/${id}/annotation-prediction`:null);
 if(!id || !state || state.status!=='available')return null;
 return <section className="panel annotation-prediction" aria-label="Annotation model prediction">
  <p className="eyebrow">CURRENT ANNOTATION MODEL · RESEARCH</p>
  <h2>Current model prediction</h2>
  <button className="secondary" onClick={refresh}>Refresh prediction</button>
  {error?<p role="alert">{error}</p>:!state?<p role="status">Loading annotation evidence…</p>:state.status!=='available'?<p>{state.reason}</p>:<>
   <p className="footnote">Model: {state.model_id}</p>
   <h3>Prediction: {state.predicted_class==='Uncertain significance'?'VUS — Uncertain significance':state.predicted_class} · {percentage(state.top_probability)}</h3>
   <p>{percentage(state.top_probability)} class estimate (not accuracy) · {state.allele}</p>
   {state.decision_policy&&state.most_probable_class!==state.predicted_class&&<p>Balance-adjusted decision. Highest probability: {state.most_probable_class}.</p>}
   <div className="class-spectrum">{state.probabilities.map(row=><div key={row.class_name}><strong>{row.class_name}</strong><p>{percentage(row.probability)}</p><progress value={row.probability} max="1" aria-label={`${row.class_name} probability`}/></div>)}</div>
   {state.disagrees_with_recorded&&<p className="prediction-warning">This estimate differs from the recorded classification. Review the original evidence.</p>}
   <details><summary>Prediction limitations</summary><p>{state.scope}</p><p>{state.caution}</p><p>Model cohort: {state.cohort_membership}. Class estimates are not patient disease risk.</p></details>
   <PredictionExplanation key={id} id={id}/>
  </>}
 </section>;
}
