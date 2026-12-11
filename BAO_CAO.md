# BÁO CÁO PIPELINE THU THẬP – GÁN NHÃN – TIỀN XỬ LÝ – PHÂN LOẠI CẢM XÚC REVIEW GOOGLE PLAY

**Phạm vi đọc:** chỉ các file trong `D:\ManhL\ml\report`.
**Ngày lập báo cáo:** 10/12/2026.
**Môi trường đích của người dùng:** `D:\miniconda3\envs\course`.
**Nguyên tắc:** báo cáo chỉ tổng hợp từ source code và output đã lưu trong notebook; **không chạy lại code**, không đọc dữ liệu ngoài folder `report`.
**Note**: Những đoạn importance là do người viết và chú ý thêm nó vào báo cáo
**Importance:** Về bài toán thì các mô hình sinh ra chủ yếu cho dev game biết được cảm xúc của người chơi về game để còn sửa đổi nên tập trung bắt những cảm xúc tiêu cực về game chặt hơn. Có thể để phần mục đích của dự án về ý tưởng này. Khi báo cáo không cần nói rõ những cấu hình đã chọn để làm grid, chỉ cần đưa kết quả

---

## 0. Tóm tắt điều hành

Pipeline hiện có 6 mô hình phân loại cảm xúc review game:

| Mô hình | F2 nhãn tiêu cực (test) | Accuracy (test) | F1 macro (test) | Ghi chú |
|---|---:|---:|---:|---|
| Logistic Regression | **0.9211** | 0.8878 | **0.7750** | Tốt nhất theo F2 và F1 macro; cùng split `random_state=17` |
| LinearSVC | 0.9153 | **0.8885** | 0.7489 | Accuracy cao nhất; cùng split 17 nên so sánh trực tiếp được; có cảnh báo hội tụ |
| Multinomial Naive Bayes | ≈0.90* | 0.87 | 0.69 | **Dùng Balanced Weight** (prior `[1/3,1/3,1/3]`); recall tiêu cực 0.92, precision 0.84; nhãn “không liên quan” vẫn yếu (F1 0.31) |
| Random Forest | 0.8748 | 0.8363 | 0.6943 | Có so sánh baseline weight = 1.0; có thống kê thời gian huấn luyện |
| Decision Tree | 0.8480 | 0.7730 | 0.6077 | Yếu thứ nhì trong 6 mô hình |
| K-Nearest Neighbors | 0.6985 | 0.6623 | 0.5581 | **Kém nhất**; chọn theo F1 macro, không áp dụng sàn precision |

> *F2 của NB (**Balanced Weight**) được ước tính từ precision 0.84 và recall 0.92; output cân bằng không in trực tiếp F2.

**Kết luận nhanh:**

- Nếu ưu tiên **F2/recall của nhãn tiêu cực** và cần cân bằng với F1 macro, **Logistic Regression** là lựa chọn tốt nhất theo kết quả đã lưu.
- **LinearSVC** có accuracy cao nhất và F2 xấp xỉ Logistic Regression; cả 6 mô hình nay dùng **cùng test split 17** nên so sánh trực tiếp được. LinearSVC vẫn có cảnh báo hội tụ.
- Chỉ **Logistic Regression** đạt sàn precision tiêu cực `0.85` trên cross-validation (CV precision 0.8510). Trong 4 mô hình dùng sàn `0.85` còn lại (**Decision Tree / Naive Bayes / Random Forest / SVM**), không mô hình nào đạt và phải fallback “chọn F2 cao nhất”; **KNN** khai báo sàn `0.75` nhưng code **bỏ qua** và chọn theo F1 macro. Riêng NB, báo cáo chốt theo **Balanced Weight** (precision test 0.84, chưa có CV); cấu hình weight tự quyết chỉ để tham khảo.
- **K-Nearest Neighbors** không cạnh tranh được với các mô hình còn lại trên cả 3 chỉ số test (accuracy 0.6623, F1 macro 0.5581, F2 0.6985).

---

## 1. Tổng quan pipeline

```mermaid
flowchart LR
    A[Thu thập dữ liệu<br/>Google Play top chart + review] --> B[Lọc trùng content thô]
    B --> C[Gán nhãn<br/>4 nhãn, giữ 3 nhãn]
    C --> D[Tiền xử lý văn bản<br/>+ 7 đặc trưng thống kê]
    D --> E[Lọc trùng sau xử lý<br/>bầu nhãn đa số]
    E --> F[Chia train/test theo game]
    F --> G[TF-IDF + scaler<br/>+ classifier]
    G --> H[GridSearchCV<br/>tối ưu F2 tiêu cực]
    H --> I[Đánh giá test<br/>+ lưu pipeline]
```

**Luồng theo các file hiện có:**

1. `crawl_gplay_simple.py` — crawl top chart và review Google Play.
2. `filter_duplicate_content.py` — lọc các review trùng nội dung ở mức thô.
3. `system_prompt.txt` — quy tắc gán nhãn bằng LLM (prompt).
4. `sentiment_features_v2.ipynb` — tiền xử lý, tạo 7 đặc trưng, lọc trùng sau xử lý, xuất CSV sạch.
5. Các notebook `sentiment_*_v3.ipynb` — huấn luyện, chọn siêu tham số, đánh giá và lưu mô hình.

> **Lưu ý:** folder `report` **không có** script/notebook thực thi việc gọi LLM để gán nhãn; chỉ có `system_prompt.txt`. Vì vậy bước “gán nhãn” trong báo cáo được mô tả theo quy tắc prompt, không phải theo một pipeline code cụ thể.

---

## 2. Thu thập dữ liệu (crawl)

### 2.1. File và thư viện

- File: `crawl_gplay_simple.py`
- Thư viện: `gplay_scraper` (không dùng Scrapy).
- Hàm chính:
  - `crawl_top_charts()`
  - `build_mapping()`
  - `crawl_reviews()`
  - `write_csv()`

### 2.2. Nguồn dữ liệu

| Tham số | Giá trị |
|---|---|
| Bảng xếp hạng | `TOP_FREE`, `TOP_PAID`, `TOP_GROSSING` |
| Category | `GAME` |
| Ngôn ngữ | `en` |
| Quốc gia | `us` |
| Số app mỗi bảng | `LIST_COUNT = 150` |
| Sắp xếp review | `SORT = "NEWEST"` |
| Ngưỡng install | `INSTALL_THRESHOLD = 1_000_000` |
| Review nếu install > 1.000.000 | `REVIEWS_BIG = 400` |
| Review nếu install ≤ 1.000.000 | `REVIEWS_SMALL = 150` |

**Cách xử lý:**

- Gộp 3 bảng theo thứ tự `FREE → PAID → GROSSING`.
- Bỏ trùng `appId`, giữ lần xuất hiện đầu tiên.
- Chuẩn hóa `install`: bỏ dấu `+`, dấu phẩy, chuyển thành `int`; lỗi/None → `0`.
- Ghi mapping ra `game_mapping(v3).json`.
- Crawl review từng app tuần tự; app lỗi thì log lỗi và bỏ qua, không dừng toàn bộ.
- Ghi CSV `crawl_data_v3.csv` với encoding `utf-8-sig` để mở bằng Excel.

### 2.3. Form dữ liệu crawl

| Cột | Ý nghĩa |
|---|---|
| `appId` | ID ứng dụng trên Google Play |
| `reviewId` | ID review |
| `userName` | Tên người dùng |
| `userImage` | Ảnh người dùng |
| `score` | Điểm sao của review |
| `content` | Nội dung review |
| `thumbsUpCount` | Số lượt thích review |
| `appVersion` | Phiên bản app tại thời điểm review |
| `at` | Thời điểm review |
| `name` | Tên app |
| `install` | Số install đã chuẩn hóa |

### 2.4. Điểm cần lưu ý

- Crawl theo `NEWEST`, không phải “most relevant”, nên mẫu review có thể lệch về các review mới.

---

## 3. Quy tắc gán nhãn

### 3.1. File quy tắc

- File: `system_prompt.txt`
- Vai trò: prompt cho một “expert annotator” gán nhãn review Google Play.
- Chỉ dựa trên **nội dung review**, không dựa vào số sao.
- Nếu văn bản mâu thuẫn với số sao thì **theo văn bản**.

### 3.2. Bốn nhãn đầu ra

