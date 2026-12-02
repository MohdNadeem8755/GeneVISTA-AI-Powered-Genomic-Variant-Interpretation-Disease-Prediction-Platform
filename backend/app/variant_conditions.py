"""Exact recorded variant-condition associations, separate from ML estimates."""
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path
DB=Path(__file__).resolve().parents[2]/'data/app/variant_conditions.sqlite'
PLACEHOLDERS={'','-','not provided','not specified','not reported','unknown','allhighlypenetrant'}

def condition_groups(names,ids):
    names=names.split('|'); groups=ids.split('|');aligned=len(names)==len(groups)
    result=[];omitted=0
    for i,name in enumerate(names):
        name=name.strip()
        if name.lower() in PLACEHOLDERS:omitted+=1;continue
        result.append({'name':name,'identifiers':groups[i].split(',') if aligned and groups[i] else []})
    return result,omitted,aligned

def evidence(details,variant_id,database=DB):
    if not database.is_file():return {'status':'not_configured','reason':'Variant-condition lookup is not installed.'}
    if not details:return {'status':'unavailable','reason':'No retained variant details are available.'}
    with closing(sqlite3.connect(database.as_uri()+'?mode=ro',uri=True)) as con:
        con.row_factory=sqlite3.Row
        metadata={k:json.loads(v) for k,v in con.execute('SELECT key,value FROM metadata')}
        rows=con.execute('SELECT * FROM records WHERE variation_id=? AND name=? AND gene=?',(variant_id,details.get('name'),details.get('gene_symbol'))).fetchall()
    if metadata.get('status')!='ready':return {'status':'not_ready','reason':'Lookup preparation is incomplete.'}
    if details.get('snapshot') and details['snapshot']!=metadata['snapshot']:
        return {'status':'unavailable','reason':'Variant details and condition lookup have different releases.'}
    associations={};sources=[];omitted=0
    for row in rows:
        groups,missing,aligned=condition_groups(row['conditions'],row['condition_ids']);omitted+=missing
        source={'index':len(sources)+1,'aggregate_classification':row['classification'],'review_status':row['review'],'last_evaluated':row['evaluated'],
            'rcv_accessions':re.findall(r'RCV\d+(?:\.\d+)?',row['rcv']), 'identifier_alignment':aligned,
            'allele':f"GRCh38 {row['chrom']}:{row['pos']} {row['ref']}>{row['alt']}"}
        sources.append(source)
        for group in groups:
            key=group['name'].casefold()
            item=associations.setdefault(key,{'disease_name':group['name'],'identifiers':[],'source_records':[],'risk_probability':None})
            item['identifiers']=sorted(set(item['identifiers']+group['identifiers']))
            item['source_records'].append(source['index'])
    return {'status':'available' if associations else 'insufficient_evidence','variation_id':variant_id,
        'gene':details.get('gene_symbol'),'snapshot':metadata['snapshot'],'items':list(associations.values()),'sources':sources,
        'omitted_unspecified_conditions':omitted,'matched_records':len(rows),
        'source_url':f'https://www.ncbi.nlm.nih.gov/clinvar/variation/{variant_id}/',
        'reason':None if associations else 'No specific condition is recorded for this exact variant in this release. This does not rule out disease association.',
        'scope':'Conditions reported for this exact ClinVar variant. A listed condition is not proof the variant causes it; benign and conflicting records can also carry condition annotations.',
        'classification_scope':'Classification and review status below apply to the source variant record, not necessarily to every listed condition. Open the source condition records for disease-specific assertions.',
        'risk_status':'Not estimated: this dataset contains annotations, not patient outcomes, follow-up or validated penetrance estimates.'}
