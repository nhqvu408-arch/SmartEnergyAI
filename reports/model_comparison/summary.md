# Ket qua tong hop SmartEnergy AI

Mo hinh duoc chon: GradientBoostingRegressor, theo RMSE Validation thap nhat.

Validation: MAE 50.2195 Wh; RMSE 86.1708 Wh; R2 0.1272.
RMSE Validation giam 0.64% so voi mo hinh dung thu hai (LinearRegression).

Pipeline cuoi fit tren Train + Validation. Test: MAE 94.7709 Wh; RMSE 116.2092 Wh; R2 -0.6353.
Thoi gian fit cuoi: 10.169 giay. Test chi dung bao cao cuoi, khong dung chon mo hinh.

Don vi muc tieu: Wh trong moi khoang ghi nhan 10 phut. Dau vao la cam bien cung thoi diem; chua danh gia bai toan du bao tuong lai.
Can bo sung nhan xet bieu do sai so, cac dinh tieu thu va gioi han tong quat hoa. Khong suy ra do chinh xac cao chi tu thu hang.

Ban giao: models/best_model.joblib, models/best_model_metadata.json, models/feature_schema.json va src/preprocessing.py.
API can nap pipeline va truyen DataFrame co dung cac cot RAW_FEATURES; pipeline tu tao dac trung va tien xu ly.
Moi truong phuc vu phai giu cac phien ban thu vien trong best_model_metadata.json.
