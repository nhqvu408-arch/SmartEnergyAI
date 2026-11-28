"""Hop dong du lieu cho giao dien Streamlit va API."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, ValidationInfo, field_validator

EXAMPLE = {
    "date": "2016-05-08 12:00:00",
    **{f"T{i}": 21.0 for i in range(1, 10)},
    **{f"RH_{i}": 45.0 for i in range(1, 10)},
    "T_out": 15.0, "Press_mm_hg": 755.0, "RH_out": 65.0,
    "Windspeed": 3.0, "Visibility": 40.0, "Tdewpoint": 8.0,
}


class EnergyInput(BaseModel):
    model_config = ConfigDict(extra="forbid", json_schema_extra={"example": EXAMPLE})

    date: str = Field(description="Thoi gian cam bien, YYYY-MM-DD HH:MM:SS; khong kem mui gio.")
    T1: FiniteFloat | None
    T2: FiniteFloat | None
    T3: FiniteFloat | None
    T4: FiniteFloat | None
    T5: FiniteFloat | None
    T6: FiniteFloat | None
    T7: FiniteFloat | None
    T8: FiniteFloat | None
    T9: FiniteFloat | None
    RH_1: FiniteFloat | None
    RH_2: FiniteFloat | None
    RH_3: FiniteFloat | None
    RH_4: FiniteFloat | None
    RH_5: FiniteFloat | None
    RH_6: FiniteFloat | None
    RH_7: FiniteFloat | None
    RH_8: FiniteFloat | None
    RH_9: FiniteFloat | None
    T_out: FiniteFloat | None
    Press_mm_hg: FiniteFloat | None
    RH_out: FiniteFloat | None
    Windspeed: FiniteFloat | None
    Visibility: FiniteFloat | None
    Tdewpoint: FiniteFloat | None

    @field_validator("date")
    @classmethod
    def check_date(cls, value: str) -> str:
        try:
            if len(value) < 19 or value[10] not in (" ", "T"):
                raise ValueError
            parsed = datetime.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("date phai co dang YYYY-MM-DD HH:MM:SS.") from exc
        if parsed.tzinfo is not None:
            raise ValueError("date phai la gio dia phuong, khong kem mui gio.")
        if not 1678 <= parsed.year <= 2261:
            raise ValueError("date nam ngoai khoang thoi gian duoc ho tro.")
        return parsed.isoformat(sep=" ")

    @field_validator("*", mode="before")
    @classmethod
    def reject_boolean_sensor(cls, value, info: ValidationInfo):
        if info.field_name != "date" and isinstance(value, bool):
            raise ValueError("Gia tri cam bien phai la so hoac null, khong phai boolean.")
        return value


class BatchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    records: list[EnergyInput] = Field(min_length=1, max_length=1000)


class PredictionResponse(BaseModel):
    prediction_wh: FiniteFloat
    model: str
    model_version: str
    target: str = "Appliances"
    unit: str = "Wh per 10-minute interval"


class BatchResponse(BaseModel):
    predictions_wh: list[FiniteFloat]
    count: int
    model: str
    model_version: str
    target: str = "Appliances"
    unit: str = "Wh per 10-minute interval"