| Nhãn | Ý nghĩa |
|---|---|
| `tích cực` | Positive |
| `tiêu cực` | Negative |
| `không liên quan` | Không có cảm xúc/không đánh giá trải nghiệm game |
| `bỏ qua` | Review không phải tiếng Anh hoặc không thể đọc được do sai chính tả|

**Quy tắc cứng:**

- Không bao giờ xuất `trung tính` hoặc `neutral`.
- Review “lukewarm/ambivalent” phải được gán `tích cực` hoặc `tiêu cực`.
- `bỏ qua` chỉ dành cho review **rõ ràng không phải tiếng Anh** hoặc sai chính tả đến mức không thể đọc.
- Không dùng `bỏ qua` cho tiếng Anh ngắn, slang, sai chính tả, viết tắt hoặc có emoji.

### 3.3. Thứ tự quyết định

1. Nếu rõ ràng không phải tiếng Anh → `bỏ qua`.
2. Nếu không có cảm xúc/đánh giá về game → `không liên quan`.
3. Nếu có **khiếu nại nghiêm trọng** → `tiêu cực`, kể cả khi có lời khen.
4. Nếu có **lời khen rõ ràng** và không có khiếu nại nghiêm trọng → `tích cực`.
5. Còn lại → `tiêu cực`.

### 3.4. Khiếu nại nghiêm trọng → tiêu cực

- Không mở được game, crash, lag, mất tài khoản/dữ liệu.
- Ép thanh toán, pay-to-win, monetization tham lam, phải trả tiền mới tiến được.
- Quá nhiều quảng cáo hoặc quảng cáo không thể bỏ qua.
- Update làm hỏng game hoặc xóa tính năng quan trọng.
- Game tệ, nhàm chán, lừa đảo, không đúng như quảng cáo.
- Yêu cầu khôi phục tính năng đã bị xóa (“bring back…”, “we want… back”).

### 3.5. Khiếu nại vừa phải (không đủ để phủ định lời khen)

- Developer ít cập nhật, thiếu giao tiếp.
- Muốn thêm nội dung, mode, đổi UI, thêm tính năng.
- “minor issue”, “a bit sad”, chi tiết nhỏ.
- Gợi ý cải thiện game.
- Developer neglect chỉ trở thành nghiêm trọng nếu game không chơi được hoặc thiếu tính năng quan trọng.

### 3.6. Một số trường hợp đặc biệt

- Greetings (“good night”, “have a nice day”) → `không liên quan`.
- Emoji-only → `không liên quan`.
- Từ ngắn + emoji (ví dụ “wow 👏”) → `tích cực` nếu thể hiện sự tán thành.
- Câu hỏi/thông tin thực tế về game → `không liên quan`.
- Câu hỏi tu từ thể hiện bực bội → `tiêu cực`.
- Gợi ý tính năng không có chỉ trích nghiêm trọng → `tích cực`.
- Yêu cầu khôi phục tính năng đã xóa → `tiêu cực`.
- Khen “no ads”, “ad-free” → `tích cực`.
- Phàn nàn quảng cáo quá nhiều/không bỏ qua/chặn tiến trình → `tiêu cực`.
- “addictive”, “too addicted”, “can’t stop playing” → `tích cực` trừ khi tác giả phàn nàn rõ về hậu quả tiêu cực.
- “interesting”, “not as simple as it looks”, “makes you think” → `tích cực`.
- Sarcasm → gán theo nghĩa thật.
- Nếu phân vân giữa tích cực và tiêu cực: chỉ chọn `tích cực` khi có lời khen rõ ràng và không có khiếu nại nghiêm trọng; ngược lại chọn `tiêu cực`.

### 3.8. Ví dụ minh họa từ prompt

| Review | Nhãn |
|---|---|
| `good night` | `không liên quan` |
| `😍😍😍` | `không liên quan` |
| `When is the next update?` | `không liên quan` |
| `Gameplay is great but the developer rarely updates it.` | `tích cực` |
| `Gameplay is great but there are way too many ads.` | `tiêu cực` |
| `Love the game, but it is missing a portrait mode.` | `tích cực` |
| `It's okay, nothing special.` | `tiêu cực` |
| `Why is this game so broken?` | `tiêu cực` |
| `very fun, love the cat, top tier, also no ads, beautiful, but it does have some ads 😔` | `tích cực` |
| `pretty good game. Just a lot of waiting on ads for fish and bonuses.` | `tích cực` |
| `boring and it crashes constantly` | `tiêu cực` |
| `average game, nothing special` | `tiêu cực` |

---

## 4. Lọc trùng

Có **hai tầng lọc trùng** trong pipeline.

### 4.1. Tầng 1 — lọc trùng content thô

**File:** `filter_duplicate_content.py`

**Quy tắc:**

- Chuẩn hóa mức L1:
  - `strip`
  - `lowercase`
  - gộp khoảng trắng liên tiếp thành một khoảng trắng
- **Giữ nguyên dấu câu/emoji**, nên `"Good !"` và `"Good :))"` được coi là khác nhau.
- Giữ bản ghi xuất hiện **đầu tiên**, xóa các bản trùng phía sau.
- Dòng `content` rỗng/NaN **không** bị coi là trùng; giữ nguyên tất cả.
- Giữ nguyên dữ liệu gốc (mọi cột), chỉ lọc bớt dòng.
- Nếu file crawl chưa có `appId`, bổ sung bằng cách join theo `name` từ file mapping JSON.


### 4.2. Tầng 2 — lọc trùng sau tiền xử lý

**File:** `sentiment_features_v2.ipynb`, mục 6.

**Quy tắc:**

- Gom nhóm theo `content_processed` (chuỗi đã qua tiền xử lý, đã strip).
- Nếu cùng nội dung và **cùng nhãn**: giữ 1 dòng.
- Nếu cùng nội dung nhưng **khác nhãn**: bầu nhãn đa số.
- Nếu hòa phiếu: **loại toàn bộ nhóm**.

**Kết quả đã lưu:**

| Chỉ số | Giá trị |
|---|---:|
| Trước dedup | 84.140 |
| Dòng thuộc nhóm trùng-nhưng-khác-nhãn | 547 |
| Dòng bị loại vì hòa phiếu | 117 |
| Dòng bị loại do trùng nội dung | 4.786 |
| Sau dedup tự động | **79.237** |
| Tổng số dòng bị loại | 4.903 |

**Phân bố nhãn sau dedup tự động:**

| Nhãn | Số dòng | Tỷ lệ |
|---|---:|---:|
| `tích cực` | 40.393 | 50.98% |
| `tiêu cực` | 35.322 | 44.58% |
| `không liên quan` | 3.522 | 4.45% |
| **Tổng** | **79.237** | **100%** |

**Bổ sung gán nhãn tay:** 117 dòng hòa phiếu được gán nhãn tay trong `mannual_label_same_label.csv` (giữ 109 dòng, bỏ 8 dòng `bỏ qua`/không hợp lệ). Sau khi gộp trùng nội dung, thêm **53 dòng**, đưa file cuối cùng lên **79.291 dòng** với `tích cực` 40.413; `tiêu cực` 35.329; `không liên quan` 3.549.

---

## 5. Tiền xử lý và đặc trưng

### 5.1. File và đầu vào/đầu ra

- File: `sentiment_features_v2.ipynb`
- Input: `D:\ManhL\ml\data_update.csv`
- Output cuối: `D:\ManhL\ml\report\cleaned_data_v2_update.csv`
- Bundle tiền xử lý: `preprocess_v2.joblib` (phần dump bundle bị comment trong lần chạy mới)
- File phụ: `removed_records.csv` (bản ghi bị loại), `mannual_label_same_label.csv` (nhãn tay cho phiếu hòa)
- Nhãn giữ lại: `['tích cực', 'tiêu cực', 'không liên quan']`

### 5.2. Các bước tiền xử lý

Thứ tự xử lý trong `preprocess_text`:

1. Viết thường toàn bộ văn bản.
2. Chuẩn hóa dấu nháy cong `’` → `'`.
3. Gộp ký tự lặp:
   - `re.sub(r'(.)\1{2,}', r'\1\1', text)`
   - Ví dụ: `sooooo` → `soo`.
4. Mở rộng contraction:
   - `isn't` → `is not`
   - `don't` → `do not`
   - `can't` → `can not`
   - `i'm` → `i am`
   - v.v.
5. Tokenize bằng pattern:
   - `[a-z0-9]+(?:'[a-z]+)?`
   - Giữ được `p2w`, `f2p`, `2024`, `don't` (sau khi contraction đã mở rộng).
