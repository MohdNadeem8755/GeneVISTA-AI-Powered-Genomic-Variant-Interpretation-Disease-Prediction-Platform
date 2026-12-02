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
