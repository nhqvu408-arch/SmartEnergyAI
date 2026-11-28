# FastAPI cho SmartEnergy AI — TV3

Bộ mã bổ sung API để Streamlit gọi pipeline cuối của Notebook 05. Dự đoán giữ nguyên giá trị pipeline; không huấn luyện lại, không cắt giá trị hay thay đổi mô hình để làm đẹp kết quả.

## 1. Chuẩn bị và chép file

Lưu Notebook 05 và commit/push kết quả. Tạo Pull Request vào main, merge, rồi chạy từ terminal tại gốc SmartEnergyAI:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feat/tv3-fastapi
```

Giải nén và chép nội dung thư mục SmartEnergyAI_FastAPI vào repo, gộp các thư mục api/, src/, scripts/, docs/, examples/. Nếu api/main.py, api/schemas.py hoặc src/predict.py đã có code riêng cần giữ, xem diff hoặc sao lưu trước khi thay bằng bản này. Giữ nguyên src/__init__.py, src/preprocessing.py, dữ liệu và các file mô hình. Không thay cả thư mục src bằng thư mục trong gói.

Các file cần có từ Notebook 05:

- models/best_model.joblib
- models/best_model_metadata.json
- models/feature_schema.json
- src/preprocessing.py và src/__init__.py của nhóm

Các file được thêm/cập nhật: api/__init__.py, api/main.py, api/schemas.py, src/predict.py, requirements-api.txt, examples/predict_request.json, scripts/check_api.py và tài liệu này.

## 2. Cài thêm thư viện và chạy

Dùng đúng .venv đã huấn luyện mô hình. Các lệnh sau chạy tại gốc repo, dùng trực tiếp Python trong .venv nên không cần kích hoạt môi trường:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-api.txt
.\.venv\Scripts\python.exe -m uvicorn api.main:app --reload --host 127.0.0.1 --port 8000
```

Giữ terminal này mở. Khi thấy Application startup complete, vào http://127.0.0.1:8000/docs.

API nạp mô hình khi khởi động và giữ trong bộ nhớ. Nếu thiếu file, sai hash, đổi source tiền xử lý hoặc môi trường thư viện khác metadata, API sẽ dừng và báo nguyên nhân trong terminal. Khôi phục bộ file đã đóng gói hoặc dùng đúng môi trường huấn luyện; không cần chạy lại Test.

## 3. Thử trên Swagger

1. Mở GET /health → Try it out → Execute. Kỳ vọng HTTP 200 và model_loaded=true.
2. Mở POST /predict → Try it out. Mẫu JSON đã có sẵn; bấm Execute. Kỳ vọng HTTP 200 và prediction_wh là một số hữu hạn.
3. Mở GET /model-info để xem tên mô hình, danh sách cột và chỉ số thực nghiệm.
4. POST /predict/batch nhận {"records": [mau_1, mau_2]}, tối đa 1000 bản ghi; thứ tự kết quả giữ nguyên thứ tự đầu vào.

Mẫu có sẵn là dữ liệu minh họa tự tạo, không dùng để kết luận độ chính xác. Đơn vị kết quả là Wh trong mỗi khoảng ghi nhận 10 phút; chưa phải kWh hoặc W.

## 4. Hợp đồng cho TV4 làm Streamlit

POST /predict nhận một object gồm đúng 25 trường: date; T1…T9; RH_1…RH_9; T_out; Press_mm_hg; RH_out; Windspeed; Visibility; Tdewpoint. Các trường phải có đủ; cảm biến bị thiếu giá trị được gửi null và pipeline tự điền bằng thống kê lúc fit. date phải là chuỗi đầy đủ ngày giờ, không có múi giờ. Không gửi Appliances, lights, rv1, rv2 hoặc hour/day_of_week/month.

HTTP 200 trả prediction_wh, model, target và unit. HTTP 422 trả detail mô tả lỗi đầu vào; HTTP 500 báo lỗi xử lý nội bộ và có log trong terminal. Streamlit gọi API từ Python phía máy chủ, không cần cấu hình CORS cho luồng này.

Metadata hiện tại từ kết quả nhóm: Validation RMSE 86,1708 Wh; Test RMSE 116,2092 Wh và R² −0,6353. Đây là hạn chế chất lượng cần ghi trong báo cáo và phần giới thiệu demo. API đưa mô hình vào luồng sử dụng, không tự cải thiện độ chính xác.

Ví dụ gọi bằng PowerShell ở terminal thứ hai:

```powershell
$payload = Get-Content .\examples\predict_request.json -Raw
Invoke-RestMethod -Uri http://127.0.0.1:8000/predict -Method Post -ContentType "application/json" -Body $payload
```

## 5. Kiểm tra trên máy thật

Trong terminal thứ hai, vẫn tại gốc repo:

```powershell
.\.venv\Scripts\python.exe scripts/check_api.py
```

Script kiểm tra health, model-info, dự đoán đơn/lô giống nhau, HTTP 422 khi thiếu/thừa cột, sai ngày, boolean, batch rỗng, và null cảm biến hợp lệ. Nó chỉ gọi predict, không fit hay đánh giá lại Test, không sinh thêm file.

Đối chiếu thêm trên một mẫu bằng Python nếu cần: nạp models/best_model.joblib, tạo DataFrame với RAW_FEATURES và so với prediction_wh từ API. Chụp /health HTTP 200, /predict HTTP 200 và một trường hợp HTTP 422 làm minh chứng.

## 6. Bàn giao

```powershell
git add api/__init__.py api/main.py api/schemas.py src/predict.py
git add requirements-api.txt examples/predict_request.json scripts/check_api.py docs/HUONG_DAN_FASTAPI.md
git diff --cached --stat
git commit -m "Add prediction API for final energy pipeline"
git push -u origin feat/tv3-fastapi
```

Tạo PR vào main. TV4 dùng hợp đồng trên để làm Streamlit, TV2 thực hiện kiểm thử hệ thống. Khi cài mới dự án, cài requirements.txt của nhóm và requirements-api.txt trong môi trường khớp phiên bản mô hình.

Tài liệu chính thức: https://fastapi.tiangolo.com/advanced/events/ ; https://fastapi.tiangolo.com/tutorial/body/ ; https://docs.pydantic.dev/latest/api/types/ ; https://scikit-learn.org/stable/model_persistence.html
