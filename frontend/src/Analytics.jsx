import React,{useState} from 'react';
import useCurrentResource from './useCurrentResource';
import {summarizeConfusion} from './performanceMetrics.mjs';
import './analytics.css';
const short=s=>s==='Uncertain significance'?'VUS':s;
const colors=['#60d8bd','#81afff','#c09aff','#ffb96a','#f381aa'];
const pct=n=>n==null?'N/A':`${(100*n).toFixed(1)}%`;
export default function Analytics({compact=false}){
 const resource=useCurrentResource('/api/model/latest-training-evaluation');
 const [model,setModel]=useState('corrected'),[partition,setPartition]=useState('validation'),[normalized,setNormalized]=useState(true);
 if(resource.error)return <section className="panel" role="alert">{resource.error}<button onClick={resource.refresh}>Retry</button></section>;
 if(!resource.data)return <p role="status">Loading saved classification results…</p>;
 const root=resource.data;
 if(root.status!=='available')return <p>No saved evaluation available.</p>;
 const candidate=root.corrected_candidate;
 const available=candidate?.partition_evaluation?.scores||{};
 const scores={...available,...(candidate?.validation?{validation:candidate.validation}:{})};
 const result=scores[partition];
 const labels={training:'Training / fitting',validation:'Validation / model selection',early_stopping:'Early stopping',internal_test:'Historical internal test'};
 if(!candidate?.deployed)return <p>Active model evaluation unavailable.</p>;
 const rows=result?.confusion_matrix?summarizeConfusion(result.confusion_matrix,result.class_order):[];
 const total=rows.reduce((sum,r)=>sum+r.support,0);
 let angle=0;const stops=rows.map((r,i)=>{const start=angle;angle+=r.actualShare*360;return `${colors[i%colors.length]} ${start}deg ${angle}deg`;}).join(',');
 return <section className="gv-analytics">
 <div className="gv-page-heading"><h2 className="performance-title">Model performance</h2><p>{candidate.deployed?'Active corrected ensemble results.':'Saved research-ensemble results; this selected model is not deployed.'}</p></div>
 {!compact&&<div className="analytics-controls"><label>Dataset partition<select value={partition} onChange={e=>setPartition(e.target.value)}>{Object.keys(scores).filter(k=>labels[k]).map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label><button className="secondary" onClick={resource.refresh}>Refresh saved results</button></div>}
 <p className="footnote">{candidate.model_id} · {labels[partition]} · {total.toLocaleString()} evaluated records</p>
 {!rows.length?<p>No confusion matrix saved for this partition.</p>:<>
 <div className="analytics-kpis">{[['Overall accuracy',pct(result.accuracy)],['Balanced accuracy',pct(result.balanced_accuracy)],['Macro F1',result.macro_f1?.toFixed(3)],['Evaluated records',total.toLocaleString()]].map(([k,v])=><article key={k}><small>{k}</small><strong>{v}</strong></article>)}</div>
 {!compact&&<details><summary>Active model — all partition scores</summary><div className="table-scroll"><table><thead><tr><th>Partition</th><th>Records</th><th>Accuracy</th><th>Balanced accuracy</th><th>Macro F1</th></tr></thead><tbody>{Object.entries(scores).filter(([k])=>labels[k]).map(([k,r])=><tr key={k}><th>{labels[k]}</th><td>{r.n.toLocaleString()}</td><td>{(r.accuracy*100).toFixed(2)}%</td><td>{(r.balanced_accuracy*100).toFixed(2)}%</td><td>{r.macro_f1.toFixed(3)}</td></tr>)}</tbody></table></div></details>}
 <div className="analytics-grid"><article className="chart-card"><h3>Recorded class distribution</h3><p>Actual labels in this evaluation partition—not the full knowledge base.</p><div className="pie-layout"><div className="class-pie" role="img" aria-label={rows.map(r=>`${short(r.label)} ${r.support} (${pct(r.actualShare)})`).join(', ')} style={{background:`conic-gradient(${stops})`}}/><ul className="chart-legend">{rows.map((r,i)=><li key={r.label}><i style={{background:colors[i]}}/><span>{short(r.label)}<small>{r.support.toLocaleString()} · {pct(r.actualShare)}</small></span></li>)}</ul></div></article>
 <article className="chart-card"><h3>Precision and recall by class</h3><p>Teal = precision · Purple = recall. Scale: 0–100%.</p>{rows.map(r=><div className="class-bar" key={r.label}><strong>{short(r.label)}</strong>{[['Precision',r.precision,'#60d8bd'],['Recall',r.recall,'#b399f1']].map(([label,n,color])=><div className="metric-bar" key={label}><span>{label}</span><div><i style={{width:`${100*(n||0)}%`,background:color}}/></div><b>{pct(n)}</b></div>)}</div>)}</article></div>
 {!compact&&<article className="chart-card"><h3>Confusion heatmap</h3><p>Rows: actual class. Columns: predicted class. Diagonal cells are correct predictions.</p><label><input type="checkbox" checked={normalized} onChange={e=>setNormalized(e.target.checked)}/> Show row percentages</label><div className="table-scroll"><table className="heatmap"><caption>{labels[partition]} · {total.toLocaleString()} records</caption><thead><tr><th>Actual ↓ / Predicted →</th>{rows.map(r=><th key={r.label}>{short(r.label)}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.label}><th>{short(r.label)}</th>{result.confusion_matrix[i].map((n,j)=><td key={j} title={`${r.label} → ${rows[j].label}: ${n} records`} style={{background:`rgba(${i===j?'52,190,164':'139,109,212'},${.08+.82*(r.support?n/r.support:0)})`}}>{normalized?pct(r.support?n/r.support:0):n.toLocaleString()}<small>{normalized?`${n.toLocaleString()} records`:pct(r.support?n/r.support:0)}</small></td>)}</tr>)}</tbody></table></div><p>Colour intensity uses within-class percentages, so small classes remain visible.</p></article>}
 <p className="footnote">Training measures fitting performance; validation was used for selection. Historical internal testing was previously inspected and is not an untouched external evaluation.</p>
 {compact&&<a className="gv-secondary-link" href="#/analytics">Open all charts and partitions →</a>}
 </>}
 </section>;
}
