"""Kiem tra API dang chay bang thu vien chuan Python."""
from pathlib import Path
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
BASE = "http://127.0.0.1:8001"


def call(path, payload=None):
    body = None if payload is None else json.dumps(payload, allow_nan=False).encode()
    request = Request(BASE + path, data=body, headers={"Content-Type": "application/json"})
    try:
        with urlopen(request, timeout=30) as response:
            return response.status, json.load(response)
    except HTTPError as exc:
        return exc.code, json.load(exc)


sample = json.loads((ROOT / "examples/predict_request.json").read_text(encoding="utf-8-sig"))
status, health = call("/health")
assert status == 200 and health["model_loaded"] is True
print("PASS: /health")
status, info = call("/model-info")
assert status == 200 and len(info["raw_features"]) == 25
print("PASS: /model-info")
status, single = call("/predict", sample)
assert status == 200, single
assert single["model_version"] == info["model_version"], single
print("PASS: /predict", single)
status, batch = call("/predict/batch", {"records": [sample, sample]})
assert status == 200 and batch["count"] == 2, batch
assert batch["predictions_wh"] == [single["prediction_wh"]] * 2
assert batch["model"] == single["model"] and batch["model_version"] == single["model_version"], batch
print("PASS: /predict/batch")
invalid = dict(sample)
del invalid["T1"]
assert call("/predict", invalid)[0] == 422
assert call("/predict", dict(sample, date="khong-phai-ngay"))[0] == 422
assert call("/predict", dict(sample, Appliances=100))[0] == 422
assert call("/predict", dict(sample, T1=True))[0] == 422
assert call("/predict/batch", {"records": []})[0] == 422
assert call("/predict", dict(sample, T1=None))[0] == 200
print("PASS: thieu cot, sai ngay, thua cot, boolean, batch rong; chap nhan null cam bien")
