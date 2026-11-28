"""Chay: python -m streamlit run web/app.py --server.port 8501."""
from datetime import datetime, time
from pathlib import Path
import hashlib
import json
import os
import sys

import pandas as pd
import streamlit as st

PROJECT_DIR = Path(__file__).resolve().parents[1]
if str(PROJECT_DIR) not in sys.path:
    sys.path.insert(0, str(PROJECT_DIR))
from web.client import APIError, EnergyAPI, normalize_base_url
from web.data_utils import (EXAMPLE, NUMERIC_FEATURES, RAW_FEATURES, InputError,
                            build_results, read_csv_input, template_csv)

st.set_page_config(page_title="SmartEnergy AI", page_icon="⚡", layout="wide")
st.markdown("""<style>
.block-container {max-width: 1320px; padding-top: 2.2rem;}
[data-testid="stMetric"] {background: #f1f7f6; border: 1px solid #dceae6; border-radius: 12px; padding: 16px; color: #163d35;}
[data-testid="stMetricLabel"] p {color: #375e54;}
.eyebrow {color: #13816d; font-weight: 700; letter-spacing: .14em; font-size: .78rem;}
</style>""", unsafe_allow_html=True)


@st.cache_data(ttl=10, show_spinner=False)
def connect(base_url):
    client = EnergyAPI(base_url, timeout=5)
    client.health()
    info = client.model_info()
    if set(info["raw_features"]) != set(RAW_FEATURES):
        raise APIError("Giao diện và mô hình không cùng bộ cột cảm biến.")
    return info


def reset_single():
    st.session_state["sensor_date"] = datetime.fromisoformat(EXAMPLE["date"]).date()
    st.session_state["sensor_time"] = time(12, 0)
    st.session_state["missing_sensors"] = []
    for name in NUMERIC_FEATURES:
        st.session_state["sensor_" + name] = float(EXAMPLE[name])
    st.session_state.pop("single_result", None)


if "sensor_T1" not in st.session_state:
    reset_single()

with st.sidebar:
    st.markdown("### SmartEnergy AI")
    st.caption("Đồ án dự đoán điện năng")
    st.divider()
    address = st.text_input("Địa chỉ API", value=os.environ.get("SMARTENERGY_API_URL", "http://127.0.0.1:8001"), key="api_address")
    if st.button("Kiểm tra kết nối", width="stretch"):
        connect.clear()
    info = None
    api_url = None
    try:
        api_url = normalize_base_url(address)
        info = connect(api_url)
        st.success("Đã kết nối · mô hình sẵn sàng")
        st.caption(info["model"])
    except APIError as exc:
        st.error(str(exc))
    st.divider()
    st.caption("Đơn vị đầu ra")
    st.markdown("**Wh / khoảng 10 phút**")
    st.caption("Ước lượng từ cảm biến cùng thời điểm. Không phải dự báo trước 10 phút.")

ready = info is not None
version = info["model_version"] if ready else None
st.markdown('<div class="eyebrow">SMARTENERGY AI / DEMO ĐỒ ÁN</div>', unsafe_allow_html=True)
st.title("Dự đoán điện năng thiết bị")
st.write("Nhập dữ liệu cảm biến hoặc tải CSV để ước lượng điện năng tiêu thụ trong mỗi khoảng 10 phút.")
st.caption("Kết quả dùng cho thực nghiệm và minh họa. Xem chỉ số đánh giá tại tab Thông tin mô hình.")
tab_single, tab_csv, tab_model = st.tabs(["Nhập cảm biến", "Dự đoán từ CSV", "Thông tin mô hình"])

