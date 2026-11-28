"""Chay tu goc repo: python -m uvicorn api.main:app --reload."""
from contextlib import asynccontextmanager
import csv
import logging
from pathlib import Path
import os

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from api.schemas import BatchInput, BatchResponse, EnergyInput, PredictionResponse
from src.predict import EnergyPredictor

logger = logging.getLogger(__name__)


def create_app(project_dir=None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        service = EnergyPredictor() if project_dir is None else EnergyPredictor(project_dir)
        if set(EnergyInput.model_fields) != set(service.raw_features):
            raise RuntimeError("api/schemas.py khong khop RAW_FEATURES cua mo hinh.")
        app.state.predictor = service
        yield
        del app.state.predictor

    app = FastAPI(
        title="SmartEnergy AI", version="1.0.0", lifespan=lifespan,
        description="Uoc luong Appliances tu cam bien cung thoi diem, don vi Wh trong khoang 10 phut.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ],
        allow_origin_regex=os.getenv("SMARTENERGY_CORS_ORIGIN_REGEX"),
        allow_credentials=True,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.get("/health", tags=["System"])
    def health(request: Request):
        return {"status": "ok", "model_loaded": True, "model": request.app.state.predictor.model_name}

    @app.get("/model-info", tags=["System"])
    def model_info(request: Request):
        return request.app.state.predictor.model_info()

    def predict_rows(request: Request, rows: list[dict]):
        try:
            return request.app.state.predictor.predict(rows)
        except Exception as exc:
            logger.exception("Pipeline prediction failed")
            raise HTTPException(status_code=500, detail="Khong the du doan. Kiem tra log API va bo file mo hinh.") from exc

    @app.post("/predict", response_model=PredictionResponse, tags=["Prediction"])
    def predict(payload: EnergyInput, request: Request):
        predictor = request.app.state.predictor
        predictions = predict_rows(request, [payload.model_dump()])
        return PredictionResponse(
            prediction_wh=predictions[0],
            model=predictor.model_name,
            model_version=predictor.model_info()["model_version"],
        )

    @app.post("/predict/batch", response_model=BatchResponse, tags=["Prediction"])
    def predict_batch(payload: BatchInput, request: Request):
        predictor = request.app.state.predictor
        predictions = predict_rows(request, [row.model_dump() for row in payload.records])
        return BatchResponse(
            predictions_wh=predictions,
            count=len(predictions),
            model=predictor.model_name,
            model_version=predictor.model_info()["model_version"],
        )

    @app.get("/reports/summary", tags=["Reports"])
    def reports_summary(request: Request):
        root = Path(project_dir) if project_dir is not None else Path(__file__).resolve().parents[1]

        def read_csv(relative_path: str) -> list[dict]:
            path = root / relative_path
            if not path.is_file():
                return []
            with path.open("r", encoding="utf-8-sig", newline="") as handle:
                return list(csv.DictReader(handle))

        predictor = request.app.state.predictor
        return {
            "model": predictor.model_info(),
            "validation_ranking": read_csv("reports/model_comparison/validation_ranking.csv"),
            "test_metrics": read_csv("reports/model_comparison/test_metrics.csv"),
            "split_summary": read_csv("reports/split_summary.csv"),
            "feature_importance": read_csv("reports/tv4_gradient_boosting/importance.csv"),
            "dataset": {
                "name": "UCI Appliances Energy Prediction",
                "target": "Appliances",
                "unit": "Wh trong moi khoang ghi nhan 10 phut",
                "rows": 19735,
                "raw_feature_count": 25,
                "model_feature_count": 27,
                "excluded_columns": ["Appliances", "lights", "rv1", "rv2"],
            },
        }

    return app


app = create_app()
