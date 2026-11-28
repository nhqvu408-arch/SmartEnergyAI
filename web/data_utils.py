"""Chuan hoa CSV cho API; khong fit, khong tinh lai chi so Test."""
from datetime import datetime
from io import StringIO
import csv
import math

import pandas as pd

NUMERIC_FEATURES = ([f"T{i}" for i in range(1, 10)] + [f"RH_{i}" for i in range(1, 10)]
    + ["T_out", "Press_mm_hg", "RH_out", "Windspeed", "Visibility", "Tdewpoint"])
RAW_FEATURES = ["date"] + NUMERIC_FEATURES
EXAMPLE = {"date": "2016-05-08 12:00:00", **{f"T{i}": 21.0 for i in range(1, 10)},
    **{f"RH_{i}": 45.0 for i in range(1, 10)}, "T_out": 15.0,
    "Press_mm_hg": 755.0, "RH_out": 65.0, "Windspeed": 3.0,
    "Visibility": 40.0, "Tdewpoint": 8.0}
MAX_ROWS = 50000
MAX_BYTES = 20 * 1024 * 1024


class InputError(ValueError):
    pass


def clean_date(value):
    if not isinstance(value, str):
        raise InputError("Thời gian phải là chuỗi YYYY-MM-DD HH:MM:SS.")
    value = value.strip()
    try:
        if len(value) < 19 or value[10] not in {" ", "T"}:
            raise ValueError
        dt = datetime.fromisoformat(value)
        if dt.tzinfo is not None or not 1678 <= dt.year <= 2261:
            raise ValueError
    except ValueError as exc:
        raise InputError("Ngày giờ không hợp lệ; dùng YYYY-MM-DD HH:MM:SS, không kèm múi giờ.") from exc
    return dt.isoformat(sep=" ")


def read_csv_input(content: bytes):
    if len(content) > MAX_BYTES:
        raise InputError("CSV vượt giới hạn 20 MB.")
    try:
        text = content.decode("utf-8-sig")
    except UnicodeError as exc:
        raise InputError("Lưu CSV bằng UTF-8 rồi tải lại.") from exc
    if not text.strip():
        raise InputError("CSV đang trống.")
    try:
        first_line = text.splitlines()[0]
        sep = csv.Sniffer().sniff(first_line, delimiters=",;\t").delimiter
        reader = csv.reader(StringIO(text), delimiter=sep, strict=True)
        headers = [name.strip() for name in next(reader)]
        if len(headers) != len(set(headers)):
            raise InputError("CSV có tên cột trùng nhau sau khi bỏ khoảng trắng.")
        rows = []
        for row_number, values in enumerate(reader, start=1):
            if row_number > MAX_ROWS:
                raise InputError("Mỗi lượt hỗ trợ tối đa 50.000 bản ghi.")
            if len(values) != len(headers):
                raise InputError(f"Bản ghi {row_number} có số ô khác dòng tiêu đề; kiểm tra dấu phân cách hoặc dòng trống.")
            rows.append(values)
        frame = pd.DataFrame(rows, columns=headers)
    except InputError:
        raise
    except (ValueError, csv.Error, pd.errors.ParserError, pd.errors.EmptyDataError) as exc:
        raise InputError("Không đọc được CSV. Kiểm tra dòng tiêu đề và dấu phân cách phẩy, chấm phẩy hoặc tab.") from exc
    if frame.empty:
        raise InputError("CSV chỉ có tiêu đề, chưa có bản ghi.")
    if len(frame) > MAX_ROWS:
        raise InputError("Mỗi lượt hỗ trợ tối đa 50.000 bản ghi.")
    missing = [col for col in RAW_FEATURES if col not in frame]
    if missing:
        raise InputError("CSV thiếu cột: " + ", ".join(missing))
    reserved = {"predicted_wh", "prediction_model", "prediction_model_version"}.intersection(frame.columns)
    if reserved:
        raise InputError("CSV đã có cột kết quả (" + ", ".join(sorted(reserved)) + "). Dùng CSV đầu vào ban đầu.")
    records = []
    empty_count = 0
    for index, row in enumerate(frame.loc[:, RAW_FEATURES].itertuples(index=False, name=None), start=2):
        record = {}
        try:
            record["date"] = clean_date(row[0])
            for name, value in zip(NUMERIC_FEATURES, row[1:]):
                value = value.strip()
                if value == "" or value.lower() == "null":
                    record[name] = None
                    empty_count += 1
                else:
                    number = float(value)
                    if not math.isfinite(number):
                        raise InputError(f"{name} phải là số hữu hạn hoặc ô trống.")
                    record[name] = number
        except (ValueError, TypeError) as exc:
            raise InputError(f"Bản ghi {index-1} (không tính tiêu đề): {exc}") from exc
        records.append(record)
    return frame, records, empty_count


def template_csv():
    return pd.DataFrame([EXAMPLE], columns=RAW_FEATURES).to_csv(index=False).encode("utf-8-sig")


def build_results(frame, predictions, model_name, model_version):
    if len(frame) != len(predictions):
        raise InputError("Số kết quả không khớp số dòng đầu vào.")
    result = frame.copy()
    result["predicted_wh"] = predictions
    result["prediction_model"] = model_name
    result["prediction_model_version"] = model_version
    return result
