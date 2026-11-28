"""HTTP client doc lap voi moi truong huan luyen mo hinh."""
import json
import math
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


class APIError(Exception):
    pass


def normalize_base_url(value: str) -> str:
    value = value.strip().rstrip("/")
    try:
        parsed = urlsplit(value)
        port = parsed.port
    except ValueError as exc:
        raise APIError("Cổng API không hợp lệ.") from exc
    if (parsed.scheme not in {"http", "https"} or not parsed.hostname
            or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path not in {"", "/"}):
        raise APIError("Nhập địa chỉ gốc API, ví dụ http://127.0.0.1:8001, không kèm /docs.")
    return value


class EnergyAPI:
    def __init__(self, base_url: str, timeout: float = 30):
        self.base_url = normalize_base_url(base_url)
        self.timeout = timeout

    def request(self, path: str, payload=None):
        body = None if payload is None else json.dumps(payload, allow_nan=False).encode("utf-8")
        req = Request(self.base_url + path, data=body, headers={"Content-Type": "application/json"})
        try:
            with urlopen(req, timeout=self.timeout) as response:
                result = json.load(response)
        except HTTPError as exc:
            try:
                detail = json.load(exc).get("detail", "")
            except (ValueError, AttributeError):
                detail = "Máy chủ không trả thông báo lỗi dạng JSON."
            if isinstance(detail, list):
                detail = "; ".join(".".join(map(str, item.get("loc", []))) + ": " + item.get("msg", "Dữ liệu không hợp lệ") for item in detail[:5])
            raise APIError(f"API trả HTTP {exc.code}: {str(detail)[:1200]}") from exc
        except (URLError, TimeoutError, ConnectionError, OSError) as exc:
            raise APIError("Không kết nối được API. Kiểm tra terminal FastAPI và địa chỉ cổng 8001.") from exc
        except (ValueError, UnicodeError) as exc:
            raise APIError("Địa chỉ này không trả dữ liệu JSON của SmartEnergy AI.") from exc
        if not isinstance(result, dict):
            raise APIError("Phản hồi API không đúng định dạng SmartEnergy AI.")
        return result

    def health(self):
        response = self.request("/health")
        if response.get("status") != "ok" or response.get("model_loaded") is not True:
            raise APIError("API chưa nạp mô hình SmartEnergy AI. Kiểm tra đúng cổng 8001.")
        return response

    def model_info(self):
        response = self.request("/model-info")
        expected = {"model", "raw_features", "model_features", "validation_metrics", "test_metrics", "model_version"}
        if not expected.issubset(response):
            raise APIError("Thông tin mô hình không đúng hợp đồng API SmartEnergy AI.")
        return response

    @staticmethod
    def check_predictions(values, count):
        if not isinstance(values, list) or len(values) != count:
            raise APIError("Số dự đoán API trả về không khớp số bản ghi đã gửi.")
        if any(isinstance(v, bool) or not isinstance(v, (float, int)) or not math.isfinite(v) for v in values):
            raise APIError("API trả giá trị dự đoán không hợp lệ.")
        return [float(v) for v in values]

    def check_version(self, expected_version):
        if expected_version is not None and self.model_info()["model_version"] != expected_version:
            raise APIError("Phiên bản mô hình đã đổi. Bấm Kiểm tra kết nối rồi dự đoán lại.")

    def predict(self, record, expected_version=None):
        self.check_version(expected_version)
        result = self.request("/predict", record)
        self.check_predictions([result.get("prediction_wh")], 1)
        if not isinstance(result.get("model"), str):
            raise APIError("Phản hồi thiếu tên mô hình.")
        self.check_version(expected_version)
        return result

    def predict_batch(self, records, on_progress=None, chunk_size=300, expected_version=None):
        if not records:
            raise APIError("Cần ít nhất một bản ghi.")
        if not 1 <= chunk_size <= 1000:
            raise ValueError("chunk_size must be between 1 and 1000")
        predictions = []
        model_name = None
        for start in range(0, len(records), chunk_size):
            self.check_version(expected_version)
            batch = records[start:start+chunk_size]
            result = self.request("/predict/batch", {"records": batch})
            values = self.check_predictions(result.get("predictions_wh"), len(batch))
            if result.get("count") != len(batch) or not isinstance(result.get("model"), str):
                raise APIError("Phản hồi dự đoán theo lô không đúng hợp đồng.")
            if model_name is not None and result["model"] != model_name:
                raise APIError("Mô hình đã thay đổi giữa các lô. Hãy gửi lại khi API ổn định.")
            model_name = result["model"]
            predictions.extend(values)
            if on_progress:
                on_progress(len(predictions), len(records))
        self.check_version(expected_version)
        return predictions, model_name