with tab_single:
    form_col, result_col = st.columns([1.65, 1], gap="large")
    with form_col:
        st.subheader("Dữ liệu một thời điểm")
        st.button("Điền dữ liệu mẫu", on_click=reset_single, key="sample_single")
        st.caption("Giá trị mặc định là mẫu minh họa, không phải số đo trực tiếp từ cảm biến.")
        with st.form("single_prediction"):
            dcol, tcol = st.columns(2)
            sensor_date = dcol.date_input("Ngày ghi nhận", key="sensor_date")
            sensor_time = tcol.time_input("Giờ ghi nhận", key="sensor_time", step=600)
            with st.expander("Nhiệt độ T1–T9 (°C)", expanded=True):
                cols = st.columns(3)
                for i in range(1, 10):
                    cols[(i-1) % 3].number_input(f"T{i} (°C)", step=0.1, format="%.2f", key=f"sensor_T{i}")
            with st.expander("Độ ẩm RH_1–RH_9 (%)"):
                cols = st.columns(3)
                for i in range(1, 10):
                    cols[(i-1) % 3].number_input(f"RH_{i} (%)", step=0.1, format="%.2f", key=f"sensor_RH_{i}")
            with st.expander("Thời tiết bên ngoài"):
                cols = st.columns(2)
                labels = [("T_out", "Nhiệt độ ngoài trời (°C)"), ("Press_mm_hg", "Áp suất (mmHg)"),
                          ("RH_out", "Độ ẩm ngoài trời (%)"), ("Windspeed", "Tốc độ gió (m/s)"),
                          ("Visibility", "Tầm nhìn (km)"), ("Tdewpoint", "Điểm sương (°C)")]
                for i, (name, label) in enumerate(labels):
                    cols[i % 2].number_input(label, step=0.1, format="%.2f", key="sensor_"+name)
            missing = st.multiselect("Cảm biến thiếu giá trị (nếu có)", NUMERIC_FEATURES, key="missing_sensors",
                help="Các cảm biến được chọn sẽ gửi null; pipeline điền bằng thống kê lúc huấn luyện.")
            submitted = st.form_submit_button("Dự đoán điện năng", type="primary", disabled=not ready, width="stretch")
        if submitted:
            st.session_state.pop("single_result", None)
            payload = {"date": datetime.combine(sensor_date, sensor_time).isoformat(sep=" "),
                       **{name: (None if name in missing else st.session_state["sensor_"+name]) for name in NUMERIC_FEATURES}}
            try:
                with st.spinner("Đang dự đoán…"):
                    response = EnergyAPI(api_url).predict(payload, expected_version=version)
                st.session_state["single_result"] = {"response": response, "input": payload,
                    "api_url": api_url, "version": version, "sent_at": datetime.now().isoformat(sep=" ", timespec="seconds")}
            except APIError as exc:
                st.error(str(exc))
    with result_col:
        st.subheader("Kết quả lần gửi gần nhất")
        saved = st.session_state.get("single_result")
        if saved and ready and saved["api_url"] == api_url and saved["version"] == version:
            value = saved["response"]["prediction_wh"]
            st.metric("Điện năng dự đoán", f"{value:,.2f} Wh")
            st.caption(f"Tương đương {value/1000:.5f} kWh trong khoảng ghi nhận này.")
            st.write("**Thời điểm cảm biến:**", saved["input"]["date"])
            st.caption("Đã gửi lúc " + saved["sent_at"])
            st.caption("Kết quả này thuộc lần gửi trên. Sau khi sửa dữ liệu, bấm Dự đoán điện năng để cập nhật.")
            with st.expander("Xem dữ liệu đã gửi"):
                st.json(saved["input"])
            st.download_button("Tải kết quả JSON", json.dumps(saved, ensure_ascii=False, indent=2).encode("utf-8"),
                file_name="smartenergy_prediction.json", mime="application/json")
        else:
            st.info("Điền dữ liệu và bấm Dự đoán điện năng để xem kết quả.")
        st.markdown("**Cách đọc kết quả**")
        st.write("Wh là điện năng trong khoảng ghi nhận 10 phút. Đây là giá trị mô hình ước lượng từ các cảm biến đã nhập.")
        st.caption("Mô hình còn hạn chế khi ước lượng các đỉnh tiêu thụ cao.")

