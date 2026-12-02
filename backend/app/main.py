"""Run from project root: python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000"""

import logging
import json
import os
import sqlite3
from pathlib import Path

from fastapi import FastAPI, HTTPException, Path as PathParameter, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .database import Database
from . import auth, assistant


from .research_progress import progress as research_progress
from .ensemble_prediction import predict as annotation_predict, model_card as annotation_model_card
from .tp53_evidence import evidence as tp53_evidence
from .brca1_mavedb import evidence as brca1_mavedb_evidence
from fastapi.staticfiles import StaticFiles

project_root = Path(__file__).resolve().parents[2]
database = Database(os.environ.get("GENEVISTA_DB", project_root / "data" / "app" / "genevista.sqlite"))
app = FastAPI(
    title="GeneVISTA API",
    version="0.1.0",
    description="Research five-class predictions, ranked disease annotation matches, and observed variant evidence.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Accept", "Content-Type", "X-GeneVISTA-Request"],
)


app.include_router(auth.router)
app.include_router(assistant.router)

def prediction_support(result):
    return {'clinical_class_probability':result['status']=='available',
            'disease_annotation_match_probability':result.get('diseases',{}).get('status')=='available',
            'disease_probability':False,
            'reason':'Model class and annotation-match estimates are research outputs; patient disease risk is not estimated.'}


@app.middleware("http")
async def workspace_access(request: Request, call_next):
    if request.method == 'POST' and request.url.path.startswith('/api/auth/'):
        if request.headers.get('x-genevista-request') != '1':
            return JSONResponse(status_code=403,content={'detail':'Missing request header.'})
    if auth.enabled() and request.url.path.startswith('/api/') and not request.url.path.startswith('/api/auth/'):
        if not auth.session(request):
            return JSONResponse(status_code=401,content={'detail':'Please sign in.'})
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    if request.url.path.startswith('/api/') or request.url.path in ('/', '/index.html'):
        response.headers['Cache-Control'] = 'no-store'
    return response

@app.exception_handler(sqlite3.Error)
async def database_error(request: Request, error: sqlite3.Error):
    logging.exception("Database access failed", exc_info=error)
    return JSONResponse(status_code=503, content={"detail": "The application database is unavailable. Check the server log and database path."})


@app.get("/api")
def root():
    return {"name": "GeneVISTA API", "docs": "/docs", "health": "/health"}


@app.get("/health")
def health():
    try:
        stats = database.stats()
    except (ValueError, KeyError) as error:
        raise HTTPException(status_code=503, detail="Database metadata is incompatible.") from error
    return {"status": "ok", "database": "ready", "latest_snapshot": stats["latest_snapshot"]}


@app.get("/api/stats")
def stats():
    return database.stats()