6. Sửa chính tả an toàn.
7. **Bỏ stopwords bị comment trong code**, nên hiện tại **không bỏ stopwords**. Các biến `STOP_WORDS`, `NEGATION_WORDS`, `CONTRAST_WORDS` vẫn được khai báo nhưng không dùng để lọc.
**IMPORTANT**: Không bỏ stopword vì những từ dừng có mang ý nghĩa biểu đạt cảm xúc, ví dụ như từ 'so', 'but'. Thực tế khi nhóm thử với trường hợp thêm stopword độ chính xác thấp hơn
8. POS tagging bằng `nltk.pos_tag`.
9. Lemmatization bằng `WordNetLemmatizer`.
10. Bỏ ký tự không phải `[a-z0-9]` sau lemmatization.
11. Ghép token bằng khoảng trắng.

### 5.3. Sửa chính tả an toàn

**Cấu hình:**

- `SPELL_MAX_EDIT_DISTANCE = 1`
- `AUTO_WHITELIST_MIN_COUNT = 5`
- Từ điển SymSpell: `frequency_dictionary_en_82_765.txt`

**Quy tắc `correct_spelling`:**

1. Token có chữ số (ví dụ `p2w`, `f2p`, `2024`) hoặc ngắn hơn 3 ký tự → giữ nguyên.
2. Token nằm trong `MANUAL_WHITELIST` hoặc xuất hiện **≥ 5 lần** trong corpus → giữ nguyên.
3. Token đã là từ tiếng Anh hợp lệ trong từ điển → giữ nguyên.
4. Còn lại: chỉ sửa nếu có gợi ý trong khoảng cách **1 ký tự**; chọn gợi ý có tần suất cao nhất.

**Manual whitelist** gồm các thuật ngữ game như:

`gacha`, `gatcha`, `p2w`, `f2p`, `op`, `devs`, `nerf`, `buff`, `rng`, `moba`, `rpg`, `mmorpg`, `fps`, `pve`, `pvp`, `afk`, `dlc`, `dps`, `laggy`, `gameplay`, `farming`, `grind`, `skins`, `gems`, `kewl`, `luv`, `pls`, `thx`, `imo`, `idk`, `ngl`, `tbh`, `gg`, `ez`, `noob`, `addictive`, `buggy`, `glitchy`, `paywall`, `microtransaction`…

**Ví dụ output đã lưu:**

| Token gốc | Sau sửa |
|---|---|
| `helo` | `help` |
| `recieve` | `recieve` |
| `gacha` | `gacha` |
| `gameplay` | `gameplay` |
| `devs` | `devs` |
| `laggy` | `laggy` |
| `p2w` | `p2w` |
| `op` | `op` |
| `kewl` | `kewl` |
| `pve` | `pve` |

### 5.4. 7 đặc trưng thống kê

Các đặc trưng được tính trên **văn bản gốc** (`content_raw`), trước khi làm sạch:

| Đặc trưng | Cách tính |
|---|---|
| `word_count` | Số “word” theo regex `[A-Za-z]+(?:['’][A-Za-z]+)?|\d+` |
| `character_count` | Độ dài chuỗi ký tự |
| `average_word_length` | Tổng độ dài word / `word_count`; nếu 0 → 0.0 |
| `stopwords_count` | Số word thuộc `ENGLISH_STOP_WORDS` |
| `special_characters_count` | Số ký tự không phải alphanumeric và không phải whitespace |
| `numeric_values_count` | **Số chữ số**, không phải số “giá trị số” |
| `uppercase_words_count` | Số word dài >1, toàn chữ cái và viết hoa toàn bộ |

### 5.5. Kết quả làm sạch

| Chỉ số | Giá trị |
|---|---:|
| Số dòng ngoài 3 nhãn bị loại | 2.117 |
| Số review hợp lệ ban đầu | 84.828 |
| Số dòng rỗng sau tiền xử lý bị loại | 688 |
| Số dòng còn lại trước dedup | 84.140 |
| Số dòng sau dedup tự động | 79.237 |
| Số dòng bổ sung từ gán nhãn tay (sau gộp trùng nội dung) | +53 |
| **Số dòng cuối cùng** | **79.291** |

**Phân bố trước dedup:**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 44.632 |
| `tiêu cực` | 35.888 |
| `không liên quan` | 4.308 |

**Phân bố sau dedup tự động:** `tích cực` 40.393; `tiêu cực` 35.322; `không liên quan` 3.522. Sau đó, 117 dòng hòa phiếu được gán nhãn tay trong `mannual_label_same_label.csv` (giữ 109 dòng hợp lệ, bỏ 8 dòng `bỏ qua`/không hợp lệ); sau khi gộp trùng nội dung, thêm **53 dòng**, đưa về **79.291 dòng**. Danh sách bản ghi bị loại được xuất ra `removed_records.csv`.

### 5.6. Cột trong file sạch

Thứ tự cột ưu tiên:

`reviewId`, `score`, `thumbsUpCount`, `appVersion`, `at`, `name`, `install`, `content_original`, `content`, 7 đặc trưng thống kê, `label`.

**Điểm đáng chú ý:**

- `content_original` là văn bản gốc.
- `content` là văn bản đã tiền xử lý và là input cho model.
- `userName`, `userImage` bị loại để tránh PII.
- **Không giữ `appId`** trong file sạch; việc nhóm train/test dùng `name`.

### 5.7. Bundle tiền xử lý

`preprocess_v2.joblib` dự kiến lưu:

- `corpus_freq`
- `manual_whitelist`
- `auto_whitelist_min_count`
- `spell_max_edit_distance`
- `labels_to_keep`

Trong lần chạy mới, cell dump bundle bị comment nên file `preprocess_v2.joblib` không được tạo.

---

## 6. Thống kê dữ liệu huấn luyện

### 6.1. Phân bố nhãn cuối

| Nhãn | Số dòng | Tỷ lệ |
|---|---:|---:|
| `tích cực` | 40.413 | 50.97% |
| `tiêu cực` | 35.329 | 44.56% |
| `không liên quan` | 3.549 | 4.48% |
| **Tổng** | **79.291** | **100%** |

- Số game (`name`) duy nhất: **414**.
- Nhãn `không liên quan` là lớp thiểu số rõ rệt (4.48%), trong khi tiêu cực chiếm 44.56%.

### 6.2. Độ dài review

Trên `content` đã xử lý:

| Chỉ số | Giá trị |
|---|---:|
| Count | 79.291 |
| Mean | 23.65 từ |
| Std | 24.84 |
| Min | 1 |
| 25% | 6 |
| Median | 13 |
| 75% | 32 |
| Max | 442 |

### 6.3. Thống kê 7 đặc trưng

| Đặc trưng | Mean | Std | Min | Median | Max |
|---|---:|---:|---:|---:|---:|
| `word_count` | 23.182 | 24.351 | 1 | 13 | 439 |
| `character_count` | 121.257 | 128.676 | 2 | 67 | 2.659 |
| `average_word_length` | 4.232 | 0.918 | 1 | 4.1 | 20.5 |
| `stopwords_count` | 11.638 | 13.305 | 0 | 6 | 198 |
| `special_characters_count` | 3.655 | 6.290 | 0 | 2 | 492 |
| `numeric_values_count` | 0.601 | 1.720 | 0 | 0 | 39 |
| `uppercase_words_count` | 0.378 | 2.557 | 0 | 0 | 90 |

### 6.4. Top 10 game nhiều review nhất

| Game | Số review |
|---|---:|
| Fate/Grand Order (English) | 372 |
| True Skate | 370 |
| Solitaire Associations Journey | 365 |
| GODDESS OF VICTORY: NIKKE | 361 |
| Love and Deepspace | 359 |
| Last Asylum: Plague | 357 |
| The Tower - Idle Tower Defense | 356 |
| Bus Traffic Fever! | 350 |
| Golf Clash - Golfing Simulator | 349 |
| Honkai: Star Rail | 348 |

---

## 7. Chia train/test

| Notebook | Hàm chia | `random_state` | Train | Test | Game trùng | Content trùng |
|---|---|---:|---:|---:|---:|---:|
| Logistic Regression | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.574 | 16.717 | 0 | 0 |
| LinearSVC | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.574 | 16.717 | 0 | 0 |
| Multinomial NB | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.574 | 16.717 | 0 | 0 |
| Random Forest | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.574 | 16.717 | 0 | 0 |
| Decision Tree | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.574 | 16.717 | 0 | 0 |
| K-Nearest Neighbors | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.574 | 16.717 | 0 | 0 |

