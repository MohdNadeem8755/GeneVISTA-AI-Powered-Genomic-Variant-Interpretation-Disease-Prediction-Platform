"""Frozen corrected CatBoost ensemble serving adapter; original model is preserved."""
import gzip
import json
import os
import sqlite3
from contextlib import closing
from datetime import date
from functools import lru_cache
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from src.biological_features import enrich, clingen_index, gene_context
from src.variant_feature_revision import revised_base_matrix
from src.tune_biological_models import predict_bundle
from src.robust_variant_training import file_hash
from src.annotation_pipeline import bucket
from .explanations import permutation_contributions

ROOT=Path(__file__).resolve().parents[2]
RUN=ROOT/'reports/biological_corrected_20261109'
CONFIG=ROOT/'models/active_annotation.json'
MODEL_ID='biological_corrected_20261109'

def enabled():
    return CONFIG.is_file() and json.loads(CONFIG.read_text())['model_id']==MODEL_ID

@lru_cache(maxsize=1)
def artifacts():
    selection=json.loads((RUN/'selection.json').read_text())
    evaluation=json.loads((RUN/'partition_evaluation.json').read_text())
    protocol=json.loads((RUN/'protocol.json').read_text())
    path=RUN/'selected.joblib'
    digest=file_hash(path)
    if digest!=selection['model_sha256'] or digest!=evaluation['model_sha256'] or evaluation['status']!='complete':
        raise ValueError('Active ensemble does not match saved evaluation')
    meta_path=ROOT/'data/processed/biological_features_20261029/report.json'
    if file_hash(meta_path)!=protocol['feature_report_sha256']:
        raise ValueError('Feature metadata changed')
    meta=json.loads(meta_path.read_text())
    for source in meta['sources'].values():
        portable=ROOT/'data/processed'/source['path'].replace('\\','/').split('/')[-1]
        source['path']=str(portable if portable.is_file() else Path(source['path']))
        if file_hash(Path(source['path']))!=source['sha256']:
            raise ValueError('Biological feature source changed')
    index=clingen_index(meta['sources']['clingen']['path'],date.fromisoformat(meta['cutoff']))
    contexts={g:gene_context(g,index) for g in index}
    brca=json.load(gzip.open(meta['sources']['brca1']['path'],'rt'))
    tp53=json.load(gzip.open(meta['sources']['tp53']['path'],'rt'))
    from catboost import CatBoostClassifier
    model=json.loads((RUN/'native.json').read_text())
    for member in model['models']:
        member['classifier']=CatBoostClassifier().load_model(str(RUN/member['path']))
    if model['metadata']['feature_profile']!='variant_identity_v2':raise ValueError('Unsupported feature profile')
    return model,meta,contexts,brca,tp53,evaluation

def frame_for(rows):
    model,meta,contexts,brca,tp53,_=artifacts()
    base=revised_base_matrix([r[:7] for r in rows])
    extra=pd.DataFrame([enrich(r[2],r[3],json.loads(r[1]),contexts,brca,tp53) for r in rows]).reindex(columns=meta['numeric']+meta['categorical'])
    frame=pd.concat([base.drop(columns=[c for c in extra if c in base]),extra],axis=1)
    for member in model['models']:
        for c in member['categorical']:frame[c]=frame[c].fillna('__MISSING__').astype(str)
    return frame

def model_card():
    *_,evaluation=artifacts()
    test=evaluation['scores']['internal_test']
    return dict(model_id=MODEL_ID,model_revision=evaluation['model_sha256'],model_saved_at=evaluation['evaluated_at'],
        test={**test,'per_class':test['classification_report']},test_count=test['n'],calibration_count=0,
        validation=evaluation['scores']['validation'],scope=evaluation['test_scope'],
        upstream_overlap='Research annotation predictions, not clinical validation. Measured assays may contribute to recorded labels.',
        test_policy='Frozen soft-voting argmax. No separate probability calibration was applied to this ensemble.')