@app.get("/api/variants/search")
def search(
    q: str = Query(..., min_length=1, max_length=100, description="Exact gene symbol or numeric VariationID"),
    limit: int = Query(20, ge=1, le=100),
    after_id: int = Query(0, ge=0, le=9223372036854775807),
):
    try:
        result = database.search(q, limit, after_id)
        return result
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.get("/api/variants/{variation_id}/timeline")
def timeline(variation_id: int = PathParameter(..., ge=1, le=9223372036854775807)):
    result = database.timeline(variation_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Variant not found in the prepared timelines.")
    return result


@app.get("/api/variants/{variation_id}")
def detail(variation_id: int = PathParameter(..., ge=1, le=9223372036854775807)):
    result = database.detail(variation_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Variant not found in the prepared timelines.")
    if os.environ.get('GENEVISTA_ACTIVE_ONLY') != 'true':
        from .prediction import predict
        result['prediction'] = predict(result.get('latest_details'), variation_id)
        result['prediction_support'] = prediction_support(result['prediction'])
    return result


@app.get('/api/model/evaluation')
def model_evaluation():
    try:
        from .ranking import evaluation
        return evaluation()
    except FileNotFoundError as error:
        raise HTTPException(503,'Disease ranking model is not installed.') from error

@app.get('/api/variants/{variation_id}/ranking')
def disease_ranking(variation_id: int = PathParameter(...,ge=1,le=9223372036854775807)):
    record = database.detail(variation_id)
    if record is None: raise HTTPException(404,'Variant not found.')
    from .ranking import rank
    return rank(record['latest_details'])

@app.get('/api/model/prediction-evaluation')
def prediction_evaluation():
    try:
        from .prediction import bundle as prediction_bundle
        return prediction_bundle()['metadata']
    except FileNotFoundError as error:
        raise HTTPException(503,'The research prediction model is not installed.') from error

@app.get('/api/variants/{variation_id}/annotation-prediction')
def annotation_prediction(variation_id: int, explain: bool = False):
    record = database.detail(variation_id)
    if record is None:
        raise HTTPException(404, 'Variant not found.')
    return annotation_predict(record.get('latest_details'), variation_id, include_explanation=explain)

@app.get('/api/variants/{variation_id}/conditions')
def variant_conditions(variation_id: int = PathParameter(..., ge=1, le=9223372036854775807)):
    from .variant_conditions import evidence
    record=database.detail(variation_id)
    if record is None: raise HTTPException(404,'Variant not found.')
    return evidence(record.get('latest_details'),variation_id)

@app.get('/api/model/research-progress')
def model_research_progress():
    return research_progress()

@app.get('/api/model/annotation-evaluation')
def annotation_evaluation():
    return annotation_model_card()


@app.get('/api/model/latest-training-evaluation')
def latest_training_evaluation():
    directory = project_root / 'reports/biological_retuning_fresh_20261031'
    if not (directory / 'selection.json').is_file():
        return {'status': 'not_configured'}
    selection = json.loads((directory / 'selection.json').read_text())
    audit = json.loads((directory / 'data_audit.json').read_text())
    corrected_path = project_root / 'reports/biological_corrected_20261109/selection.json'
    corrected = json.loads(corrected_path.read_text()) if corrected_path.is_file() else None
    corrected_evaluation_path = corrected_path.parent / 'partition_evaluation.json'
    corrected_evaluation = json.loads(corrected_evaluation_path.read_text()) if corrected_evaluation_path.is_file() else None
    if corrected_evaluation and (not corrected or corrected_evaluation.get('status') != 'complete' or corrected_evaluation.get('model_sha256') != corrected['model_sha256']):
        raise HTTPException(503, 'Latest candidate evaluation does not match the selected model.')
    evaluation_path = directory / 'partition_evaluation.json'
    evaluation = json.loads(evaluation_path.read_text()) if evaluation_path.is_file() else None
    if evaluation and (evaluation.get('status') != 'complete' or
                       evaluation.get('model_sha256') != selection['model_sha256']):
        raise HTTPException(503, 'Partition evaluation does not match the selected model.')
    return {'status': 'available', 'model_id': 'biological_retuning_fresh_20261031',
            'validation': selection['selected'], 'data_audit': audit,
            'deployed': False, 'test_evaluated': evaluation is not None,
            'partition_evaluation': evaluation,
            'corrected_candidate': None if corrected is None else {
                'model_id': 'biological_corrected_20261109',
                'validation': corrected['selected'], 'deployed': annotation_model_card().get('model_id') == 'biological_corrected_20261109',
                'test_evaluated': corrected_evaluation is not None,
                'partition_evaluation': corrected_evaluation}}

@app.get('/api/variants/{variation_id}/tp53-evidence')
def variant_tp53_evidence(variation_id: int = PathParameter(..., ge=1, le=9223372036854775807)):
    record = database.detail(variation_id)
    if record is None:
        raise HTTPException(404, 'Variant not found.')
    return tp53_evidence(record.get('latest_details'))

@app.get('/api/variants/{variation_id}/brca1-evidence')
def variant_brca1_evidence(variation_id: int = PathParameter(..., ge=1, le=9223372036854775807)):
    record = database.detail(variation_id)
    if record is None:
        raise HTTPException(404, 'Variant not found.')
    return brca1_mavedb_evidence(record.get('latest_details'))

frontend_dist = Path(os.environ.get('GENEVISTA_FRONTEND_DIR', project_root / 'frontend/dist'))
if frontend_dist.exists():
    app.mount('/', StaticFiles(directory=frontend_dist,html=True),name='frontend')
