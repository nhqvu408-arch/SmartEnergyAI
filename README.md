# SmartEnergy AI

Đồ án Machine Learning xây dựng hệ thống ước lượng điện năng tiêu thụ của thiết bị gia dụng từ dữ liệu cảm biến nhiệt độ, độ ẩm và thời tiết. Nhóm thực nghiệm Linear Regression, Decision Tree, Random Forest và Gradient Boosting, sau đó đóng gói pipeline được chọn thành FastAPI và cung cấp giao diện Streamlit.

**Biến mục tiêu:** `Appliances`, đơn vị **Wh trong mỗi khoảng ghi nhận 10 phút**. Đầu vào là cảm biến cùng thời điểm; phạm vi thực nghiệm hiện tại là hồi quy cùng thời điểm, chưa phải dự báo trước 10 phút.

## 1. Chức năng

- Nhập cảm biến và xem kết quả dự đoán một bản ghi.
- Tải CSV, dự đoán theo lô, tải toàn bộ kết quả CSV.
- Xem tên, phiên bản, đặc trưng và chỉ số đánh giá của mô hình đang phục vụ.
- Kiểm tra đầu vào, phát hiện thiếu cột, sai ngày giờ, giá trị không hợp lệ.
- Xử lý giá trị cảm biến thiếu bằng bộ tiền xử lý đã fit cùng mô hình.

Luồng sử dụng: Streamlit gửi dữ liệu tới FastAPI; FastAPI chạy pipeline gồm tạo đặc trưng, điền giá trị thiếu, chuẩn hóa và dự đoán. Mỗi tiến trình API nạp pipeline khi khởi động, không huấn luyện lại cho từng yêu cầu.

## 2. Công nghệ và thư mục

| Thành phần | Công nghệ / vị trí |
|---|---|
| Xử lý dữ liệu, thực nghiệm | Python, pandas, NumPy, scikit-learn, Jupyter, Matplotlib |
| Đóng gói mô hình | joblib; thư mục `models/` |
| API | FastAPI, Pydantic, Uvicorn; thư mục `api/` |
| Giao diện | Streamlit; thư mục `web/` |
| Dữ liệu | `data/energydata_complete.csv` |
| Tiền xử lý và dự đoán dùng chung | `src/preprocessing.py`, `src/predict.py` |
| Notebook | `notebooks/` |
| Bảng chỉ số, đồ thị, metadata thực nghiệm | `reports/` |
| Kiểm tra nhanh | `scripts/check_api.py`, `scripts/check_web.py` |
| Dữ liệu mẫu gọi API / giao diện | `examples/` |
| Hướng dẫn chi tiết | `docs/HUONG_DAN_FASTAPI.md`, `docs/HUONG_DAN_STREAMLIT.md` |

## 3. Dữ liệu và quy trình đánh giá