### 7.1. Phân bố train/test (tất cả mô hình dùng chung `random_state=17`)

**Train (62.574):**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 31.655 |
| `tiêu cực` | 28.138 |
| `không liên quan` | 2.781 |

**Test (16.717):**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 8.758 |
| `tiêu cực` | 7.191 |
| `không liên quan` | 768 |

---

## 8. Thiết lập mô hình và chọn siêu tham số

### 8.1. Cấu hình chung

**Vectorizer:**

```python
TFIDF_PARAMS = dict(
    use_idf=False,
    norm='l2',
    ngram_range=(1, 2),
    min_df=2,
    max_df=0.95,
    lowercase=False,
)
```

**Lưu ý:** dù dùng `TfidfVectorizer`, `use_idf=False` nên thực chất đây là **term frequency** chuẩn hóa L2, **không có IDF**. Văn bản đã được lowercase từ preprocessing nên `lowercase=False` là hợp lý.
**IMPORTANT:** ở đây sử dụng term frequency do phần idf ko có tác dụng trong việc đo cảm xúc trong văn bản mà chỉ là sự phân biệt giữa các văn bản.

**7 đặc trưng thống kê:**

- Logistic Regression, SVM, Decision Tree, Random Forest, KNN: `StandardScaler`.
- Multinomial NB: `MinMaxScaler(clip=True)` để giữ đặc trưng không âm (yêu cầu của MNB).
- KNN là thuật toán dựa trên khoảng cách nên **bắt buộc** phải scale; notebook dùng `StandardScaler` cho 7 đặc trưng thống kê.

**Mục tiêu tối ưu:**

- Dùng **F2 của riêng nhãn `tiêu cực`** (one-vs-rest), không dùng macro 3 lớp.
- F2 (β=2) cho recall trọng số gấp 4 lần precision, phù hợp khi bỏ sót tiêu cực là lỗi đắt.
- Có **sàn precision tiêu cực tối thiểu** `MIN_NEGATIVE_PRECISION = 0.85`.
- Sau khi tìm cấu hình, lọc các cấu hình có `mean_test_neg_precision >= 0.85`, rồi chọn F2 cao nhất.
- Nếu **không có cấu hình nào đạt sàn**, code in cảnh báo và **fallback chọn F2 cao nhất** (kể cả precision thấp).
- **Ngoại lệ — KNN:** notebook KNN khai báo `MIN_NEGATIVE_PRECISION = 0.75` nhưng **không áp dụng lọc precision**; code chọn trực tiếp cấu hình có **F1 macro cao nhất** (`mean_test_f1_macro`). Vì vậy KNN không so sánh cùng tiêu chí F2 với 5 mô hình còn lại.
- **Ngoại lệ — Naive Bayes:** kết quả cuối của NB dùng **Balanced Weight** (`class_prior` cân bằng `[1/3, 1/3, 1/3]`, `alpha=0.1`) thay vì weight tự quyết; cấu hình weight tự quyết giữ làm tham khảo (mục 9.3).

**Cross-validation:**

- Logistic Regression: `GroupKFold(3)`.
- LinearSVC: `GroupKFold(3)`.
- Decision Tree: `GroupKFold(3)` (mô tả trong markdown ghi 5, nhưng code là 3).
- Random Forest: `GroupKFold(3)`.
- Multinomial NB: `GroupKFold(5)` (chạy cho cấu hình weight tự quyết; cấu hình Balanced Weight chưa có CV).
- K-Nearest Neighbors: `GroupKFold(3)`.

**Dữ liệu dùng để search:**

| Mô hình | Dữ liệu search | Ghi chú |
|---|---|---|
| Logistic Regression | Toàn bộ train 62.574 | Grid thực tế chỉ 1 cấu hình |
| Multinomial NB | Toàn bộ train 62.574 | Grid thực tế 3 α × 6 weight = 18 cấu hình; sau đó chốt thêm cấu hình Balanced Weight |
| Decision Tree | **20.000 dòng đầu** của train 62.574 | Sau đó refit trên toàn bộ train |
| Random Forest | **20.000 dòng đầu** của train 62.574 | Sau đó refit trên toàn bộ train |
| LinearSVC | **20.000 dòng đầu** của train 62.574 | Sau đó refit trên toàn bộ train |
| K-Nearest Neighbors | Toàn bộ train 62.574 | Chọn theo F1 macro, không lọc precision; `algorithm='brute'` |

> Việc Decision Tree / Random Forest / LinearSVC chỉ search trên 20.000 dòng là một **hạn chế phương pháp luận**: siêu tham số có thể không tối ưu cho toàn bộ ~62,6 nghìn dòng. Cần ghi rõ khi so sánh.

### 8.2. Bảng cấu hình đã chọn

| Mô hình | Vectorizer | Scaler 7 features | Cấu hình classifier được chọn | CV |
|---|---|---|---|---|
| Logistic Regression | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `StandardScaler` | `C=5.0`, `class_weight`: tiêu cực `2.2`, còn lại `1.0`, `max_iter=2000` | `GroupKFold(3)` |
| LinearSVC | TF (1,2), `min_df=4` (chọn), `max_df=0.95`, no IDF, L2 | `StandardScaler` | `C=0.3`, `loss='squared_hinge'`, `class_weight`: tiêu cực `1.6`, `dual=True`, `max_iter=5000` | `GroupKFold(3)` |
| Decision Tree | TF (1,2), `min_df=2`, không `max_df`, no IDF, L2 | `StandardScaler` | `criterion='gini'`, `max_depth=None`, `min_samples_leaf=20`, `ccp_alpha=0.0`, `max_features=None`, `class_weight`: tiêu cực `2.4` | `GroupKFold(3)` |
| Random Forest | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `StandardScaler` | `criterion='gini'`, `n_estimators=200`, `max_depth=None`, `min_samples_leaf=1`, `max_features=0.01`, `class_weight`: tiêu cực `1.6` | `GroupKFold(3)` |
| Multinomial NB (**Balanced Weight**) | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `MinMaxScaler(clip=True)` | `alpha=0.1`, `class_prior=[0.3333, 0.3333, 0.3333]`; weight tự quyết `[0.030657, 0.620381, 0.348962]` chỉ tham khảo | `GroupKFold(5)`* |
| K-Nearest Neighbors | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `StandardScaler` | `n_neighbors=15`, `weights='distance'`, `metric='euclidean'`, `algorithm='brute'`, `n_jobs=1`; **không có `class_weight`** | `GroupKFold(3)` |

> *CV trong notebook được chạy cho cấu hình weight tự quyết; cấu hình **Balanced Weight** hiện chỉ có kết quả test (mục 9.3).

**Thứ tự lớp của `class_prior`:** `['không liên quan', 'tiêu cực', 'tích cực']` (theo `TRAIN_CLASSES` đã sort).

> **Lưu ý về KNN:** `KNeighborsClassifier` không có tham số `class_weight`, nên không thể tăng trọng số trực tiếp cho nhãn tiêu cực. Cách duy nhất để điều chỉnh là đổi `n_neighbors`, `weights`, `metric`. KNN là "lazy learner": fit chỉ lưu dữ liệu, chi phí chính nằm ở lúc dự đoán.

### 8.3. Grid thực tế theo code

| Mô hình | Grid thực tế | Số cấu hình |
|---|---|---:|
| Logistic Regression | `C=[5.0]`, `class_weight` tiêu cực `[2.2]` | 1 |
| Decision Tree | weight `[2.4]`; criterion `[gini, entropy]`; max_depth `[None, 2000, 20000]`; min_samples_leaf `[5, 10, 20]`; ccp_alpha `[0.0]`; max_features `[None, sqrt, 0.01]` | 54 |
| Random Forest | weight `[1.5, 1.6, 1.7]`; max_depth `[None, 20000, 50000]`; min_samples_leaf `[1]`; max_features `[0.01, 0.05]` | 18 (×3 fold = 54 fit) |
| LinearSVC | min_df `[2, 3, 4]`; C `[0.5, 0.3]`; loss `[squared_hinge]`; weight `[1.5, 1.6]` | 12 |
| Multinomial NB | α `[0.01, 0.1, 0.001]` × weight `[1.0, 1.2, 1.4, 1.6, 1.8, 2.0]` | 18 (theo source hiện tại) |
| K-Nearest Neighbors | k `[15, 25, 35, 45, 50]` × weights `[uniform, distance]` × metric `[cosine, euclidean]` | 20 (×3 fold = 60 fit) |
---

