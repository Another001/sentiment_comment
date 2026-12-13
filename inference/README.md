# Inference – Phân loại cảm xúc review game

Giao diện Gradio đơn giản để nhập một bình luận mới và dự đoán nhãn:
`tích cực` / `tiêu cực` / `không liên quan`.

- Dùng **model đã train sẵn** (`.joblib`), **không train lại**.
- Pipeline đã bao gồm **tiền xử lý text** giống file tiền xử lý (giữ whitelist tần suất).
- Có **guard** trước khi dự đoán: input rỗng / chỉ emoji / chỉ ký tự đặc biệt → trả `không liên quan`.
  Chuỗi có số (ví dụ `5`) **vẫn được đưa vào model**.

## 1. Yêu cầu môi trường

Khuyến nghị dùng đúng env của bạn:

```
D:\miniconda3\envs\course\python.exe
```

Cài thư viện (Gradio là thứ duy nhất còn thiếu):

```
D:\miniconda3\envs\course\python.exe -m pip install gradio
```

Các thư viện còn lại (`scikit-learn`, `numpy`, `pandas`, `joblib`, `nltk`, `symspellpy`) đã có sẵn.
Danh sách đầy đủ ở `requirements.txt`.

Lưu ý: cần dữ liệu NLTK ở `D:\miniconda3\envs\course\nltk_data` (wordnet,
averaged_perceptron_tagger_eng). Nếu thiếu sẽ báo lỗi khi nạp model.

## 2. Đặt file model

Thả các file `.joblib` vào **một trong** các thư mục sau (dò theo thứ tự ưu tiên):

1. `D:\ManhL\ml\report\inference\`
2. `D:\ManhL\ml\report\`
3. `D:\ManhL\ml\result\`
4. `D:\ManhL\ml\`

Tên file kỳ vọng (xem `config.py`):

| Model | Tên file |
|---|---|
| Logistic Regression | `sentiment_pipeline_v3.joblib` |
| LinearSVC | `sentiment_svm_v3.joblib` |
| Decision Tree | `sentiment_decision_tree_v3.joblib` |
| Random Forest | `sentiment_random_forest_v3.joblib` |
| Multinomial Naive Bayes | `sentiment_multinomial_nb_v3.joblib` |
| K-Nearest Neighbors | `sentiment_knn_v3.joblib` |

Nếu một model chưa có file, chọn model đó trên UI sẽ báo lỗi "Không nạp được model".
Muốn dùng tên file khác thì sửa danh sách `files` trong `config.py`.

Bundle tiền xử lý `preprocess_v2.joblib` cũng được dò trong các thư mục trên
(hiện có ở `D:\ManhL\ml\preprocess_v2.joblib`). Nên để bundle **cùng lần chạy**
với model để whitelist theo tần suất khớp chính xác.

## 2b. Tạo file `.joblib` (nếu chưa có)

Nếu bạn đã có file `.joblib` (ví dụ tải từ Colab) thì bỏ qua mục này, chỉ cần copy vào thư mục ở mục 2.

Nếu chưa có và muốn tạo lại từ `cleaned_data_v2_update.csv`, dùng script `train_and_save.py`.
**Lưu ý: script này fit lại model** (không ảnh hưởng notebook của bạn).

```
# fit tất cả model, lưu vào inference/
D:\miniconda3\envs\course\python.exe train_and_save.py

# chỉ 1 model
D:\miniconda3\envs\course\python.exe train_and_save.py --model linear_svc

# fit trên toàn bộ dữ liệu thay vì chỉ train 80%
D:\miniconda3\envs\course\python.exe train_and_save.py --split all

# in thêm metric test (chỉ khi --split train)
D:\miniconda3\envs\course\python.exe train_and_save.py --model logistic_regression --evaluate
```

- `--split train`: fit trên train 80% (`GroupShuffleSplit`, theo `name`, seed 17) — khớp cách notebook đã chạy, hợp để so với báo cáo.
- `--split all`: fit trên toàn bộ 79.291 dòng — dùng cho triển khai.
- File xuất ra đúng tên mà `config.py` đang dò, ví dụ `sentiment_svm_v3.joblib`,
  `sentiment_multinomial_nb_v3.joblib`, ... nên chỉ cần chạy một lần là UI nhận.

## 3. Chạy giao diện

```
D:\miniconda3\envs\course\python.exe D:\ManhL\ml\report\inference\app.py
```

Sau đó mở link hiện trên terminal (mặc định `http://127.0.0.1:7860`).

Trên UI:

