"""Model-agnostic, sampled permutation Shapley explanations (no refitting)."""
from functools import lru_cache
from contextlib import closing
import sqlite3
import numpy as np
from src.balanced_annotation import enhanced_matrix
from src.train_annotation_candidates import matrix


@lru_cache(maxsize=4)
def training_reference(database, modified, features, vocab):
    # Deterministic locus subsample; labels are never selected or used.
    with closing(sqlite3.connect(database + '?mode=ro', uri=True)) as con:
        rows = con.execute('''SELECT NULL,a.scores,v.gene,v.name,v.variant_type
            FROM variants v JOIN annotations a USING(chrom,pos,ref,alt)
            WHERE v.split='train' AND (CAST(v.pos AS INTEGER) % 997)=0
            ORDER BY v.chrom,v.pos,v.ref,v.alt LIMIT 24''').fetchall()
    if not rows:
        raise ValueError('No training reference records available.')
    return enhanced_matrix(rows, features, dict(vocab)) if vocab else matrix(rows, features)


def permutation_contributions(predict, x, reference, seed=42):
    """Average random-order marginal contributions; telescopes for every path."""
    rng = np.random.default_rng(seed)
    paths = []
    orders = []
    # One forward/reverse permutation pair per reference record.
    for baseline in reference:
        order = rng.permutation(len(x))
        for permutation in (order, order[::-1]):
            current = baseline.copy()
            path = [current.copy()]
            for column in permutation:
                current[column] = x[column]
                path.append(current.copy())
            paths.extend(path)
            orders.append(permutation)
    values = np.asarray(predict(np.asarray(paths))).reshape(len(orders), len(x)+1, -1)
    contributions = np.zeros((len(x), values.shape[-1]))
    for order, differences in zip(orders, np.diff(values, axis=1)):
        contributions[order] += differences
    return values[:, 0].mean(axis=0), contributions / len(orders)


def explain(model, inputs, database, winner):
    features = tuple(model['features'])
    vocab = tuple(sorted(model.get('gene_vocab', {}).items()))
    reference = training_reference(database.as_uri(), database.stat().st_mtime_ns, features, vocab)
    baseline, contributions = permutation_contributions(model['classifier'].predict_proba, inputs[0], reference)
    names = list(features) + (['gene_identity'] if vocab else [])
    classes = list(model['classifier'].classes_)
    index = classes.index(winner)
    probability = float(model['classifier'].predict_proba(inputs)[0, index])
    rows = []
    reverse_vocab = {v: k for k, v in vocab}
    for i, name in enumerate(names):
        value = inputs[0, i]
        display = None if not np.isfinite(value) else float(value)
        if name == 'gene_identity' and display is not None:
            display = reverse_vocab.get(int(value), 'Unknown gene')
        rows.append({'feature': name, 'value': display, 'contribution': float(contributions[i, index])})
    rows.sort(key=lambda row: -abs(row['contribution']))
    return {'status': 'available', 'method': 'Sampled permutation Shapley',
        'explained_class': winner, 'baseline_probability': float(baseline[index]),
        'predicted_probability': probability, 'features': rows,
        'reference_count': len(reference), 'permutation_paths': 2*len(reference),
        'additivity_error': float(abs(baseline[index] + contributions[:, index].sum() - probability)),
        'scope': 'Explains the active calibrated annotation model probability, before its class-balancing decision rule. Positive values increase this class probability relative to the reference; negative values reduce it.',
        'limitations': 'Approximate contributions using 24 or fewer deterministic training reference records, not the whole dataset. Correlated features and artificial feature combinations can affect attribution. Missing values can also influence predictions. This describes model behavior, not biological causation or clinical evidence.'}