## 9. Kết quả từng mô hình

### 9.1. Logistic Regression

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `LogisticRegression(C=5.0, max_iter=2000)`
- `class_weight = {'không liên quan': 1.0, 'tiêu cực': 2.2, 'tích cực': 1.0}`

**Cross-validation (`GroupKFold(3)`):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | **0.9148 ± 0.0043** |
| CV Recall tiêu cực | 0.9322 |
| CV Precision tiêu cực | 0.8510 |
| CV F1 macro | 0.7516 |
| Đạt sàn precision 0.85? | **Có** |

**Test (16.717 dòng, split 17):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | **0.8878** |
| F1 macro | **0.7750** |
| F2 tiêu cực | **0.9211** |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.67 | 0.43 | 0.52 | 768 |
| `tiêu cực` | 0.85 | 0.94 | 0.89 | 7.191 |
| `tích cực` | 0.93 | 0.89 | 0.91 | 8.758 |
| Macro avg | 0.82 | 0.75 | 0.77 | 16.717 |
| Weighted avg | 0.89 | 0.89 | 0.88 | 16.717 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 327 | 270 | 171 |
| `tiêu cực` | 48 | 6.757 | 386 |
| `tích cực` | 111 | 889 | 7.758 |

**Nhận xét:**

- Recall tiêu cực 0.94, precision 0.85: ưu tiên bắt tiêu cực nhưng vẫn giữ precision khá.
- Nhãn `không liên quan` vẫn yếu (F1 0.52), nhưng tốt hơn NB/DT.

---

### 9.2. Decision Tree

**Cấu hình:**

- TF (1,2), `min_df=2`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `DecisionTreeClassifier(random_state=42)` (split dùng `random_state=17`)
- `criterion='gini'`, `max_depth=None`, `min_samples_leaf=20`, `ccp_alpha=0.0`, `max_features=None`
- `class_weight`: tiêu cực `2.4`, còn lại `1.0`

**Cross-validation (`GroupKFold(3)`, search trên 20.000 dòng):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | 0.8263 ± 0.0042 |
| CV Recall tiêu cực | 0.8791 |
| CV Precision tiêu cực | **0.6670** |
| CV F1 macro | 0.5474 |
| Đạt sàn precision 0.85? | **Không** (fallback chọn F2 cao nhất) |

**Test (16.717 dòng, split 17, fit trên toàn bộ 62.574):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.7730 |
| F1 macro | 0.6077 |
| F2 tiêu cực | 0.8480 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.51 | 0.16 | 0.24 | 768 |
| `tiêu cực` | 0.69 | 0.90 | 0.78 | 7.191 |
| `tích cực` | 0.89 | 0.72 | 0.80 | 8.758 |
| Macro avg | 0.70 | 0.59 | 0.61 | 16.717 |
| Weighted avg | 0.79 | 0.77 | 0.77 | 16.717 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 123 | 506 | 139 |
| `tiêu cực` | 50 | 6.458 | 683 |
| `tích cực` | 67 | 2.350 | 6.341 |

**Nhận xét:**

- Precision tiêu cực rất thấp (0.67 CV, 0.69 test) do weight 2.4 đẩy mạnh recall.
- Nhãn `không liên quan` vẫn bị bỏ qua phần lớn (recall 0.16).
- Là mô hình yếu thứ nhì trong 6 mô hình (chỉ sau KNN).

---

### 9.3. Multinomial Naive Bayes

**Cấu hình tham khảo (weight tự quyết):**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `MinMaxScaler(clip=True)` cho 7 đặc trưng
- `MultinomialNB(alpha=0.1)`
- `class_prior` theo weight tiêu cực `2.0`: `[0.030657, 0.620381, 0.348962]`

> **Kết quả chốt của NB dùng Balanced Weight** ở cuối mục 9.3; các bảng cross-validation/test/classification/confusion ngay dưới đây là của cấu hình **weight tự quyết**, giữ để tham khảo.

**Cross-validation (`GroupKFold(5)`, weight tự quyết — tham khảo):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | 0.9116 ± 0.0102 |
| CV Recall tiêu cực | **0.9565** |
| CV Precision tiêu cực | **0.7679** |
| CV F1 macro | 0.5822 |
| Đạt sàn precision 0.85? | **Không** (fallback chọn F2 cao nhất) |

**Test (16.717 dòng, split 17, weight tự quyết — tham khảo):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.8424 |
| F1 macro | 0.5814 |
| F2 tiêu cực | 0.9127 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.89 | **0.01** | **0.02** | 768 |
| `tiêu cực` | 0.77 | 0.96 | 0.85 | 7.191 |
| `tích cực` | 0.93 | 0.82 | 0.87 | 8.758 |
| Macro avg | 0.86 | 0.60 | 0.58 | 16.717 |
| Weighted avg | 0.86 | 0.84 | 0.82 | 16.717 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 8 | 521 | 239 |
| `tiêu cực` | 1 | 6.891 | 299 |
| `tích cực` | 0 | 1.575 | 7.183 |

**Kết quả chốt — Balanced Weight:**
**Importance**: Khi báo cáo sử dụng kết quả thu được của cấu hình này nhé, còn phía trên để lại phần tham khảo

- Weight cân bằng: `không liên quan = 7.5002`, `tiêu cực = 0.7413`, `tích cực = 0.6589`
- `class_prior` cân bằng: `[0.3333, 0.3333, 0.3333]`
- `alpha` dùng lại từ bước tinh chỉnh: `0.1`
- Kết quả test (dùng chính thức):

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | **0.87** |
| F1 macro | **0.69** |
| F2 tiêu cực (ước tính từ precision 0.84 và recall 0.92) | **≈ 0.9028** |

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.56 | 0.21 | 0.31 | 768 |
| `tiêu cực` | 0.84 | 0.92 | 0.88 | 7.191 |
| `tích cực` | 0.90 | 0.88 | 0.89 | 8.758 |
| Macro avg | 0.77 | 0.67 | 0.69 | 16.717 |
| Weighted avg | 0.86 | 0.87 | 0.86 | 16.717 |

**Nhận xét (theo kết quả chốt — Balanced Weight):**

- Recall tiêu cực **0.92**, precision **0.84**, F1 tiêu cực **0.88**: vẫn bắt tiêu cực tốt nhưng precision thấp hơn LR (0.85) và SVM (0.87).
- F1 macro **0.69**, cải thiện rõ so với weight tự quyết (0.58) nhờ prior cân bằng.
- Nhãn `không liên quan` vẫn yếu: recall **0.21**, F1 **0.31**; đây là hạn chế lớn nhất của NB.
- **Mô hình Balanced Weight chưa được lưu** thành `.joblib`; notebook hiện chỉ lưu `best_model` của cấu hình weight tự quyết.
- Tham khảo — cấu hình weight tự quyết: recall tiêu cực 0.96, precision 0.77, F1 macro 0.58; gần như không dự đoán được `không liên quan` (8/768 đúng).

**Thí nghiệm bổ sung — Bag of Words (`CountVectorizer`) + Balanced Weight:**

- Thay TF bằng `CountVectorizer` (cùng `ngram_range=(1,2)`, `min_df=2`, `max_df=0.95`).
- Grid BoW: `alpha` × weight; cấu hình CV tốt nhất theo F2: `alpha=0.1`, weight tiêu cực `1.2`; CV F2 tiêu cực `0.8826 ± 0.0127`; CV recall `0.8893`; CV precision `0.8571`; CV F1 macro `0.6488`.
- Mô hình BoW **chốt dùng Balanced Weight** (`class_prior=[1/3,1/3,1/3]`, `alpha=0.1`).
- Kết quả test: Accuracy **0.8635**; F1 macro **0.7423**; F2 tiêu cực **0.8794**.

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.45 | 0.47 | 0.46 | 768 |
| `tiêu cực` | 0.87 | 0.88 | 0.88 | 7.191 |
| `tích cực` | 0.89 | 0.88 | 0.89 | 8.758 |
| Macro avg | 0.74 | 0.75 | 0.74 | 16.717 |
| Weighted avg | 0.86 | 0.86 | 0.86 | 16.717 |

> Nhận xét: BoW cho F1 macro cao hơn NB TF-IDF Balanced (0.7423 so với 0.69) và nhãn `không liên quan` tốt hơn nhiều (F1 0.46 so với 0.31), nhưng F2 tiêu cực thấp hơn (0.8794 so với ≈0.9028).

