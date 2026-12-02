"""Export trained CatBoost members once while building the deployment image."""
from pathlib import Path
import hashlib
import json
import joblib
import numpy as np

run = Path("reports/biological_corrected_20261109")
source = run / "selected.joblib"
digest = hashlib.file_digest(source.open("rb"), "sha256").hexdigest()
assert digest == json.loads((run / "selection.json").read_text())["model_sha256"]
model = joblib.load(source)
members = []
for index, member in enumerate(model["models"]):
    path = run / f"member-{index}.cbm"
    original = member["classifier"]
    original.save_model(str(path))
    restored = type(original)().load_model(str(path))
    row = ["__MISSING__" if col in member["categorical"] else 0.0 for col in member["columns"]]
    np.testing.assert_allclose(restored.predict_proba([row]), original.predict_proba([row]), atol=1e-12)
    members.append(dict(columns=member["columns"], categorical=member["categorical"], path=path.name))
manifest = dict(classes=model["classes"].tolist(), weights=model["weights"], metadata=model["metadata"], models=members)
(run / "native.json").write_text(json.dumps(manifest))

# Cache only model inputs for the fixed demo cohort. Inference stays live.
import gzip
import sys
import sqlite3
from datetime import date
import pandas as pd
sys.path.insert(0,str(Path.cwd()))
from src.biological_features import enrich, clingen_index, gene_context
from src.variant_feature_revision import revised_base_matrix
meta=json.loads(Path('data/processed/biological_features_20261029/report.json').read_text())
paths={k:Path('data/processed')/v['path'].replace(chr(92),'/').split('/')[-1] for k,v in meta['sources'].items()}
index=clingen_index(paths['clingen'],date.fromisoformat(meta['cutoff']))
contexts={g:gene_context(g,index) for g in index}
brca=json.load(gzip.open(paths['brca1'],'rt'))
tp53=json.load(gzip.open(paths['tp53'],'rt'))
with sqlite3.connect('data/processed/annotation_v3/full_cohort.sqlite') as db, sqlite3.connect(run/'frames.sqlite') as cache:
    cache.execute('CREATE TABLE IF NOT EXISTS frames(key TEXT PRIMARY KEY,value TEXT)')
    rows=db.execute('SELECT NULL,a.scores,v.gene,v.name,v.variant_type,v.ref,v.alt FROM variants v JOIN annotations a USING(chrom,pos,ref,alt)').fetchall()
    base=revised_base_matrix(rows)
    extra=pd.DataFrame([enrich(r[2],r[3],json.loads(r[1]),contexts,brca,tp53) for r in rows]).reindex(columns=meta['numeric']+meta['categorical'])
    frame=pd.concat([base.drop(columns=[c for c in extra if c in base]),extra],axis=1)
    cache.executemany('INSERT OR REPLACE INTO frames VALUES (?,?)',[(json.dumps(list(r[1:7])),json.dumps(v)) for r,v in zip(rows,frame.to_dict('records'))])
