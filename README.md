# Báo cáo Đồ án — Phân loại Cảm xúc Bình luận Trò chơi Google Play

Nhánh `docs/report` lưu trữ toàn bộ mã nguồn **LaTeX (Overleaf)**, bản PDF hoàn chỉnh (`BAO_CAO_FINAL.pdf`, `overleaf_report/main.pdf`), tệp nén sẵn sàng tải lên Overleaf (`overleaf_report.zip`) và báo cáo Markdown gốc (`BAO_CAO.md`).

- **Đề tài:** *Sentiment Classification of Google Play Game Reviews Using Machine Learning (Prioritizing Negative Player Feedback Detection)*
- **Môn học:** Nhập môn Học máy và khai phá dữ liệu — Trường Công nghệ Thông tin & Truyền thông (SOICT), Đại học Bách khoa Hà Nội (HUST)

---

## Cấu trúc tài liệu báo cáo

| Tệp / Thư mục | Mô tả |
|---|---|
| `BAO_CAO_FINAL.pdf` | Bản PDF báo cáo hoàn chỉnh đã biên dịch sẵn (`2,17 MB`) |
| `overleaf_report.zip` | Gói mã nguồn LaTeX nén sẵn (`1,72 MB`) để tải trực tiếp lên Overleaf |
| `overleaf_report/main.tex` | Tệp gốc dự án LaTeX (trang bìa, mục lục, gọi các chương & tài liệu tham khảo) |
| `overleaf_report/preamble.tex` | Cấu hình gói lệnh, font tiếng Việt (`pdfLaTeX` / `XeLaTeX`) và header/footer |
| `overleaf_report/chapters/00_task_assignment.tex` | Bảng phân công công việc và đánh giá thành viên |
| `overleaf_report/chapters/01_introduction.tex` | Chương 1 — Đặt vấn đề, mục tiêu và tổng quan quy trình |
| `overleaf_report/chapters/02_dataset_labeling.tex` | Chương 2 — Thu thập dữ liệu Google Play, lọc trùng và quy chuẩn gán nhãn 3 lớp |
| `overleaf_report/chapters/03_preprocessing_eda.tex` | Chương 3 — Tiền xử lý 10 bước, SymSpell, 7 đặc trưng bề mặt và EDA |
| `overleaf_report/chapters/04_models_methodology.tex` | Chương 4 — Cơ sở lý thuyết 6 mô hình, GroupShuffleSplit và tối ưu F2 |
| `overleaf_report/chapters/05_experiments_demo.tex` | Chương 5 — Kết quả thực nghiệm, phân tích đặc trưng và ứng dụng suy luận |
| `overleaf_report/chapters/06_conclusion.tex` | Chương 6 — Kết luận và hướng phát triển |
| `overleaf_report/figures/` | 10 hình minh họa kết quả (`fig03`–`fig10`, `fig12`) và `logo_hust.png` |
| `BAO_CAO.md` | Bản tổng hợp kỹ thuật dạng Markdown |

---

## Cập nhật thông tin nhóm trước khi xuất bản

Trước khi biên dịch bản nộp chính thức, chỉnh sửa các trường giữ chỗ tại:

1. **`overleaf_report/main.tex`:**
   - `\newcommand{\GroupName}{Nhóm XX}` → tên nhóm thực tế
   - `\newcommand{\AdvisorName}{[Họ và tên Giảng viên]}` → tên giảng viên hướng dẫn
   - Bảng `Authors / Student IDs` (dòng 56–60) → họ tên và MSSV từng thành viên
2. **`overleaf_report/chapters/00_task_assignment.tex`:**
   - Cập nhật họ tên, MSSV và tỷ lệ hoàn thành trong bảng phân công công việc.

---

## Hướng dẫn biên dịch báo cáo LaTeX

### Cách 1 — Biên dịch trên Overleaf (Khuyên dùng)

1. Mở [Overleaf](https://www.overleaf.com) → chọn **New Project → Upload Project**.
2. Tải lên tệp `overleaf_report.zip` (hoặc đồng bộ trực tiếp thư mục `overleaf_report/`).
3. Vào **Menu → Compiler** chọn **`pdfLaTeX`** hoặc **`XeLaTeX`** (`preamble.tex` đã cấu hình hỗ trợ cả hai).
4. Nhấn **Recompile** để xuất PDF.

### Cách 2 — Biên dịch cục bộ (MiKTeX / TeX Live)

Mở terminal tại thư mục `overleaf_report/` và chạy **2 lần liên tiếp** để sinh đầy đủ Mục lục và tham chiếu chéo (`Hình`, `Bảng`):

- Với **XeLaTeX** (khuyên dùng trên Windows/macOS có sẵn `Times New Roman`, `Arial`, `Consolas`):

```bash
cd overleaf_report
xelatex -interaction=nonstopmode main.tex
xelatex -interaction=nonstopmode main.tex
```

- Hoặc với **pdfLaTeX** (sử dụng mã hóa `T5` / `babel` tiếng Việt):

```bash
cd overleaf_report
pdflatex -interaction=nonstopmode main.tex
pdflatex -interaction=nonstopmode main.tex
```

---

## Các nhánh khác của repository

- **`main`:** Dữ liệu sạch (`cleaned_data_v2_update.csv`), các notebook huấn luyện (`*.ipynb`), script thu thập/lọc trùng và `BAO_CAO.md`.
- **`feat/ui-sentiment-desk`:** Giao diện web **GameReview Sentiment Desk** (`Next.js 16 + Tailwind v4 + ECharts + FastAPI`) kèm hướng dẫn chạy tại [nhánh `feat/ui-sentiment-desk`](https://github.com/Another001/sentiment_comment/tree/feat/ui-sentiment-desk).