---

### 9.4. Random Forest

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `RandomForestClassifier(random_state=42)` (split dùng `random_state=17`)
- `criterion='gini'`, `n_estimators=200` (chọn ở bước 6b), `max_depth=None`, `min_samples_leaf=1`, `max_features=0.01`
- `class_weight`: tiêu cực `1.6`, còn lại `1.0`

**Cross-validation (`GroupKFold(3)`, search trên 20.000 dòng):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | 0.8517 ± 0.0077 |
| CV Recall tiêu cực | 0.8694 |
| CV Precision tiêu cực | **0.7884** |
| CV F1 macro | 0.6592 |
| Đạt sàn precision 0.85? | **Không** (fallback chọn F2 cao nhất) |

**Chọn số cây:**

| `n_estimators` | CV F2 | CV Recall | CV Precision | CV F1 macro | Fit time trung bình |
|---:|---:|---:|---:|---:|---:|
| 200 | 0.8525 | 0.8695 | 0.7913 | 0.6629 | 68.50 s |
| 400 | **0.8527** | 0.8694 | 0.7922 | 0.6608 | 136.01 s |
| 500 | 0.8520 | 0.8688 | 0.7915 | 0.6620 | 167.85 s |

- F2 tốt nhất tại 400 cây.
- Chọn **200 cây** vì nằm trong khoảng 1 độ lệch chuẩn của F2 tốt nhất và ít thời gian huấn luyện hơn.
- Không mức `n_estimators` nào đạt sàn precision 0.85.

**Test (16.717 dòng, split 17, fit trên toàn bộ 62.574):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.8363 |
| F1 macro | 0.6943 |
| F2 tiêu cực | 0.8748 |
| Recall tiêu cực | 0.8931 |
| Precision tiêu cực | 0.8086 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.52 | 0.29 | 0.38 | 768 |
| `tiêu cực` | 0.81 | 0.89 | 0.85 | 7.191 |
| `tích cực` | 0.88 | 0.84 | 0.86 | 8.758 |
| Macro avg | 0.74 | 0.67 | 0.69 | 16.717 |
| Weighted avg | 0.83 | 0.84 | 0.83 | 16.717 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 226 | 221 | 321 |
| `tiêu cực` | 81 | 6.422 | 688 |
| `tích cực` | 126 | 1.299 | 7.333 |

**So sánh baseline và tuned (test):**

| Mô hình | Accuracy | F1 macro | Recall tiêu cực | Precision tiêu cực | F2 tiêu cực |
|---|---:|---:|---:|---:|---:|
| RF baseline (weight tiêu cực = 1.0, 200 cây) | **0.8388** | **0.6947** | 0.8824 | **0.8231** | 0.8698 |
| RF tuned (weight tiêu cực = 1.6, 200 cây) | 0.8363 | 0.6943 | **0.8931** | 0.8086 | **0.8748** |

**Nhận xét:**

- Tuned chỉ tăng nhẹ recall/F2, đổi lại giảm nhẹ accuracy/precision.
- Weight 1.6 đẩy nhãn tiêu cực lên **56.66% trọng số hiệu dụng**, vượt 50%; notebook có cảnh báo dễ tăng false positive.
- Nhãn `không liên quan` vẫn yếu (F1 0.38).

---

### 9.5. LinearSVC

**Cấu hình:**

