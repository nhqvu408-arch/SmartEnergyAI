# Streamlit cho SmartEnergy AI — TV4

Giao diện gọi FastAPI đang chạy tại http://127.0.0.1:8001. Các chức năng gồm nhập một bản ghi, gửi CSV theo lô, tải kết quả và xem chỉ số mô hình. Giao diện không nạp joblib, không fit, không tính lại chỉ số Test.

## 1. Tạo nhánh và chép bộ mã

Sau khi PR phần FastAPI đã được merge vào main, lưu và commit công việc hiện tại rồi chạy tại gốc SmartEnergyAI:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feat/tv4-streamlit
```

Giải nén gói SmartEnergyAI_Streamlit.zip. Chép NỘI DUNG BÊN TRONG thư mục SmartEnergyAI_Streamlit vào gốc repo, gộp web/, docs/, examples/, scripts/ tương ứng. requirements-web.txt phải nằm cạnh README.md. Không di chuyển nguyên thư mục SmartEnergyAI_Streamlit vào repo rồi chạy lệnh ở ngoài nó.

Nếu web/app.py đã có code riêng cần giữ, xem diff/sao lưu trước khi thay file. Gói không sửa source tiền xử lý, API, notebook hay mô hình.

## 2. Tạo môi trường riêng cho giao diện

Giữ .venv đang chạy API nguyên trạng. Tạo .venv-web để cài Streamlit mà không làm thay đổi phiên bản thư viện của mô hình:

```powershell
.\.venv\Scripts\python.exe -m venv .venv-web
.\.venv-web\Scripts\python.exe -m pip install -r requirements-web.txt
```

Thêm dòng dưới vào .gitignore của repo để không đưa môi trường giao diện lên GitHub:

```gitignore
.venv-web/
```

Không cần kích hoạt .venv-web vì các lệnh dùng trực tiếp Python trong thư mục này.

## 3. Chạy hai terminal

Terminal 1 — API, nếu chưa chạy:

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --reload --host 127.0.0.1 --port 8001
```

Terminal 2 — giao diện:

```powershell
.\.venv-web\Scripts\python.exe -m streamlit run web/app.py --server.address 127.0.0.1 --server.port 8501
```

Mở http://127.0.0.1:8501. Địa chỉ API mặc định là http://127.0.0.1:8001, thay được ở thanh bên. Cổng 8000 vẫn dành cho VieNeu-TTS của công cụ đọc Threads. Giữ cả hai terminal mở khi dùng demo; Ctrl+C dừng từng tiến trình.

Giao diện gọi API từ Python phía máy chủ nên không cần CORS cho luồng Streamlit này. Không nhập /docs vào ô địa chỉ API.

## 4. Kiểm tra chức năng

### Nhập cảm biến

- Thanh bên hiển thị đã kết nối và tên mô hình.
- Bấm Điền dữ liệu mẫu, sau đó Dự đoán điện năng. Mẫu dùng cùng giá trị minh họa với Swagger; mô hình hiện tại của nhóm đã trả khoảng 116,2244 Wh với mẫu này.
- Đổi T1, giờ hoặc các cảm biến rồi bấm dự đoán lại. Không yêu cầu mọi thay đổi đều làm đổi kết quả vì mô hình cây có các vùng dự đoán giống nhau.
- Nếu cảm biến bị thiếu giá trị, chọn tên trong Cảm biến thiếu giá trị. Pipeline điền theo thống kê lúc fit. Các số đang hiện ở những cảm biến này sẽ không được gửi.
- Kết quả hiển thị Wh/10 phút, thời điểm của dữ liệu đã gửi, nút tải JSON và nội dung lần gửi gần nhất.

### CSV