with tab_csv:
    st.subheader("Dự đoán nhiều bản ghi")
    st.write("CSV cần đủ 25 cột đầu vào. Ô cảm biến trống được gửi null; ngày giờ phải có giá trị.")
    st.download_button("Tải CSV mẫu", template_csv(), file_name="smartenergy_input_template.csv", mime="text/csv")
    upload = st.file_uploader("Chọn CSV cảm biến", type=["csv"], key="input_csv",
        help="UTF-8; dấu phẩy, chấm phẩy hoặc tab. Tối đa 20 MB và 50.000 bản ghi.")
    if upload is not None:
        content = upload.getvalue()
        upload_key = hashlib.sha256(content).hexdigest()
        try:
            frame, records, empty_count = read_csv_input(content)
            cols = st.columns(3)
            cols[0].metric("Bản ghi", f"{len(frame):,}")
            cols[1].metric("Cột đầu vào", len(RAW_FEATURES))
            cols[2].metric("Giá trị cảm biến trống", f"{empty_count:,}")
            extras = [name for name in frame if name not in RAW_FEATURES]
            if extras:
                st.caption("Chỉ giữ trong kết quả, không gửi vào mô hình: " + ", ".join(extras))
            st.dataframe(frame.head(10), width="stretch", hide_index=True)
            if st.button("Dự đoán toàn bộ CSV", type="primary", disabled=not ready, key="predict_csv"):
                st.session_state.pop("csv_result", None)
                progress = st.progress(0.0, text="Chuẩn bị gửi dữ liệu…")
                try:
                    predictions, model_name = EnergyAPI(api_url).predict_batch(records, expected_version=version,
                        on_progress=lambda done, total: progress.progress(done/total, text=f"Đã dự đoán {done:,}/{total:,} bản ghi"))
                    result = build_results(frame, predictions, model_name, version)
                    st.session_state["csv_result"] = {"frame": result, "upload_key": upload_key,
                        "api_url": api_url, "version": version}
                except APIError as exc:
                    st.error(str(exc))
                finally:
                    progress.empty()
            saved_csv = st.session_state.get("csv_result")
            if saved_csv and ready and saved_csv["upload_key"] == upload_key and saved_csv["api_url"] == api_url and saved_csv["version"] == version:
                result = saved_csv["frame"]
                st.success(f"Đã dự đoán đủ {len(result):,} bản ghi theo đúng thứ tự CSV.")
                st.dataframe(result.head(50), width="stretch", hide_index=True)
                chart = pd.DataFrame({"Dự đoán (Wh)": result["predicted_wh"].to_numpy()})
                chart.index = pd.RangeIndex(1, len(chart)+1, name="Thứ tự bản ghi trong CSV")
                st.line_chart(chart.iloc[:3000], width="stretch")
                if len(chart) > 3000:
                    st.caption("Biểu đồ hiển thị 3.000 bản ghi đầu; file tải xuống chứa toàn bộ kết quả.")
                st.download_button("Tải toàn bộ kết quả CSV", result.to_csv(index=False).encode("utf-8-sig"),
                    file_name="smartenergy_predictions.csv", mime="text/csv")
        except InputError as exc:
            st.error(str(exc))
    else:
        st.info("Tải CSV mẫu để xem định dạng, hoặc chọn file cảm biến của bạn.")

with tab_model:
    st.subheader("Mô hình và kết quả thực nghiệm")
    if ready:
        st.write("**Mô hình:**", info["model"])
        st.caption("Phiên bản " + version + " · Fit trên " + info.get("fit_data", "Train + Validation"))
        metrics = pd.DataFrame([{"Tập dữ liệu": split, "MAE (Wh)": values["mae"],
            "RMSE (Wh)": values["rmse"], "R²": values["r2"]} for split, values in
            [("Validation · mô hình fit Train", info["validation_metrics"]),
             ("Test · mô hình fit Train + Validation", info["test_metrics"])]])
        st.dataframe(metrics.round(4), width="stretch", hide_index=True)
        if info["test_metrics"]["r2"] < 0:
            st.warning("R² trên Test đang âm: khả năng tổng quát hóa còn hạn chế. Mô hình có sai số bình phương lớn hơn cách luôn dự đoán giá trị trung bình của tập Test.")
        st.write("Pipeline được chọn theo RMSE Validation. Chỉ số Test dùng báo cáo cuối và không dùng để chọn lại mô hình.")
        with st.expander("Các cột đầu vào và đặc trưng mô hình"):
            st.write("**Đầu vào:**", ", ".join(info["raw_features"]))
            st.write("**Sau biến đổi:**", ", ".join(info["model_features"]))
    else:
        st.info("Kết nối API để đọc thông tin và chỉ số đúng với mô hình đang phục vụ.")
    st.markdown("**Phạm vi sử dụng**")
    st.write("Ước lượng Appliances từ các cảm biến cùng thời điểm. Đồ án chưa đánh giá khả năng dự báo tương lai hay khả năng áp dụng cho một căn nhà khác.")