- TF (1,2), `min_df=4` (chọn), `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `LinearSVC(C=0.3, loss='squared_hinge', dual=True, max_iter=5000, random_state=42)` (split dùng `random_state=17`)
- `class_weight`: tiêu cực `1.6`, còn lại `1.0`

**Cross-validation (`GroupKFold(3)`, search trên 20.000 dòng):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | 0.8949 ± 0.0074 |
| CV Recall tiêu cực | 0.9099 |
| CV Precision tiêu cực | **0.8395** |
| CV F1 macro | 0.6732 |
| Đạt sàn precision 0.85? | **Không** (fallback chọn F2 cao nhất) |

**Test (16.717 dòng, split 17, fit trên toàn bộ 62.574):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | **0.8885** |
| F1 macro | 0.7489 |
| F2 tiêu cực | 0.9153 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.70 | 0.32 | 0.44 | 768 |
| `tiêu cực` | 0.87 | 0.93 | 0.90 | 7.191 |
| `tích cực` | 0.92 | 0.91 | 0.91 | 8.758 |
| Macro avg | 0.83 | 0.72 | 0.75 | 16.717 |
| Weighted avg | 0.88 | 0.89 | 0.88 | 16.717 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 246 | 282 | 240 |
| `tiêu cực` | 29 | 6.677 | 485 |
| `tích cực` | 76 | 752 | 7.930 |

**Cảnh báo khi chạy:**

- `ConvergenceWarning: Liblinear failed to converge, increase the number of iterations.`
- Cảnh báo xuất hiện ở bước search và/hoặc fit cuối. Cần tăng `max_iter` hoặc kiểm tra scale nếu muốn đảm bảo hội tụ.

**Nhận xét:**

- Accuracy cao nhất trong 6 mô hình (0.8885), F2 tiêu cực 0.9153 rất sát Logistic Regression.
- Precision tiêu cực CV 0.8395, **thiếu 0.0105** so với sàn 0.85.
- Có cảnh báo hội tụ, nên kết quả có thể chưa ổn định.

---

### 9.6. K-Nearest Neighbors

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `KNeighborsClassifier(n_neighbors=15, weights='distance', metric='euclidean', algorithm='brute', n_jobs=1)`
- **Không có `class_weight`**; không thể tăng trọng số trực tiếp cho nhãn tiêu cực.

**Đặc trưng đầu vào (mẫu 2.000 dòng train):**

- `shape = (2000, 6066)`
- `nnz = 68.089` — ma trận thưa nhiều chiều.

**Cross-validation (`GroupKFold(3)`, search trên toàn bộ train 62.574):**

| Chỉ số | Giá trị |
|---|---:|
| Cấu hình chọn | `k=15`, `weights='distance'`, `metric='euclidean'` |
| CV F1 macro | 0.5531 ± 0.0115 |
| CV F2 tiêu cực | 0.6936 ± 0.0061 |
| CV Recall tiêu cực | 0.6810 |
| CV Precision tiêu cực | 0.7491 |
| Sàn precision khai báo | 0.75 |
| Đạt sàn precision? | **Không** — và code **không lọc** theo sàn |

> **Lưu ý quan trọng:** KNN khai báo `MIN_NEGATIVE_PRECISION = 0.75` nhưng **không áp dụng**. Code chọn trực tiếp cấu hình có **F1 macro lớn nhất**. Cấu hình được chọn có precision tiêu cực `0.7491`, **thấp hơn sàn 0.75**; nếu áp dụng sàn, cấu hình này sẽ bị loại.

**Top 5 cấu hình theo F1 macro (CV):**

| k | weights | metric | F1 macro | F2 tiêu cực | Recall tiêu cực | Precision tiêu cực |
|---:|---|---|---:|---:|---:|---:|
| 15 | distance | euclidean | **0.5531** | 0.6936 | 0.6810 | 0.7491 |
| 25 | distance | euclidean | 0.5519 | 0.7039 | 0.6943 | 0.7457 |
| 50 | distance | euclidean | 0.5516 | 0.7104 | 0.7033 | 0.7405 |
| 15 | distance | cosine | 0.5513 | 0.6443 | 0.6220 | 0.7522 |
| 35 | distance | euclidean | 0.5508 | 0.7076 | 0.6993 | 0.7429 |

**Test (16.717 dòng, split 17):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.6623 |
| F1 macro | 0.5581 |
| F2 tiêu cực | 0.6985 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.16 | 0.59 | 0.25 | 768 |
| `tiêu cực` | 0.74 | 0.69 | 0.71 | 7.191 |
| `tích cực` | 0.80 | 0.65 | 0.71 | 8.758 |
| Macro avg | 0.56 | 0.64 | 0.56 | 16.717 |
| Weighted avg | 0.74 | 0.66 | 0.69 | 16.717 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 452 | 102 | 214 |
| `tiêu cực` | 994 | 4.960 | 1.237 |
| `tích cực` | 1.421 | 1.677 | 5.660 |

**Nhận xét:**

- Là mô hình **kém nhất trong 6 mô hình** trên cả accuracy, F1 macro và F2 tiêu cực.
- KNN dự đoán nhãn `không liên quan` quá nhiều: precision chỉ 0.16, dù recall 0.59. Tổng số dự đoán `không liên quan` là 2.867 trong khi thực tế chỉ 768.
- Nguyên nhân có thể do:
  - TF thưa, số chiều lớn, `metric='euclidean'` kém phù hợp văn bản hơn `cosine`.
  - Không có `class_weight`, nên KNN không xử lý được mất cân bằng lớp.
  - KNN là lazy learner, không học ranh giới quyết định mà chỉ dựa vào khoảng cách cục bộ.
- KNN lưu pipeline tại `sentiment_knn_v3.joblib`.

---

## 10. So sánh mô hình

### 10.1. Bảng tổng hợp trên test

| Mô hình | Test split | Accuracy | F1 macro | F2 tiêu cực | Recall tiêu cực | Precision tiêu cực |
|---|---|---:|---:|---:|---:|---:|
| Logistic Regression | 17 (16.717) | 0.8878 | **0.7750** | **0.9211** | 0.94 | 0.85 |
| LinearSVC | 17 (16.717) | **0.8885** | 0.7489 | 0.9153 | 0.93 | 0.87 |
| Multinomial NB (Balanced Weight) | 17 (16.717) | 0.87 | 0.69 | ≈0.90* | 0.92 | 0.84 |
| Multinomial NB (BoW + Balanced Weight) | 17 (16.717) | 0.8635 | 0.7423 | 0.8794 | 0.88 | 0.87 |
| Random Forest | 17 (16.717) | 0.8363 | 0.6943 | 0.8748 | 0.89 | 0.81 |
| Decision Tree | 17 (16.717) | 0.7730 | 0.6077 | 0.8480 | 0.90 | 0.69 |
| K-Nearest Neighbors | 17 (16.717) | 0.6623 | 0.5581 | 0.6985 | 0.69 | 0.74 |

> Các giá trị recall/precision 2 chữ số được lấy từ `classification_report`. F2 của các mô hình là giá trị in trực tiếp từ notebook, trừ F2 của NB (Balanced Weight) được ước tính từ precision 0.84 và recall 0.92 vì output cân bằng không in F2.

### 10.2. So sánh trong cùng split

**Cùng split 17 (tất cả mô hình):**

- F2 tiêu cực: **LR (0.9211) > SVM (0.9153) > NB Balanced (≈0.9028*) > NB BoW (0.8794) > RF (0.8748) > DT (0.8480) > KNN (0.6985)**.
- Accuracy: **SVM (0.8885) > LR (0.8878) > NB Balanced (0.87) > NB BoW (0.8635) > RF (0.8363) > DT (0.7730) > KNN (0.6623)**.
- F1 macro: **LR (0.7750) > SVM (0.7489) > NB BoW (0.7423) > RF (0.6943) > NB Balanced (0.69) > DT (0.6077) > KNN (0.5581)**.
- Kết luận: **Logistic Regression** cân bằng nhất (F2 và F1 macro cao nhất); **LinearSVC** accuracy cao nhất; **NB BoW** cải thiện F1 macro so với NB Balanced nhưng F2 thấp hơn; **KNN kém nhất**.

### 10.3. So sánh Logistic Regression và LinearSVC

Hai mô hình tốt nhất, nay dùng **cùng test split 17** nên so sánh trực tiếp được:

| Tiêu chí | Logistic Regression | LinearSVC | Nhận xét |
|---|---:|---:|---|
| Accuracy | 0.8878 | 0.8885 | SVM nhỉnh hơn 0.0007 |
| F1 macro | 0.7750 | 0.7489 | LR tốt hơn 0.0261 |
| F2 tiêu cực | 0.9211 | 0.9153 | LR nhỉnh hơn 0.0058 |
| Precision tiêu cực (CV) | 0.8510 | 0.8395 | LR đạt sàn 0.85, SVM dưới sàn |
| Cảnh báo | Không | Có `ConvergenceWarning` | SVM cần tăng `max_iter` |

**Kết luận:** Logistic Regression vẫn là lựa chọn tốt nhất về F2/F1 macro và precision; LinearSVC chỉ nhỉnh hơn về accuracy nhưng có cảnh báo hội tụ.

### 10.4. Thống kê thời gian huấn luyện

Trong các output mới, chỉ bước quét số cây của **Random Forest** (mục 6b) in thời gian fit trung bình mỗi fold:

| `n_estimators` | Thời gian fit trung bình mỗi fold |
|---:|---:|
| 200 | 68.50 s |
| 400 | 136.01 s |
| 500 | 167.85 s |

- Xu hướng gần tuyến tính theo số cây; 200 cây nhanh nhất (~68,5 s/fold) và được chọn.
- Các notebook còn lại (LR, SVM, Decision Tree, Naive Bayes, KNN) không in thời gian chạy trong output đã lưu, nên chưa có số liệu thời gian để so sánh.

## 11. Kết quả và artefact đã lưu

### 11.1. Kết quả trong notebook

- Tất cả notebook đều có **output cell đã lưu**: số dòng, phân bố nhãn, split, CV results, classification report, confusion matrix.
- Đây là nguồn số liệu chính của báo cáo.

### 11.2. Đường dẫn mô hình theo output

| Mô hình | Đường dẫn lưu trong output |
|---|---|
| Logistic Regression | `/content/sentiment_pipeline_v3.joblib` |
| Decision Tree | `/content/sentiment_decision_tree_v3.joblib` |
| Multinomial NB | `sentiment_multinomial_nb_v3.joblib` |
| Random Forest | `/content/sentiment_random_forest_v3.joblib` |
| LinearSVC | `/content/sentiment_svm_v3.joblib` |
| K-Nearest Neighbors | `sentiment_knn_v3.joblib` |

**Lưu ý:**

- Các đường dẫn `/content/...` cho thấy notebook được chạy trên **Google Colab/Linux**, không phải trên `D:\miniconda3\envs\course`.
- Folder `report` **không chứa file `.joblib` nào**. Nếu cần artefact, phải copy từ nơi chạy hoặc chạy lại.
- File `sentiment_multinomial_nb_v3.joblib` là mô hình **weight tự quyết**; mô hình NB **Balanced Weight** (kết quả chốt) chưa được lưu.

### 11.3. Đường dẫn dữ liệu theo output

- Preprocessing ghi `cleaned_data_v2_update.csv` tại `D:\ManhL\ml\report\`; `preprocess_v2.joblib` không được tạo vì cell dump bị comment.
- Các notebook model đọc `cleaned_data_v2_update.csv` (79.291 dòng) từ file trong folder `report`.
- Folder `report` hiện có: `cleaned_data_v2_update.csv`, `removed_records.csv`, `mannual_label_same_label.csv`; còn thiếu `data_update.csv` gốc và `preprocess_v2.joblib`.

---

## 12. Hạn chế và thông tin còn thiếu


### 12.5. Thiếu artefact dữ liệu và mô hình

- Đã có `cleaned_data_v2_update.csv`, `removed_records.csv`, `mannual_label_same_label.csv` trong `report`.
- Chưa có `data_update.csv` gốc và `preprocess_v2.joblib` (bundle bị comment khi chạy).
- Không có file `.joblib` của 6 mô hình.
- Mô hình NB **Balanced Weight** chưa được lưu thành `.joblib` (notebook chỉ lưu cấu hình weight tự quyết).
- Không có `requirements.txt` hay export conda environment.

**Cần bổ sung:** các file trên, đặc biệt là mô hình NB Balanced Weight nếu chốt dùng cấu hình này, để tái lập trong `D:\miniconda3\envs\course`.

### 12.6. Khác biệt cần lưu ý trong code

Chỉ xét theo **code**, không xét phần chú thích/markdown trong notebook:

| Vị trí | Ghi chú |
|---|---|
| KNN tiêu chí chọn | `GridSearchCV` đặt `refit='neg_f2'` nhưng code **tự chọn cấu hình theo F1 macro**, bỏ qua sàn `0.75`; chọn `k=15/distance/euclidean` |
| NB BoW | Grid CV chọn weight `1.2`, nhưng mô hình test dùng lại `balanced_prior` (prior cân bằng) với `alpha=0.1`; kết quả test không khớp cấu hình CV tốt nhất |

### 12.7. Khác biệt môi trường chạy

- Output model có path `/content/...` và warning từ `/usr/local/lib/python3.13/...` → chạy trên **Colab/Linux Python 3.13**.
- Preprocessing notebook lại trỏ NLTK data tới `D:\miniconda3\envs\course\nltk_data` → chạy trên **Windows local**.
- Kết quả lưu có thể không tái lập chính xác trên môi trường `D:\miniconda3\envs\course` nếu version thư viện khác.

**Cần bổ sung:** chốt môi trường chạy chính thức và export package versions.

### 12.8. Test split

- Tất cả mô hình nay dùng chung `random_state=17`, test 16.717 dòng (train 62.574), không trùng game/content.
- Vì dùng cùng split, kết quả 6 mô hình so sánh trực tiếp được.

### 12.9. Search trên subset 20.000 dòng

- DT, RF, SVM chỉ search siêu tham số trên 20.000 dòng đầu của train.
- LR, NB và KNN search trên toàn bộ train.

**Hệ quả:** siêu tham số của DT/RF/SVM có thể chưa tối ưu cho toàn bộ dữ liệu; kết quả có thể thay đổi nếu search trên full train.

### 12.10. Sàn precision không đạt

- Trong 5 mô hình dùng sàn 0.85 (LR, SVM, RF, NB, DT), chỉ **Logistic Regression** đạt; 4 mô hình còn lại phải fallback.
- NB chốt theo **Balanced Weight**: precision test 0.84, chưa có CV để đối chiếu sàn 0.85.
- KNN dùng sàn riêng 0.75 nhưng code **bỏ qua**; cấu hình được chọn có precision 0.7491 < 0.75.
- Nếu mục tiêu báo cáo là “precision ≥ 0.85”, cần tinh chỉnh thêm hoặc hạ sàn và ghi rõ.

### 12.11. KNN dùng tiêu chí chọn khác

- Folder `report` hiện có 6 mô hình: LR, LinearSVC, Decision Tree, Random Forest, Multinomial NB, KNN.
- KNN được chọn theo **F1 macro**, không theo F2 + sàn precision như 5 mô hình còn lại; kết quả KNN vì vậy không cùng “hệ quy chiếu” để so sánh.
- Nếu muốn so sánh công bằng, cần chạy lại KNN với tiêu chí F2 + sàn precision (0.75 hoặc 0.85) hoặc chạy lại 5 mô hình kia theo F1 macro.

---

## 13. Kết luận và khuyến nghị

### 13.1. Kết luận

1. Pipeline đã có đủ các thành phần cơ bản: crawl → lọc trùng → gán nhãn → tiền xử lý → huấn luyện → đánh giá.
2. Dữ liệu sạch có **79.291 review**, **414 game**, 3 nhãn; nhãn `không liên quan` chỉ chiếm 4.48%.
3. **Logistic Regression** là mô hình tốt nhất theo F2 tiêu cực (0.9211) và F1 macro (0.7750) trên split 17; đồng thời là mô hình duy nhất đạt sàn precision tiêu cực 0.85 trên CV (0.8510).
4. **LinearSVC** có accuracy cao nhất (0.8885) và F2 tiêu cực 0.9153; nay cùng split 17 với LR nên so sánh trực tiếp được, nhưng có cảnh báo hội tụ.
5. **Multinomial NB (Balanced Weight)** có recall tiêu cực 0.92, precision 0.84, F1 macro 0.69; nhãn `không liên quan` vẫn yếu (recall 0.21, F1 0.31). Thí nghiệm **BoW + Balanced Weight** cải thiện F1 macro lên 0.7423 và `không liên quan` lên F1 0.46, nhưng F2 tiêu cực thấp hơn (0.8794). **Decision Tree** yếu thứ nhì trong 6 mô hình.
6. **K-Nearest Neighbors** là mô hình kém nhất (accuracy 0.6623, F1 macro 0.5581, F2 0.6985) và được chọn theo **F1 macro**, không theo F2 + sàn precision như 5 mô hình còn lại.
7. Kết quả hiện tại **chưa đủ điều kiện để khẳng định mô hình tốt nhất một cách tuyệt đối** vì khác dữ liệu search (20.000 dòng cho DT/RF/SVM), khác tiêu chí chọn (KNN), và thiếu artefact tái lập.

### 13.2. Khuyến nghị

1. **Giữ một split duy nhất** cho cả 6 mô hình (`random_state=17`, `test_size=0.2`, `GroupShuffleSplit` theo `name`) — hiện tất cả đã dùng chung split này.
2. **Search trên toàn bộ train** cho DT/RF/SVM, hoặc ghi rõ trong báo cáo là search trên 20.000 dòng.
3. **Chỉ cần quan tâm code**: phần chú thích/markdown trong notebook không ảnh hưởng kết quả; bỏ qua các mô tả không khớp.
4. **Bổ sung artefact** vào folder report:
   - Đã có: `cleaned_data_v2_update.csv`, `removed_records.csv`, `mannual_label_same_label.csv`
   - Còn thiếu: `crawl_data_v3.csv` mẫu, `game_mapping(v3).json`, `preprocess_v2.joblib`
   - 6 file `.joblib` (NB Balanced Weight chưa được lưu)
   - `requirements.txt` / export conda env
5. **Bổ sung quy trình gán nhãn**: model/provider, prompt version, log, thống kê nhãn, audit chất lượng.
6. **Cân nhắc lại sàn precision 0.85**: nếu mục tiêu là recall tiêu cực, có thể chấp nhận precision thấp hơn; nếu cần precision cao, chỉ LR đáp ứng, cần tinh chỉnh thêm SVM (tăng `max_iter`, thử `C`, `class_weight`, calibration).
7. **Cải thiện lớp `không liên quan`**: dùng class weight/prior mạnh hơn, thêm đặc trưng, hoặc thu thập thêm dữ liệu; hiện tại NB Balanced còn yếu (recall 0.21), DT bỏ qua phần lớn (recall 0.16), KNN dự đoán quá nhiều; BoW + Balanced cải thiện rõ nhất (F1 0.46).
8. **Xử lý cảnh báo hội tụ của LinearSVC** trước khi dùng kết quả chính thức.
9. **Thống nhất tiêu chí chọn cho KNN**: nếu muốn so sánh với 5 mô hình còn lại, chạy lại KNN với F2 + sàn precision; nếu muốn giữ F1 macro, ghi rõ KNN là mô hình tham chiếu khác tiêu chí.

---

## Phụ lục A — Bảng cấu hình nhanh

| Thành phần | Giá trị |
|---|---|
| Số nhãn huấn luyện | 3 (`tích cực`, `tiêu cực`, `không liên quan`) |
| Số nhãn prompt | 4 (thêm `bỏ qua`) |
| Số dòng sạch | 79.291 |
| Số game | 414 |
| Vectorizer | `TfidfVectorizer(use_idf=False, norm='l2', ngram_range=(1,2), min_df=2, max_df=0.95, lowercase=False)` |
| Scaler | `StandardScaler` (LR/SVM/DT/RF/KNN), `MinMaxScaler(clip=True)` (NB) |
| Metric chọn | F2 one-vs-rest của nhãn `tiêu cực`; NB chốt theo Balanced Weight; riêng KNN chọn theo F1 macro |
| Sàn precision | 0.85 (CV; trừ KNN khai báo 0.75 nhưng không áp dụng; NB chốt Balanced Weight không có CV) |
| Split | `GroupShuffleSplit(test_size=0.2)` theo `name`, seed 17 cho tất cả mô hình (test 16.717) |
| CV | `GroupKFold(3)` (LR/SVM/DT/RF/KNN), `GroupKFold(5)` (NB) |
| Search subset | Full train (LR/NB/KNN); 20.000 dòng (DT/RF/SVM) |

---

## Phụ lục B — Checklist thông tin cần bổ sung

- [ ] File CSV mẫu đúng form crawl (`crawl_data_v3.csv` hoặc tương đương).
- [ ] `game_mapping(v3).json` và log crawl thực tế.
- [ ] Script/notebook gán nhãn + tên model/provider + prompt version.
- [ ] Thống kê nhãn trước/sau khi loại `bỏ qua` và `trung tính`.
- [ ] Audit chất lượng nhãn / tập nhãn vàng.
- [ ] `data_update.csv`, `preprocess_v2.joblib` (đã có `cleaned_data_v2_update.csv` trong `report`).
- [ ] 6 file mô hình `.joblib`.
- [ ] `requirements.txt` hoặc export conda environment.
- [ ] Lưu mô hình NB **Balanced Weight** nếu chốt cấu hình này.
- [ ] Xác nhận tiêu chí chọn cho KNN (F2 + sàn precision hay F1 macro).