@lru_cache(maxsize=2)
def reference(database,modified):
    with closing(sqlite3.connect(database+'?mode=ro',uri=True)) as con:
        con.create_function('sample',2,lambda c,p:bucket(f'biology-v1|{c}|{p}',5))
        con.create_function('stop',2,lambda c,p:bucket(f'step4-redo-stop|{c}:{p}',10))
        rows=con.execute("SELECT NULL,a.scores,v.gene,v.name,v.variant_type,v.ref,v.alt FROM variants v JOIN annotations a USING(chrom,pos,ref,alt) WHERE v.split='train' AND sample(v.chrom,v.pos)=0 AND stop(v.chrom,v.pos)<>0 ORDER BY v.chrom,v.pos LIMIT 24").fetchall()
    if not rows:raise ValueError('Training reference unavailable')
    return frame_for(rows)

def explain(frame,db,winner):
    model=artifacts()[0]; ref=reference(db.as_uri(),db.stat().st_mtime_ns)
    def score(x):return predict_bundle(model,pd.DataFrame(x,columns=frame.columns))
    baseline,effects=permutation_contributions(score,frame.iloc[0].to_numpy(),ref.to_numpy())
    idx=list(model['classes']).index(winner); probability=float(score(frame.to_numpy())[0,idx])
    rows=[]
    for i,name in enumerate(frame.columns):
        value=frame.iloc[0,i]
        value=None if pd.isna(value) else str(value) if isinstance(value,str) else float(value)
        rows.append(dict(feature=name,value=value,contribution=float(effects[i,idx])))
    rows.sort(key=lambda r:-abs(r['contribution']))
    return dict(status='available',method='Sampled permutation Shapley',explained_class=winner,
        baseline_probability=float(baseline[idx]),predicted_probability=probability,features=rows,
        reference_count=len(ref),permutation_paths=2*len(ref),additivity_error=float(abs(baseline[idx]+effects[:,idx].sum()-probability)),
        scope='Explains the active CatBoost soft-voting probability. Final prediction uses the highest probability.',
        limitations='Approximation against 24 training references. Correlated features and artificial combinations affect attribution; this is not biological causation.')

def predict(details,variant_id,include_explanation=False):
    if not details:return dict(status='insufficient_evidence',reason='Variant details unavailable.')
    db=Path(os.environ.get('GENEVISTA_ANNOTATION_DB',ROOT/'data/processed/annotation_v3/full_cohort.sqlite')).resolve()
    model,meta,*_=artifacts()
    with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as con:
        provenance=json.loads(con.execute("SELECT value FROM metadata WHERE key='annotation'").fetchone()[0])
        if provenance['md5']!=meta['annotation_provenance']['md5']:raise ValueError('Annotation provenance mismatch')
        rows=con.execute("SELECT NULL,a.scores,v.gene,v.name,v.variant_type,v.ref,v.alt,v.chrom,v.pos,v.split FROM variants v JOIN annotations a USING(chrom,pos,ref,alt) WHERE v.variation_id=? AND v.split<>'excluded'",(str(variant_id),)).fetchall()
    if len(rows)!=1:return dict(status='insufficient_evidence',reason='No unique matched annotated allele available.')
    row=rows[0]
    if row[2]!=details.get('gene_symbol') or row[3]!=details.get('name'):return dict(status='insufficient_evidence',reason='Annotation does not match current details.')
    frame=frame_for(rows); p=predict_bundle(model,frame)[0]; winner=str(model['classes'][p.argmax()]); card=model_card()
    split=row[9]
    if split in ('train','validation'):
        sampled=bucket(f'biology-v1|{row[7]}|{row[8]}',5)==0
        split=('early_stopping' if bucket(f'step4-redo-stop|{row[7]}:{row[8]}',10)==0 else 'training') if sampled and split=='train' else 'validation' if sampled else 'outside_sampled_development'
    elif split=='test':split='internal_test' if bucket(f'genevista-annotation-v2-sample|{row[7]}|{row[8]}',10)!=0 else 'legacy_test_not_in_current_evaluation'
    return dict(status='available',model_id=MODEL_ID,most_probable_class=winner,predicted_class=winner,
        decision_policy=None,top_probability=float(p.max()),probabilities=[dict(class_name=str(c),probability=float(v)) for c,v in zip(model['classes'],p)],
        cohort_membership=split,allele=f'GRCh38 {row[7]}:{row[8]} {row[5]}>{row[6]}',
        disagrees_with_recorded=winner!=details.get('clinical_significance'),evaluation={k:card['test'][k] for k in ('accuracy','balanced_accuracy','macro_f1')},
        test_count=card['test_count'],scope=card['scope'],caution=card['upstream_overlap'],
        explanation=explain(frame,db,winner) if include_explanation else None)