1. Chọn model ở dropdown.
2. Nhập bình luận vào ô text.
3. Xem kết quả gồm 3 phần:
   - **Dự đoán**: nhãn + xác suất 3 lớp (nếu model hỗ trợ).
   - **Content sau tiền xử lý**: văn bản đã qua normalize → sửa chính tả → lemmatize.
   - **7 đặc trưng thống kê**: tính trên văn bản thô (giống lúc train).

Lưu ý: LinearSVC không có `predict_proba`, UI chỉ hiển thị nhãn với xác suất 1.0.

## 4. Test nhanh từng model (không cần UI)

Mỗi model có 1 file riêng, chạy trực tiếp:

```
D:\miniconda3\envs\course\python.exe D:\ManhL\ml\report\inference\model_logistic_regression.py
```

Hoặc gọi trong Python:

```python
import sys
sys.path.insert(0, r"D:\ManhL\ml\report\inference")
from predictor import load_model_predictor

predictor = load_model_predictor("logistic_regression")
print(predictor.predict("game hay nhưng quảng cáo quá nhiều"))
print(predictor.predict("😍😍😍"))   # -> guard: không liên quan
print(predictor.predict("5"))        # -> đi vào model
```

## 5. Cấu trúc thư mục

```
inference/
  app.py                        # giao diện Gradio (file cần chạy)
  config.py                     # đường dẫn, danh sách model, cấu hình tốt nhất
  preprocessing.py              # tiền xử lý text + 7 đặc trưng
  predictor.py                  # load model + bọc tiền xử lý + guard
  pipelines.py                  # factory dựng pipeline theo cấu hình (chưa fit)
  model_logistic_regression.py  # mỗi model 1 file
  model_svm.py
  model_decision_tree.py
  model_random_forest.py
  model_multinomial_nb.py
  model_knn.py
  train_and_save.py             # (tuỳ chọn) fit + lưu .joblib nếu chưa có
  requirements.txt
  README.md
```

## 6. Cấu hình model (lấy từ báo cáo)

`build_estimator()` trong mỗi file `model_*.py` trả về pipeline **chưa fit** đúng
cấu hình tốt nhất (chỉ để tham khảo; UI dùng model `.joblib` đã lưu):

| Model | Cấu hình chính |
|---|---|
| Logistic Regression | `C=5.0`, `class_weight` tiêu cực `2.2`, TF `min_df=2` |
| LinearSVC | `C=0.3`, `loss=squared_hinge`, TF `min_df=4`, weight tiêu cực `1.6` |
| Decision Tree | `gini`, `min_samples_leaf=20`, weight tiêu cực `2.4` |
| Random Forest | `n_estimators=200`, `max_features=0.01`, weight tiêu cực `1.6` |
| Multinomial NB | `alpha=0.1`, `class_prior=[1/3, 1/3, 1/3]` |
| K-Nearest Neighbors | `k=15`, `weights=distance`, `metric=euclidean` |

## 7. Guard và tiền xử lý

- Guard chạy trước model:
  - `""`, `"   "`, `"😍😍😍"`, `"!!!"` → `không liên quan`.
  - `"5"`, `"10/10"` (có số) → đưa vào model.
- Tiền xử lý giữ nguyên whitelist **thủ công + theo tần suất** (đọc từ
  `preprocess_v2.joblib`), sau đó tokenize → sửa chính tả → POS tag → lemmatize.
- 7 đặc trưng thống kê tính trên văn bản thô, khớp lúc train.

## 8. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `ModuleNotFoundError: gradio` | `python -m pip install gradio` |
| `Không nạp được model ...` | Chưa có file `.joblib`; đặt file đúng tên vào thư mục ở mục 2 |
| `CovergenceWarning` / `ConvergenceWarning` (SVM) | Cảnh báo khi load model SVM; kết quả vẫn dùng được |
| Lỗi NLTK `LookupError` | Cài dữ liệu NLTK vào `D:\miniconda3\envs\course\nltk_data` |
| Lỗi tiếng Việt trên console | Đã tự ép UTF-8 trong `config.py`; nếu vẫn lỗi, chạy `set PYTHONIOENCODING=utf-8` |
| `InconsistentVersionWarning` khi load joblib | Model train bằng version sklearn khác; thường vẫn chạy, nên kiểm tra lại vài dự đoán |

## 9. Ghi chú

- Không sửa/không chạy lại notebook train.
- Model và bundle đi kèm có thể là bản cũ; khi thay bản mới, ưu tiên để cặp
  **model + `preprocess_v2.joblib`** cùng lần chạy.
- Muốn thêm/bớt model hoặc đổi tên file: sửa `MODEL_SPECS` trong `config.py`.
