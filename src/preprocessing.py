import numpy as np
import pandas as pd

from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler


NUMERIC_FEATURES = (
    [f"T{i}" for i in range(1, 10)]
    + [f"RH_{i}" for i in range(1, 10)]
    + [
        "T_out",
        "Press_mm_hg",
        "RH_out",
        "Windspeed",
        "Visibility",
        "Tdewpoint",
    ]
)

RAW_FEATURES = ["date"] + NUMERIC_FEATURES


def make_features(data):
    """Chon cam bien va tao dac trung thoi gian."""
    missing_columns = [
        column for column in RAW_FEATURES
        if column not in data.columns
    ]

    if missing_columns:
        raise ValueError(f"Thieu cot dau vao: {missing_columns}")

    dates = pd.to_datetime(data["date"], errors="raise")

    if dates.isna().any():
        raise ValueError("Cot date co gia tri thieu.")

    features = (
        data.loc[:, NUMERIC_FEATURES]
        .apply(pd.to_numeric, errors="raise")
        .copy()
    )

    if np.isinf(features.to_numpy(dtype=float)).any():
        raise ValueError("Du lieu cam bien co gia tri vo cuc.")

    features["hour"] = dates.dt.hour + dates.dt.minute / 60
    features["day_of_week"] = dates.dt.dayofweek
    features["month"] = dates.dt.month

    return features


def build_preprocessor():
    """Tao pipeline moi cho moi lan huan luyen."""
    return Pipeline([
        (
            "features",
            FunctionTransformer(make_features, validate=False),
        ),
        (
            "imputer",
            SimpleImputer(
                strategy="median",
                keep_empty_features=True,
            ),
        ),
        ("scaler", StandardScaler()),
    ])