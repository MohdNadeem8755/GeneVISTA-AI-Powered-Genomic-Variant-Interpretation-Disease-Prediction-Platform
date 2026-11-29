import React from 'react';
import useCurrentResource from './useCurrentResource.js';
import { percentage } from './PredictionResult.jsx';

const metric = value => Number.isFinite(value) ? percentage(value) : 'Not available';

export default function AnnotationEvaluation() {
  const { data, error, refresh, checkedAt } = useCurrentResource('/api/model/annotation-evaluation');
  const scores = data?.test || {};

  return <section className="panel model-charts" id="annotation-model-quality">
    <p className="eyebrow">ACTIVE MODEL · SAVED TEST RESULTS</p>
    <h2>Current model performance</h2>
    <p>These scores describe the active prediction model. A variant’s class estimate is not the same as model accuracy.</p>
    <button className="secondary" onClick={refresh}>Refresh metrics</button>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading current model metrics…</p>}
    {data?.status === 'not_configured' && <p>The current annotation model is not installed on this server.</p>}
    {data && data.status !== 'not_configured' && <>
      <p className="footnote">Model: {data.model_id || 'Active model'}{checkedAt ? ` · Checked ${checkedAt.toLocaleTimeString()}` : ''}</p>
      <div className="evaluation-stats">
        <div><small>Overall accuracy</small><strong>{metric(scores.accuracy)}</strong></div>
        <div><small>Balanced accuracy</small><strong>{metric(scores.balanced_accuracy)}</strong></div>
        <div><small>Macro F1</small><strong>{Number.isFinite(scores.macro_f1) ? scores.macro_f1.toFixed(3) : 'Not available'}</strong></div>
        <div><small>Test records</small><strong>{Number.isFinite(data.test_count) ? data.test_count.toLocaleString() : 'Not available'}</strong></div>
      </div>
      {(data.scope || data.upstream_overlap || data.test_policy) && <details>
        <summary>Evaluation scope and limitations</summary>
        {data.scope && <p>{data.scope}</p>}
        {data.upstream_overlap && <p>{data.upstream_overlap}</p>}
        {data.test_policy && <p>{data.test_policy}</p>}
      </details>}
    </>}
  </section>;
}