- Bấm Tải CSV mẫu hoặc dùng examples/streamlit_input_sample.csv trong gói. Mẫu minh họa không có nhãn Appliances.
- CSV cần đủ date, T1…T9, RH_1…RH_9, T_out, Press_mm_hg, RH_out, Windspeed, Visibility, Tdewpoint. Ô cảm biến trống hoặc null được chấp nhận; NaN/Infinity dạng chữ và sai số định dạng bị từ chối.
- Hỗ trợ UTF-8 có hoặc không BOM, dấu phẩy/chấm phẩy/tab. Tối đa 20 MB hoặc 50.000 bản ghi; giao diện tự gửi từng lô 300 bản ghi, giữ nguyên thứ tự đầu vào.
- CSV gốc của dataset được chấp nhận nếu đủ cột: Appliances/lights/rv1/rv2 và các cột thừa chỉ giữ lại trong kết quả, không gửi vào pipeline. Không tự đánh giá chất lượng trên CSV đó.
- Kết quả thêm predicted_wh, prediction_model, prediction_model_version. Tải CSV kết quả để lưu. Giao diện không sinh thêm file trong repo mỗi lần dự đoán.
- Nếu một lô lỗi, kết quả dở dang không được xuất như kết quả hoàn chỉnh. Kiểm tra lỗi và gửi lại khi API ổn định.
- Biểu đồ dùng thứ tự dòng CSV, tối đa 3.000 dòng đầu; file tải xuống có đủ toàn bộ kết quả. Không cộng điện năng giữa các dòng vì CSV có thể trùng hoặc cách thời gian không đều.
- File kết quả đã có predicted_wh không được dùng lại làm CSV đầu vào, nhằm tránh ghi đè cột kết quả cũ.

### Thông tin mô hình

Đọc tên, phiên bản, số cột và chỉ số từ API. Với kết quả hiện tại, Test RMSE khoảng 116,2092 Wh và R² −0,6353. Giao diện hiển thị rõ hạn chế này. Đây là ước lượng cùng thời điểm, chưa phải dự báo tương lai hoặc mô hình đã chứng minh hiệu quả ở căn nhà khác.

### API mất kết nối

Tạm dừng terminal API rồi bấm Kiểm tra kết nối. Giao diện phải hiển thị lỗi và vô hiệu hóa nút gửi. Chạy lại API, bấm kiểm tra kết nối để tiếp tục. Kết nối được lưu tạm tối đa 10 giây; nút kiểm tra làm mới ngay. File tải lên và kết quả được giữ trong phiên hiện tại; tải xuống nếu muốn lưu lâu dài.

## 5. Kiểm tra nhanh và bàn giao

Khi API vẫn chạy, mở terminal thứ ba tại gốc repo:

```powershell
.\.venv-web\Scripts\python.exe scripts/check_web.py
```

Script kiểm tra mẫu CSV, phát hiện cột/ngày/số không hợp lệ, gọi API đơn/lô và chạy giao diện bằng AppTest. Không huấn luyện lại hay ghi file kết quả.

Minh chứng nên chụp: trang nhập cảm biến trả kết quả, trang CSV tải được kết quả, bảng chỉ số mô hình, một trường hợp CSV lỗi và trạng thái mất kết nối. TV2 kiểm thử thêm thao tác trên trình duyệt; TV4 dùng ảnh thật cho báo cáo và slide.

```powershell
git add web requirements-web.txt docs/HUONG_DAN_STREAMLIT.md
git add examples/streamlit_input_sample.csv scripts/check_web.py .gitignore
git diff --cached --stat
git commit -m "Add Streamlit interface for energy predictions"
git push -u origin feat/tv4-streamlit
```

Tạo Pull Request vào main sau khi kiểm tra. Đây là phần giao diện của TV4; phần báo cáo/slide và kiểm thử hệ thống vẫn cần hoàn tất.

Tham khảo chính thức: https://docs.streamlit.io/develop/api-reference/execution-flow/st.form ; https://docs.streamlit.io/develop/api-reference/widgets/st.file_uploader ; https://docs.streamlit.io/develop/api-reference/app-testing/st.testing.v1.apptest
