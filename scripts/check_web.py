"""Chay tu repo: .venv-web/Scripts/python.exe scripts/check_web.py."""
from pathlib import Path
import argparse
import os
import sys

PROJECT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_DIR))
from web.client import EnergyAPI
from web.data_utils import EXAMPLE, InputError, build_results, read_csv_input, template_csv


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--api-url", default="http://127.0.0.1:8001")
    args = parser.parse_args()
    frame, records, empty = read_csv_input(template_csv())
    assert len(frame) == 1 and records[0] == EXAMPLE and empty == 0
    for bad in [b"", b"date,T1\n2016-05-08 12:00:00,21\n",
                template_csv().replace(b"2016-05-08", b"khong-phai-ngay")]:
        try:
            read_csv_input(bad)
        except InputError:
            pass
        else:
            raise AssertionError("CSV khong hop le da duoc chap nhan")
    print("PASS: CSV mau va cac loi cot/ngay/tep rong")
    api = EnergyAPI(args.api_url)
    api.health()
    info = api.model_info()
    single = api.predict(records[0], expected_version=info["model_version"])
    predictions, model = api.predict_batch(records*2, expected_version=info["model_version"])
    assert predictions == [single["prediction_wh"]]*2
    result = build_results(frame, predictions[:1], model, info["model_version"])
    assert "predicted_wh" in result and len(result) == 1
    print("PASS: GUI client goi API don/lo, giu dung ket qua va thu tu")
    os.environ["SMARTENERGY_API_URL"] = args.api_url
    from streamlit.testing.v1 import AppTest
    at = AppTest.from_file(str(PROJECT_DIR/"web/app.py"), default_timeout=30).run()
    assert not at.exception, str(at.exception)
    submit = next(b for b in at.button if b.label == "Dự đoán điện năng")
    submit.click().run(timeout=30)
    assert not at.exception, str(at.exception)
    assert "single_result" in at.session_state
    assert abs(at.session_state["single_result"]["response"]["prediction_wh"]-single["prediction_wh"]) < 1e-9
    print("PASS: Streamlit AppTest mo giao dien va gui form du doan")


if __name__ == "__main__":
    main()
