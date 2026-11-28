"""Nap pipeline Notebook 05 va du doan, khong huan luyen lai."""
from pathlib import Path
import hashlib
import json
import platform

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.pipeline import Pipeline

from src.preprocessing import RAW_FEATURES

PROJECT_DIR = Path(__file__).resolve().parents[1]


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class EnergyPredictor:
    def __init__(self, project_dir: Path = PROJECT_DIR):
        root = Path(project_dir)
        model_path = root / "models/best_model.joblib"
        metadata_path = root / "models/best_model_metadata.json"
        schema_path = root / "models/feature_schema.json"
        for path in [model_path, metadata_path, schema_path]:
            if not path.is_file():
                raise RuntimeError(f"Thieu {path.name}. Chay Notebook 05 va giu cac file ban giao trong models/.")
        self.metadata = json.loads(metadata_path.read_text(encoding="utf-8-sig"))
        self.schema = json.loads(schema_path.read_text(encoding="utf-8-sig"))
        self.raw_features = list(RAW_FEATURES)
        if self.schema["raw_features"] != self.raw_features or self.metadata["raw_features"] != self.raw_features:
            raise RuntimeError("Schema va RAW_FEATURES khong khop. Dung bo file ban giao tu cung mot lan chay Notebook 05.")
        output_hashes = {key.replace("\\", "/"): value for key, value in self.metadata.get("output_hashes", {}).items()}
        input_hashes = {key.replace("\\", "/"): value for key, value in self.metadata.get("inputs", {}).items()}
        for path in [model_path, schema_path]:
            relative = path.relative_to(root).as_posix()
            expected = output_hashes.get(relative)
            if not expected or file_hash(path) != expected:
                raise RuntimeError(f"{path.name} khong khop metadata Notebook 05. Khoi phuc dung bo file ban giao.")
        source_key = "src/preprocessing.py"
        expected_source = input_hashes.get(source_key)
        if expected_source and file_hash(root / source_key) != expected_source:
            raise RuntimeError("src/preprocessing.py da thay doi sau khi dong goi mo hinh. Khoi phuc ban dung trong Notebook 05.")
        actual_versions = {"numpy": np.__version__, "pandas": pd.__version__,
                           "scikit_learn": sklearn.__version__, "joblib": joblib.__version__}
        trained_versions = self.metadata.get("versions", {})
        mismatch = [f"{name}: can {trained_versions[name]}, dang co {actual}"
                    for name, actual in actual_versions.items()
                    if name in trained_versions and trained_versions[name] != actual]
        trained_python = trained_versions.get("python", "")
        if trained_python and trained_python.split(".")[:2] != platform.python_version().split(".")[:2]:
            mismatch.append(f"Python: can {trained_python}, dang co {platform.python_version()}")
        if mismatch:
            raise RuntimeError("Moi truong khac voi luc huan luyen. Dung lai .venv cua Notebook 05. " + "; ".join(mismatch))
        self.pipeline = joblib.load(model_path)
        if not isinstance(self.pipeline, Pipeline) or "model" not in self.pipeline.named_steps:
            raise RuntimeError("best_model.joblib phai chua toan bo pipeline.")
        self.model_name = type(self.pipeline.named_steps["model"]).__name__
        if self.model_name != self.metadata["selected_model"]:
            raise RuntimeError("Loai mo hinh khong khop metadata.")

    def predict(self, records: list[dict]) -> list[float]:
        if not records:
            raise ValueError("Can it nhat mot ban ghi.")
        for row in records:
            if set(row) != set(self.raw_features):
                raise ValueError("Ban ghi phai co dung cac cot RAW_FEATURES.")
        frame = pd.DataFrame.from_records(records, columns=self.raw_features)
        frame["date"] = pd.to_datetime(frame["date"], errors="raise")
        for name in self.raw_features:
            if name != "date":
                frame[name] = pd.to_numeric(frame[name], errors="raise").astype(float)
        result = np.asarray(self.pipeline.predict(frame), dtype=float)
        if result.shape != (len(records),) or not np.isfinite(result).all():
            raise RuntimeError("Mo hinh tra ve du doan khong hop le.")
        return result.tolist()

    def model_info(self) -> dict:
        return {
            "model": self.model_name,
            "target": "Appliances",
            "unit": "Wh per 10-minute interval",
            "task": "same-time regression",
            "fit_data": self.metadata["fit_data"],
            "raw_features": self.raw_features,
            "model_features": self.schema["model_features"],
            "validation_metrics": self.metadata["selected_validation_metrics"],
            "test_metrics": self.metadata["test_metrics"],
            "model_version": self.metadata["evaluation_fingerprint"][:12],
            "created_at_utc": self.metadata["created_at_utc"],
        }
