import React from 'react';
import useCurrentResource from './useCurrentResource';
export default function VariantConditions({selected}){
 const id=selected?.data?.variation_id;
 const {data,error,refresh}=useCurrentResource(id?`/api/variants/${id}/conditions`:null);
 if(!id)return null;
 const recorded=selected.data.latest_details?.clinical_significance||'';
 const benign=['benign','likely benign','benign/likely benign'].includes(recorded.trim().toLowerCase());
 return <section className="panel variant-conditions" aria-label="Exact variant disease evidence"><p className="eyebrow">EXACT VARIANT · RECORDED EVIDENCE</p><h2>{benign?'Benign classification — recorded context':'Variant-specific condition evidence'}</h2><p>Variant {id} · {selected.data.latest_details?.gene_symbol}</p>
 {error?<p role="alert">{error} <button onClick={refresh}>Retry</button></p>:!data?<p role="status">Loading exact variant associations…</p>:<>
 {benign&&<p className="prediction-note">Recorded classification: {recorded}. These condition names describe what was assessed, not diseases this variant is predicted to cause. This classification is not a statement that a person has zero disease risk.</p>}
 {data.status!=='available'?<p>{data.reason}</p>:<><details open={benign?undefined:true}><summary>{benign?'View conditions assessed in the source record':'Recorded conditions (not confirmed causes)'}</summary><p>{data.items.length} recorded condition{data.items.length===1?'':'s'} · ClinVar {data.snapshot}</p><div className="table-scroll"><table><thead><tr><th>Reported condition</th><th>Identifiers</th><th>Disease-risk probability</th></tr></thead><tbody>{data.items.map(row=><tr key={row.disease_name}><td><strong>{row.disease_name}</strong></td><td>{row.identifiers.join(', ')||'Not specified'}</td><td>Risk: N/A &mdash; Not estimated.</td></tr>)}</tbody></table></div><p>{data.scope}</p></details></>}
 {data.source_url&&<><a href={data.source_url} target="_blank" rel="noreferrer">Open exact ClinVar variant record ↗</a><details><summary>Evidence, review status &amp; limitations</summary><p>{data.classification_scope}</p><p>{data.risk_status}</p>{data.sources.map(row=><div key={row.index}><p><strong>Source record {row.index}</strong> · {row.allele}</p><p>Variant-level classification: {row.aggregate_classification} · {row.review_status} · Last evaluated: {row.last_evaluated}</p><p>{row.rcv_accessions.map(rcv=><React.Fragment key={rcv}><a href={`https://www.ncbi.nlm.nih.gov/clinvar/${rcv}/`} target="_blank" rel="noreferrer">{rcv}</a>{' '}</React.Fragment>)}</p></div>)}{data.omitted_unspecified_conditions>0&&<p>{data.omitted_unspecified_conditions} unspecified condition entries omitted.</p>}</details></>}
 </>}
 </section>;
}