Dataset: **[UCI Appliances Energy Prediction](https://archive.ics.uci.edu/dataset/374/appliances+energy+prediction)**, tệp `energydata_complete.csv`, 19.735 bản ghi. Nếu tệp dữ liệu chưa có trong bản clone, tải dataset và đặt CSV đúng đường dẫn `data/energydata_complete.csv`.

Dữ liệu được sắp xếp theo `date` và chia theo thứ tự thời gian, không xáo trộn:

| Tập | Số dòng | Bắt đầu | Kết thúc |
|---|---:|---|---|
| Train | 13.814 | 2016-01-11 17:00:00 | 2016-04-16 15:10:00 |
| Validation | 2.960 | 2016-04-16 15:20:00 | 2016-05-07 04:30:00 |
| Test | 2.961 | 2016-05-07 04:40:00 | 2016-05-27 18:00:00 |

- Các mốc chia được lưu trong `reports/split_summary.csv`.
- Có 25 cột đầu vào: `date` và 24 biến cảm biến/thời tiết. Pipeline tạo 27 đặc trưng sau biến đổi.
- `date` được dùng tạo `hour`, `day_of_week`, `month`; `Appliances` là nhãn. `lights`, `rv1`, `rv2` không được đưa vào mô hình trong cấu hình của nhóm.
- Cấu hình cây, rừng và boosting được tìm bằng `TimeSeriesSplit` trong Train. Toàn bộ pipeline nằm trong quá trình fit để thống kê tiền xử lý được học trên phần huấn luyện của mỗi fold.
- Các phương án được so sánh trên Validation; quy tắc chọn cuối là **RMSE Validation thấp nhất**.
- Pipeline được chọn được clone và fit lại trên **Train + Validation**, sau đó đánh giá Test để báo cáo cuối.
- Test không dùng để chọn lại mô hình. Notebook 05 đọc lại kết quả đã lưu khi đầu vào không đổi và dừng nếu phát hiện đầu vào đánh giá đã thay đổi.

## 4. Kết quả thực nghiệm

### So sánh trên Validation

Các pipeline trong bảng dưới được fit trên Train và đánh giá trên cùng Validation. MAE và RMSE càng thấp càng tốt; R² càng cao càng tốt.

| Mô hình | MAE (Wh) | RMSE (Wh) | R² |
|---|---:|---:|---:|
| **Gradient Boosting** | **50,2195** | **86,1708** | **0,1272** |
| Linear Regression | 52,6988 | 86,7224 | 0,1160 |
| Decision Tree | 51,5001 | 88,2850 | 0,0839 |
| Dummy baseline | 53,9678 | 92,3943 | −0,0034 |
| Random Forest | 61,5103 | 97,0938 | −0,1080 |

Gradient Boosting được chọn theo quy tắc đã chốt. Cấu hình gồm `learning_rate=0.03`, `n_estimators=100`, `max_depth=2`, `min_samples_leaf=5`, `random_state=42`. Mức giảm RMSE Validation so với Linear Regression khoảng **0,64%**.

### Đánh giá cuối trên Test

Pipeline Gradient Boosting sau khi fit lại trên Train + Validation:

| MAE (Wh) | RMSE (Wh) | R² |
|---:|---:|---:|
| 94,7709 | 116,2092 | −0,6353 |

**Giới hạn chất lượng:** sai số Test tăng so với Validation. R² âm cho biết sai số bình phương lớn hơn cách luôn dự đoán giá trị trung bình của chính tập Test. Biểu đồ thực nghiệm cho thấy mô hình thường dự đoán cao ở mức tiêu thụ thấp và bỏ lỡ các đỉnh tiêu thụ cao. Thứ hạng Validation không chứng minh độ chính xác cao trên dữ liệu mới.

Hệ thống được dùng cho thực nghiệm và demo đồ án. Nhóm chưa đánh giá khả năng áp dụng cho căn nhà khác hoặc bài toán dự báo tương lai. API và giao diện giữ nguyên đầu ra pipeline, không làm thay đổi chất lượng mô hình.

Nguồn kết quả chi tiết: `reports/metrics_tv1.csv` đến `metrics_tv4.csv` và `reports/model_comparison/`. Thông tin pipeline cuối nằm trong `models/best_model_metadata.json`.

## 5. Chuẩn bị môi trường

Các lệnh dưới đây dành cho **Windows PowerShell**, chạy tại thư mục gốc repo `SmartEnergyAI`.

### 5.1. Lấy source

```powershell
git clone https://github.com/quang-vu2808/SmartEnergyAI.git
cd SmartEnergyAI
```

Nếu đã có repo, dùng thư mục hiện tại. Cài Python phù hợp với trường `versions.python` trong `models/best_model_metadata.json`; pipeline hiện tại của nhóm được tạo bằng Python 3.14.x.

### 5.2. Môi trường mô hình và API: `.venv`

Nếu `.venv` đã chạy thành công Notebook 05 và API, giữ nguyên môi trường đó và chuyển tới phần chạy ứng dụng.

Khi cài mới:

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-api.txt
```

Khi phục vụ bộ joblib đã bàn giao, các phiên bản NumPy, pandas, scikit-learn và joblib phải khớp metadata. Nếu `requirements.txt` chưa khóa các phiên bản này, cài đúng theo metadata:

```powershell
$modelMetadata = Get-Content .\models\best_model_metadata.json -Raw | ConvertFrom-Json

.\.venv\Scripts\python.exe -m pip install `
    "numpy==$($modelMetadata.versions.numpy)" `
    "pandas==$($modelMetadata.versions.pandas)" `
    "scikit-learn==$($modelMetadata.versions.scikit_learn)" `
    "joblib==$($modelMetadata.versions.joblib)"
```

Cần đủ bộ bàn giao từ Notebook 05:

- `models/best_model.joblib`
- `models/best_model_metadata.json`
- `models/feature_schema.json`
- Module `src/preprocessing.py` đúng với bản được dùng khi đóng gói, cùng `src/__init__.py`.

API kiểm tra schema, hash file và môi trường thư viện khi khởi động. Nếu bộ bàn giao không khớp, kiểm tra lỗi trong terminal và khôi phục đúng bộ file đã tạo; không cần chạy lại Test chỉ để khởi động ứng dụng.

Nếu chưa có bộ mô hình cuối, thực hiện các notebook theo mục 8 với dữ liệu chung của nhóm.

### 5.3. Môi trường giao diện riêng: `.venv-web`

```powershell
.\.venv\Scripts\python.exe -m venv .venv-web
.\.venv-web\Scripts\python.exe -m pip install -r requirements-web.txt
```

Môi trường giao diện tách riêng để việc cài Streamlit không thay đổi các thư viện đã dùng để huấn luyện mô hình. Không cần kích hoạt môi trường vì các lệnh dùng trực tiếp đường dẫn Python.

Đảm bảo `.gitignore` có các dòng sau; không đưa môi trường Python lên GitHub:

```gitignore
.venv/
.venv-web/
__pycache__/
*.pyc
```

## 6. Chạy ứng dụng

Giữ hai terminal mở tại gốc repo.

**Terminal 1 — FastAPI:**

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --reload --host 127.0.0.1 --port 8001
```

**Terminal 2 — Streamlit:**

```powershell
.\.venv-web\Scripts\python.exe -m streamlit run web/app.py --server.address 127.0.0.1 --server.port 8501
```

| Dịch vụ | Địa chỉ |
|---|---|
| Giao diện | [http://127.0.0.1:8501](http://127.0.0.1:8501) |
| Tài liệu và thử API | [http://127.0.0.1:8001/docs](http://127.0.0.1:8001/docs) |
| Kiểm tra API | [http://127.0.0.1:8001/health](http://127.0.0.1:8001/health) |

Trong thanh bên Streamlit, đặt địa chỉ API là `http://127.0.0.1:8001`, không thêm `/docs`. Bấm **Kiểm tra kết nối** để làm mới trạng thái. Nhấn `Ctrl+C` tại mỗi terminal khi cần dừng ứng dụng.

Nếu cổng 8001 bị chiếm, đổi cổng trong lệnh Uvicorn, ô địa chỉ API của giao diện và các script kiểm tra tương ứng. Trong cấu hình demo hiện tại, API dùng 8001 thay vì 8000 để tránh trùng dịch vụ khác trên máy.

## 7. Sử dụng giao diện và API

### Nhập cảm biến

Trong tab **Nhập cảm biến**, chọn **Điền dữ liệu mẫu** rồi **Dự đoán điện năng**. Với bộ mô hình hiện tại, mẫu minh họa trả khoảng **116,2244 Wh / khoảng 10 phút**. Đây là dữ liệu thử chức năng, không phải phép đo đánh giá độ chính xác.

Có thể chỉnh ngày giờ, nhiệt độ, độ ẩm và thời tiết trước khi gửi. Nếu một cảm biến thiếu giá trị, chọn nó trong **Cảm biến thiếu giá trị** để gửi `null`. Kết quả ghi rõ thời điểm dữ liệu đã gửi; sau khi sửa form, cần bấm dự đoán để cập nhật. Nút tải JSON lưu đầu vào và kết quả của lần gửi.

### Dự đoán từ CSV

1. Mở tab **Dự đoán từ CSV**, bấm **Tải CSV mẫu** hoặc dùng `examples/streamlit_input_sample.csv`.
2. Tải CSV lên ô **Chọn CSV cảm biến**.
3. Kiểm tra bảng xem trước, bấm **Dự đoán toàn bộ CSV**.
4. Xem cột `predicted_wh` và bấm **Tải toàn bộ kết quả CSV**.

CSV cần đủ các cột sau:

| Nhóm | Các cột |
|---|---|
| Thời gian | `date`, dạng `YYYY-MM-DD HH:MM:SS`, không kèm múi giờ |
| Nhiệt độ | `T1` đến `T9` |
| Độ ẩm | `RH_1` đến `RH_9` |
| Thời tiết | `T_out`, `Press_mm_hg`, `RH_out`, `Windspeed`, `Visibility`, `Tdewpoint` |

Hỗ trợ UTF-8, dấu phẩy/chấm phẩy/tab, tối đa **20 MB** và **50.000 bản ghi** mỗi lượt. Giao diện gửi từng lô 300 bản ghi và giữ nguyên thứ tự. Ô cảm biến trống hoặc `null` được pipeline xử lý; ngày giờ không được trống. Tên cột trùng, số không hữu hạn và sai định dạng được báo lỗi.

Các cột ngoài 25 cột đầu vào chỉ được giữ trong CSV kết quả, không gửi vào mô hình. File kết quả có thêm `predicted_wh`, `prediction_model`, `prediction_model_version`. Dùng CSV đầu vào ban đầu để chạy lại, tránh nhập một file đã có các cột kết quả này.

Giao diện không tạo thêm tệp trong repo sau mỗi dự đoán. Kết quả giữ trong phiên hiện tại cho đến khi người dùng tải xuống. Nếu một lô lỗi, giao diện không cung cấp kết quả dở dang như kết quả hoàn chỉnh. Biểu đồ hiển thị tối đa 3.000 dòng đầu, còn CSV tải xuống chứa toàn bộ kết quả.

### API

| Phương thức | Endpoint | Chức năng |
|---|---|---|
| GET | `/health` | Trạng thái API và mô hình |
| GET | `/model-info` | Tên, phiên bản, đặc trưng và chỉ số mô hình |
| POST | `/predict` | Dự đoán một bản ghi |
| POST | `/predict/batch` | Dự đoán từ 1 đến 1.000 bản ghi mỗi yêu cầu |

`POST /predict` nhận một object gồm đúng 25 cột đầu vào. `POST /predict/batch` nhận `{"records": [ban_ghi_1, ban_ghi_2]}`. Các trường cảm biến phải có mặt; giá trị có thể là số hữu hạn hoặc `null`. Không gửi `Appliances`, `lights`, `rv1`, `rv2` hay các đặc trưng thời gian tự tạo.

| HTTP | Ý nghĩa |
|---|---|
| 200 | Yêu cầu thành công |
| 422 | Đầu vào không hợp lệ, thiếu/thừa trường hoặc batch rỗng/quá lớn |
| 500 | Lỗi xử lý pipeline; xem log terminal API |

Thử một bản ghi trong PowerShell:

```powershell
$payload = Get-Content .\examples\predict_request.json -Raw
Invoke-RestMethod -Uri http://127.0.0.1:8001/predict -Method Post -ContentType "application/json" -Body $payload
```

Phản hồi gồm `prediction_wh`, `model`, `target`, `unit`. `Wh` là điện năng trong khoảng ghi nhận; không đồng nhất với `W` hoặc `kWh`.

## 8. Notebook và đầu ra thực nghiệm

| Notebook | Nội dung |
|---|---|
| `00_EDA_Preprocessing.ipynb` | Khám phá dữ liệu, mốc chia và schema chung |
| `01_Linear_Regression.ipynb` | Dummy baseline và Linear Regression |
| `02_Decision_Tree.ipynb` | Huấn luyện, tuning và phân tích Decision Tree |
| `03_Random_Forest.ipynb` | Huấn luyện, tuning và phân tích Random Forest |
| `04_Gradient_Boosting.ipynb` | Huấn luyện, tuning và phân tích Gradient Boosting |
| `05_Model_Comparison.ipynb` | Đối chiếu pipeline, xếp hạng Validation, fit cuối, đánh giá Test và đóng gói |

Mở notebook trong VS Code/Jupyter, chọn kernel `.venv` và chạy theo thứ tự. Các notebook mô hình dùng cùng dataset, mốc chia và `src/preprocessing.py`.

`reports/metrics_tv1.csv` đến `metrics_tv4.csv` là bảng chỉ số chung. Chi tiết từng mô hình nằm trong `reports/tv2_decision_tree/`, `reports/tv3_random_forest/`, `reports/tv4_gradient_boosting/`. Tổng hợp cuối nằm trong `reports/model_comparison/`, gồm bảng xếp hạng, chỉ số/dự đoán Test, hình và `summary.md`.

Các file joblib thành viên được fit trên Train. `models/best_model.joblib` là pipeline cuối được fit trên Train + Validation. Giữ các file thành viên để tái lập bảng Validation; không thay chúng bằng pipeline cuối.

## 9. Kiểm tra hệ thống

Khi API đang chạy ở 8001, mở terminal thứ ba tại gốc repo:

```powershell
.\.venv\Scripts\python.exe scripts/check_api.py
.\.venv-web\Scripts\python.exe scripts/check_web.py
```

Trong `scripts/check_api.py`, `BASE` phải là `http://127.0.0.1:8001`. Script giao diện mặc định dùng cùng địa chỉ; có thể đổi bằng:

```powershell
.\.venv-web\Scripts\python.exe scripts/check_web.py --api-url http://127.0.0.1:8001
```

| Kiểm tra nhanh | Kết quả đã chạy trên máy nhóm |
|---|---|
| API health, thông tin mô hình, dự đoán đơn/lô | PASS |
| Thiếu/thừa cột, sai ngày, boolean, batch rỗng; cảm biến null | PASS |
| CSV mẫu và lỗi cột/ngày/tệp trống | PASS |
| Client giao diện gọi API đơn/lô, giữ kết quả và thứ tự | PASS |
| Streamlit AppTest mở giao diện và gửi form | PASS |

AppTest có thể in cảnh báo `missing ScriptRunContext` khi chạy từ script. Trong lượt kiểm tra đã ghi nhận, cảnh báo xuất hiện cùng kết quả PASS; nếu có traceback hoặc FAIL khác, cần xử lý lỗi đó riêng.

Các kiểm tra nhanh trên không thay thế kiểm thử thủ công toàn hệ thống. Cần tiếp tục lưu minh chứng cho: dự đoán trên giao diện, CSV nhiều dòng và tải kết quả, thông tin mô hình, đầu vào sai, API mất/kết nối lại và quy trình chạy từ môi trường mới.

## 10.1. Giao diện React mới

Giao diện React/TypeScript nằm trong `frontend/`, sử dụng Vite, Recharts và Papa Parse. Giao diện giữ Streamlit cũ tại `web/app.py`.

### Cài đặt

```powershell
cd frontend
npm install
Copy-Item .env.example .env
```

Mặc định frontend gọi `http://127.0.0.1:8001`. Có thể đổi địa chỉ bằng `VITE_API_BASE_URL` trong `frontend/.env`.

### Chạy

Terminal backend:

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --reload --host 127.0.0.1 --port 8001
```

Terminal frontend:

```powershell
cd frontend
npm run dev
```

Mở `http://localhost:5173`. FastAPI cho phép các origin `localhost:5173` và `127.0.0.1:5173`.

### Kiểm tra frontend

```powershell
cd frontend
npm run build
npm run lint
npm run dev
```

Endpoint `GET /reports/summary` cung cấp dữ liệu báo cáo chỉ đọc cho trang Mô hình và Dữ liệu. Frontend không truyền đường dẫn file tùy ý vào API.

## 10. Phân công và quy trình Git

| Thành viên | Phụ trách |
|---|---|
| TV1 | Dữ liệu chung, EDA, tiền xử lý, baseline và Linear Regression |
| TV2 | Decision Tree, hỗ trợ quản lý GitHub, chủ trì kiểm thử hệ thống |
| TV3 | Random Forest, tổng hợp so sánh, đóng gói pipeline và FastAPI |
| TV4 | Gradient Boosting, Streamlit, tổng hợp báo cáo và slide |

Làm việc trên nhánh chức năng, kiểm tra diff trước khi commit, push đúng nhánh rồi tạo Pull Request vào `main`. Kiểm tra nhánh hiện tại bằng `git branch --show-current`; commit nằm trên nhánh hiện tại, còn `git push origin <ten-nhanh>` chỉ gửi nhánh được chỉ định.

Không commit các thư mục `.venv`, `.venv-web`, cache Python hoặc ZIP tải về dùng để chép source. Đưa file mã đã giải nén, notebook, các artifact mô hình/kết quả nhóm thống nhất bàn giao và tài liệu vào commit tương ứng.

## 11. Tài liệu

- [UCI Appliances Energy Prediction](https://archive.ics.uci.edu/dataset/374/appliances+energy+prediction)
- [scikit-learn: tránh rò rỉ dữ liệu](https://scikit-learn.org/stable/common_pitfalls.html)
- [scikit-learn: lưu và nạp mô hình](https://scikit-learn.org/stable/model_persistence.html)
- [scikit-learn: R²](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.r2_score.html)
- [FastAPI](https://fastapi.tiangolo.com/)
- [Streamlit](https://docs.streamlit.io/)
- [Hướng dẫn API trong repo](docs/HUONG_DAN_FASTAPI.md)
- [Hướng dẫn Streamlit trong repo](docs/HUONG_DAN_STREAMLIT.md)
