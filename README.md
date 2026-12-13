# GameReview Sentiment Desk

Giao diện web phân tích cảm xúc bình luận trò chơi trên Google Play (**Tích cực** / **Tiêu cực** / **Không liên quan**), kết hợp **FastAPI Backend** và **Next.js 16 + Tailwind CSS v4 + Apache ECharts** trên nền 6 mô hình học máy và tập dữ liệu sạch `79.291` bình luận thuộc `414` tựa game.

---

## Tính năng chính

1. **Phân tích review (`/`):**
   - **Phân tích đơn lẻ & So sánh nhiều mô hình:** Chạy suy luận tức thì (mặc định mô hình chủ lực `Logistic Regression`) hoặc so sánh mức độ đồng thuận giữa nhiều mô hình, hiển thị xác suất 3 lớp (riêng `LinearSVC` hiển thị điểm biên SVM `decision_function`), chốt chặn tiền kiểm `Guard`, đóng góp **N-gram**, văn bản sau tiền xử lý 10 bước và 7 đặc trưng thống kê bề mặt.
   - **Phân tích hàng loạt (Batch):** Dán nhiều bình luận hoặc tải tệp `.csv` (tối đa `2.000` dòng/lượt), chọn cột văn bản, xem biểu đồ phân bố và xuất kết quả `.csv`.
   - Tích hợp 9 ví dụ kiểm thử biên, lưu lịch sử phiên trên trình duyệt và xuất **Báo cáo nhanh** (Markdown `.md`).
2. **Khám phá Game (`/games` & `/games/[slug]`):**
   - Thống kê toàn tập `79.291` review / `414` tựa game, biểu đồ đối chiếu **Điểm sao (1–5★) vs Nhãn thực tế**, bảng Radar xếp hạng game theo tỷ lệ tiêu cực.
   - Xem chi tiết từng game theo phiên bản ứng dụng (`appVersion`), lọc các ca lệch sao và bấm **Test thử trên Tab 1** cho từng bình luận.
3. **So sánh mô hình (`/models`):**
   - Đối chiếu kết quả đánh giá trên tập Test (`N = 16.717`, `random_state = 17`) qua biểu đồ ECharts và bảng xếp hạng chi tiết 3 lớp.
4. **Dữ liệu & Pipeline (`/pipeline`):**
   - Kiểm tra trạng thái tài nguyên thực tế (`CSV`, `SymSpell`, `NLTK`, `6 tệp .joblib`), nạp/giải phóng mô hình trên RAM, phễu làm sạch dữ liệu (`86.945 → 79.291`), luồng `Guard` và quy chuẩn gán nhãn 3 lớp.

---

## Yêu cầu môi trường

- **Python:** `>= 3.11` (kèm `pip`)
- **Node.js:** `>= 20` (kèm `npm`)

---

## Cách 1 — Chạy nhanh 1 lệnh / 1 cú nhấp chuột (Khuyên dùng)

Launcher `start_desk.py` sẽ tự động kiểm tra thư viện Python còn thiếu, tải gói dữ liệu `NLTK` (`averaged_perceptron_tagger_eng`, `wordnet`, `omw-1.4`), cài `frontend/node_modules` nếu chưa có, khởi chạy đồng thời **FastAPI Backend** (`http://127.0.0.1:8000`) và **Next.js Frontend** (`http://localhost:3000`), rồi tự mở trình duyệt.

- **Windows:** Nhấp đúp file `START_DESK.bat`, hoặc chạy PowerShell tại thư mục gốc repository:

```powershell
python start_desk.py
```

- **macOS / Linux:**

```bash
python3 start_desk.py
```

### Tùy chọn dòng lệnh của `start_desk.py`

| Cờ | Tác dụng |
|---|---|
| `--dev` | Chạy Next.js ở chế độ `dev` (hot-reload khi sửa mã nguồn) |
| `--no-browser` | Không tự động mở trình duyệt khi khởi chạy xong |
| `--backend-port 8000` | Đổi cổng FastAPI Backend (mặc định `8000`) |
| `--frontend-port 3000` | Đổi cổng Next.js Frontend (mặc định `3000`) |

Nhấn `Ctrl + C` trong terminal để dừng cả Backend và Frontend.

---

## Cách 2 — Chạy thủ công từng Terminal

### Bước 1: Cài thư viện Backend và dữ liệu NLTK

```powershell
pip install -r backend/requirements.txt
python -c "import nltk; [nltk.download(p, quiet=True) for p in ('averaged_perceptron_tagger_eng', 'wordnet', 'omw-1.4')]"
```

### Bước 2: Khởi chạy FastAPI Backend (`http://127.0.0.1:8000`)

- **Windows (PowerShell):**

```powershell
cd backend
$env:PYTHONPATH = "."
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- **macOS / Linux:**

```bash
cd backend
PYTHONPATH=. python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Bước 3: Cài đặt & khởi chạy Next.js Frontend (`http://localhost:3000`)

Mở một terminal mới:

```powershell
cd frontend
npm install
npm run dev
```

*(Hoặc chạy bản production: `npm run build` rồi `npm run start`.)*

---

## Mô hình Random Forest (~581 MB — Tùy chọn)

Nhánh GitHub đi kèm sẵn **5/6 mô hình** (`Logistic Regression`, `LinearSVC`, `Multinomial Naive Bayes`, `Decision Tree`, `K-Nearest Neighbors`) nên ứng dụng chạy đầy đủ ngay sau khi clone.

Riêng tệp `sentiment_random_forest_v3.joblib` nặng **~581 MB** (vượt giới hạn 100 MB của GitHub) không đưa trực tiếp lên repo. Nếu muốn bật thêm `Random Forest` trên giao diện, chạy 1 lệnh sau tại thư mục gốc để fit lại và lưu vào `inference/` (hoặc `report/inference/`):

```powershell
python inference/train_and_save.py --csv cleaned_data_v2_update.csv --model random_forest --split all
```

---

## Các đường dẫn chính & Kiểm thử

| Đường dẫn | Chức năng |
|---|---|
| `http://localhost:3000/` | Trang chủ — Phân tích bình luận đơn lẻ, so sánh nhiều mô hình & Batch |
| `http://localhost:3000/games` | Khám phá dữ liệu 79.291 review & bảng Radar 414 tựa game |
| `http://localhost:3000/models` | Bảng xếp hạng & biểu đồ đối chiếu 6 mô hình học máy |
| `http://localhost:3000/pipeline` | Health Check hệ thống, nạp/giải phóng RAM, Data Funnel & quy chuẩn nhãn |
| `http://127.0.0.1:8000/docs` | Tài liệu Swagger API của FastAPI Backend |

### Chạy bộ kiểm thử tự động Backend (`pytest`)

```powershell
python -m pytest backend/tests -v
```

### Chạy giao diện Gradio tối giản (bản đóng gói cũ)

```powershell
python inference/app.py
```
