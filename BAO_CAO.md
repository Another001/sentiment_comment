# BÁO CÁO PIPELINE THU THẬP – GÁN NHÃN – TIỀN XỬ LÝ – PHÂN LOẠI CẢM XÚC REVIEW GOOGLE PLAY

**Phạm vi đọc:** chỉ các file trong `D:\ManhL\ml\report`.
**Ngày lập báo cáo:** 10/12/2026.
**Môi trường đích của người dùng:** `D:\miniconda3\envs\course`.
**Nguyên tắc:** báo cáo chỉ tổng hợp từ source code và output đã lưu trong notebook; **không chạy lại code**, không đọc dữ liệu ngoài folder `report`.

---

## 0. Tóm tắt điều hành

Pipeline hiện có 6 mô hình phân loại cảm xúc review game:

| Mô hình | F2 nhãn tiêu cực (test) | Accuracy (test) | F1 macro (test) | Ghi chú |
|---|---:|---:|---:|---|
| Logistic Regression | **0.9215** | 0.8879 | **0.7733** | Tốt nhất theo F2 và F1 macro trên split `random_state=17` |
| LinearSVC | 0.9168 | **0.8910** | 0.7444 | Accuracy cao nhất trên split `random_state=17`; có cảnh báo hội tụ |
| Multinomial Naive Bayes | 0.9128 | 0.8427 | 0.5816 | Recall tiêu cực rất cao nhưng gần như không dự đoán được nhãn “không liên quan” |
| Random Forest | 0.8754 | 0.8373 | 0.6959 | Có so sánh baseline weight = 1.0 |
| Decision Tree | 0.8474 | 0.7679 | 0.5851 | Yếu thứ nhì trong 6 mô hình (trên split 17) |
| K-Nearest Neighbors | 0.7011 | 0.6604 | 0.5562 | **Kém nhất**; chọn theo F1 macro, không áp dụng sàn precision |

**Kết luận nhanh:**

- Nếu ưu tiên **F2/recall của nhãn tiêu cực** và cần cân bằng với F1 macro, **Logistic Regression** là lựa chọn tốt nhất theo kết quả đã lưu.
- **LinearSVC** có accuracy cao nhất và F2 xấp xỉ Logistic Regression, nhưng kết quả chạy trên **test split khác** (`random_state=17`), nên chưa thể so sánh trực tiếp công bằng.
- Chỉ **Logistic Regression** đạt sàn precision tiêu cực `0.85` trên cross-validation. Trong 5 mô hình còn lại, **Decision Tree / Naive Bayes / Random Forest / SVM** khai báo sàn `0.85` nhưng đều **không đạt** và phải fallback “chọn F2 cao nhất”; **KNN** khai báo sàn `0.75` nhưng code **bỏ qua** và chọn theo F1 macro.
- **K-Nearest Neighbors** không cạnh tranh được với các mô hình còn lại trên cả 3 chỉ số test (accuracy 0.6604, F1 macro 0.5562, F2 0.7011).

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

Thứ tự cột trong `crawl_data_v3.csv`:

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

> **Thiếu dữ liệu mẫu thực tế:** trong folder `report` không có file `crawl_data_v3.csv`, `game_mapping(v3).json` hay file CSV mẫu nào. Vì vậy báo cáo chỉ mô tả **schema** theo code, không trích được dòng dữ liệu thật.

### 2.4. Điểm cần lưu ý

- Số app/review thực tế đã crawl **không được lưu trong folder này** (script chỉ in ra console).
- `LIMIT_APPS = None` — không giới hạn số app khi chạy thực tế.
- Crawl theo `NEWEST`, không phải “most relevant”, nên mẫu review có thể lệch về các review mới.
- Code crawl là **v3**, nhưng dữ liệu huấn luyện trong các notebook lại dùng `cleaned_data_v2_update.csv` (v2). Cần xác nhận đây có phải cùng một nguồn dữ liệu hay không.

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
| `bỏ qua` | Review không phải tiếng Anh |

**Quy tắc cứng:**

- Không bao giờ xuất `trung tính` hoặc `neutral`.
- Review “lukewarm/ambivalent” phải được gán `tích cực` hoặc `tiêu cực`.
- `bỏ qua` chỉ dành cho review **rõ ràng không phải tiếng Anh**.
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

### 3.7. Định dạng đầu ra

Prompt yêu cầu trả về **một JSON object duy nhất**, không markdown, không text thừa:

```json
{"results":[{"id":"<id>","label":"tích cực|tiêu cực|không liên quan|bỏ qua"}]}
```

- Đúng một kết quả cho mỗi `id`.
- `label` phải là một trong 4 chuỗi chính xác.
- Không được thêm/bớt `id`.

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

### 3.9. Điểm cần lưu ý về nhãn

- Nhãn `bỏ qua` **không được dùng để huấn luyện**; dữ liệu cuối cùng chỉ còn 3 nhãn.
- Preprocessing loại **2.116 dòng ngoài 3 nhãn**, nhưng output không tách chi tiết đó là `trung tính`, `bỏ qua` hay nhãn khác.
- Không có thông tin về **model/provider nào được dùng để gán nhãn**, version, temperature, cách retry, cách parse JSON, hay cách kiểm tra chất lượng nhãn.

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

**Đường dẫn mặc định:**

| Tham số | Giá trị mặc định |
|---|---|
| Input | `crawl_data_v2.csv` |
| Output | `crawl_data_v2_dedup.csv` |
| Removed | `crawl_data_v2_removed.csv` |
| Mapping | `game_mapping(v2_scrapy).json` |

**Có thể truyền tham số khác:**

```bash
python filter_duplicate_content.py --input crawl_data_v3.csv \
    --output crawl_data_v3_dedup.csv --removed crawl_data_v3_removed.csv
```

> **Thiếu số liệu:** script có in số dòng bị xóa/giữ lại, nhưng folder `report` không lưu output của lần chạy này. Vì vậy báo cáo không có con số thực tế của tầng lọc trùng thô.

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
| Trước dedup | 84.141 |
| Dòng thuộc nhóm trùng-nhưng-khác-nhãn | 547 |
| Dòng bị loại vì hòa phiếu | 117 |
| Sau dedup | **79.238** |
| Số dòng bị loại do trùng | 4.903 |

**Phân bố nhãn sau dedup:**

| Nhãn | Số dòng | Tỷ lệ |
|---|---:|---:|
| `tích cực` | 40.394 | 50.98% |
| `tiêu cực` | 35.322 | 44.58% |
| `không liên quan` | 3.522 | 4.44% |
| **Tổng** | **79.238** | **100%** |

---

## 5. Tiền xử lý và đặc trưng

### 5.1. File và đầu vào/đầu ra

- File: `sentiment_features_v2.ipynb`
- Input: `data_update.csv`
- Output: `cleaned_data_v2_update.csv`
- Bundle tiền xử lý: `preprocess_v2.joblib`
- Nhãn giữ lại: `['tích cực', 'tiêu cực', 'không liên quan']`

> Intro của notebook ghi đầu ra là `cleaned_reviews_v2.csv`, nhưng code thực tế ghi `cleaned_data_v2_update.csv`. Đây là một điểm không nhất quán tài liệu.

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
| Số dòng ngoài 3 nhãn bị loại | 2.116 |
| Số review hợp lệ ban đầu | 84.829 |
| Số dòng rỗng sau tiền xử lý bị loại | 688 |
| Số dòng còn lại trước dedup | 84.141 |
| Số dòng sau dedup | **79.238** |

**Phân bố trước dedup:**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 44.633 |
| `tiêu cực` | 35.888 |
| `không liên quan` | 4.308 |

### 5.6. Cột trong file sạch

Thứ tự cột ưu tiên:

`reviewId`, `score`, `thumbsUpCount`, `appVersion`, `at`, `name`, `install`, `content_original`, `content`, 7 đặc trưng thống kê, `label`.

**Điểm đáng chú ý:**

- `content_original` là văn bản gốc.
- `content` là văn bản đã tiền xử lý và là input cho model.
- `userName`, `userImage` bị loại để tránh PII.
- **Không giữ `appId`** trong file sạch; việc nhóm train/test dùng `name`.

### 5.7. Bundle tiền xử lý

`preprocess_v2.joblib` lưu:

- `corpus_freq`
- `manual_whitelist`
- `auto_whitelist_min_count`
- `spell_max_edit_distance`
- `labels_to_keep`

> **Thiếu file:** folder `report` không chứa `preprocess_v2.joblib`, dù output notebook ghi đã lưu file này ở `d:\ManhL\ml\preprocess_v2.joblib` (ngoài folder report).

---

## 6. Thống kê dữ liệu huấn luyện

### 6.1. Phân bố nhãn cuối

| Nhãn | Số dòng | Tỷ lệ |
|---|---:|---:|
| `tích cực` | 40.394 | 50.98% |
| `tiêu cực` | 35.322 | 44.58% |
| `không liên quan` | 3.522 | 4.44% |
| **Tổng** | **79.238** | **100%** |

- Số game (`name`) duy nhất: **414**.
- Nhãn `không liên quan` là lớp thiểu số rõ rệt (4.44%), trong khi tiêu cực chiếm 44.58%.

### 6.2. Độ dài review

Trên `content` đã xử lý:

| Chỉ số | Giá trị |
|---|---:|
| Count | 79.238 |
| Mean | 23.66 từ |
| Std | 24.84 |
| Min | 1 |
| 25% | 6 |
| Median | 13 |
| 75% | 32 |
| Max | 442 |

### 6.3. Thống kê 7 đặc trưng

| Đặc trưng | Mean | Std | Min | Median | Max |
|---|---:|---:|---:|---:|---:|
| `word_count` | 23.196 | 24.353 | 1 | 13 | 439 |
| `character_count` | 121.331 | 128.687 | 2 | 67 | 2.659 |
| `average_word_length` | 4.232 | 0.917 | 1 | 4.1 | 20.5 |
| `stopwords_count` | 11.645 | 13.306 | 0 | 6 | 198 |
| `special_characters_count` | 3.657 | 6.291 | 0 | 2 | 492 |
| `numeric_values_count` | 0.601 | 1.721 | 0 | 0 | 39 |
| `uppercase_words_count` | 0.378 | 2.558 | 0 | 0 | 90 |

### 6.4. Top 10 game nhiều review nhất

| Game | Số review |
|---|---:|
| Fate/Grand Order (English) | 372 |
| True Skate | 370 |
| Solitaire Associations Journey | 365 |
| GODDESS OF VICTORY: NIKKE | 360 |
| Love and Deepspace | 358 |
| The Tower - Idle Tower Defense | 356 |
| Last Asylum: Plague | 356 |
| Bus Traffic Fever! | 350 |
| Golf Clash - Golfing Simulator | 349 |
| Honkai: Star Rail | 348 |

---

## 7. Chia train/test

Có **hai cấu hình split khác nhau** giữa các notebook:

| Notebook | Hàm chia | `random_state` | Train | Test | Game trùng | Content trùng |
|---|---|---:|---:|---:|---:|---:|
| Logistic Regression | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.533 | 16.705 | 0 | 0 |
| Multinomial NB | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.533 | 16.705 | 0 | 0 |
| Random Forest | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.533 | 16.705 | 0 | 0 |
| K-Nearest Neighbors | `GroupShuffleSplit(test_size=0.2)` | 17 | 62.533 | 16.705 | 0 | 0 |
| Decision Tree | `GroupShuffleSplit(test_size=0.2)` | 17 | 63.466 | 15.772 | 0 | 0 |
| LinearSVC | `GroupShuffleSplit(test_size=0.2)` | 17 | 63.466 | 15.772 | 0 | 0 |

### 7.1. Split `random_state=17`

**Train (62.533):**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 31.641 |
| `tiêu cực` | 28.132 |
| `không liên quan` | 2.760 |

**Test (16.705):**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 8.753 |
| `tiêu cực` | 7.190 |
| `không liên quan` | 762 |

### 7.2. Split `random_state=17`

**Train (63.466):**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 32.203 |
| `tiêu cực` | 28.322 |
| `không liên quan` | 2.941 |

**Test (15.772):**

| Nhãn | Số dòng |
|---|---:|
| `tích cực` | 8.191 |
| `tiêu cực` | 7.000 |
| `không liên quan` | 581 |

> **Hệ quả:** kết quả của Logistic Regression / NB / Random Forest / KNN **không thể so sánh trực tiếp** với Decision Tree / LinearSVC vì test set khác nhau. Bảng so sánh ở mục 10 chỉ mang tính tham khảo; muốn so sánh công bằng phải chạy lại trên cùng một split.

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

**Cross-validation:**

- Logistic Regression: `GroupKFold(3)`.
- LinearSVC: `GroupKFold(3)`.
- Decision Tree: `GroupKFold(3)` (mô tả trong markdown ghi 5, nhưng code là 3).
- Random Forest: `GroupKFold(3)`.
- Multinomial NB: `GroupKFold(5)`.
- K-Nearest Neighbors: `GroupKFold(3)`.

**Dữ liệu dùng để search:**

| Mô hình | Dữ liệu search | Ghi chú |
|---|---|---|
| Logistic Regression | Toàn bộ train 62.533 | Grid thực tế chỉ 1 cấu hình |
| Multinomial NB | Toàn bộ train 62.533 | Grid thực tế 3 α × 6 weight = 18 cấu hình (theo source hiện tại) |
| Decision Tree | **20.000 dòng đầu** của train 63.466 | Sau đó refit trên toàn bộ train |
| Random Forest | **20.000 dòng đầu** của train 62.533 | Sau đó refit trên toàn bộ train |
| LinearSVC | **20.000 dòng đầu** của train 63.466 | Sau đó refit trên toàn bộ train |
| K-Nearest Neighbors | Toàn bộ train 62.533 | Chọn theo F1 macro, không lọc precision; `algorithm='brute'` |

> Việc Decision Tree / Random Forest / LinearSVC chỉ search trên 20.000 dòng là một **hạn chế phương pháp luận**: siêu tham số có thể không tối ưu cho toàn bộ 62–63 nghìn dòng. Cần ghi rõ khi so sánh.

### 8.2. Bảng cấu hình đã chọn

| Mô hình | Vectorizer | Scaler 7 features | Cấu hình classifier được chọn | CV |
|---|---|---|---|---|
| Logistic Regression | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `StandardScaler` | `C=5.0`, `class_weight`: tiêu cực `2.2`, còn lại `1.0`, `max_iter=2000` | `GroupKFold(3)` |
| LinearSVC | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `StandardScaler` | `C=0.5`, `loss='squared_hinge'`, `class_weight`: tiêu cực `1.6`, `dual=True`, `max_iter=5000` | `GroupKFold(3)` |
| Decision Tree | TF (1,2), `min_df=2`, không `max_df`, no IDF, L2 | `StandardScaler` | `criterion='gini'`, `max_depth=None`, `min_samples_leaf=20`, `ccp_alpha=0.0`, `max_features=None`, `class_weight`: tiêu cực `2.4` | `GroupKFold(3)` |
| Random Forest | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `StandardScaler` | `criterion='gini'`, `n_estimators=200`, `max_depth=20000`, `min_samples_leaf=1`, `max_features=0.01`, `class_weight`: tiêu cực `1.6` | `GroupKFold(3)` |
| Multinomial NB | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `MinMaxScaler(clip=True)` | `alpha=0.1`, `class_prior=[0.030442, 0.62057, 0.348988]` | `GroupKFold(5)` |
| K-Nearest Neighbors | TF (1,2), `min_df=2`, `max_df=0.95`, no IDF, L2 | `StandardScaler` | `n_neighbors=25`, `weights='distance'`, `metric='euclidean'`, `algorithm='brute'`, `n_jobs=1`; **không có `class_weight`** | `GroupKFold(3)` |

**Thứ tự lớp của `class_prior`:** `['không liên quan', 'tiêu cực', 'tích cực']` (theo `TRAIN_CLASSES` đã sort).

> **Lưu ý về KNN:** `KNeighborsClassifier` không có tham số `class_weight`, nên không thể tăng trọng số trực tiếp cho nhãn tiêu cực. Cách duy nhất để điều chỉnh là đổi `n_neighbors`, `weights`, `metric`. KNN là "lazy learner": fit chỉ lưu dữ liệu, chi phí chính nằm ở lúc dự đoán.

### 8.3. Grid thực tế theo code

| Mô hình | Grid thực tế | Số cấu hình |
|---|---|---:|
| Logistic Regression | `C=[5.0]`, `class_weight` tiêu cực `[2.2]` | 1 |
| Decision Tree | weight `[2.4]`; criterion `[gini, entropy]`; max_depth `[None, 2000, 20000]`; min_samples_leaf `[5, 10, 20]`; ccp_alpha `[0.0]`; max_features `[None, sqrt, 0.01]` | 54 |
| Random Forest | weight `[1.5, 1.6, 1.7]`; max_depth `[None, 20000]`; min_samples_leaf `[1]`; max_features `[0.01, 0.05]` | 12 (×3 fold = 36 fit) |
| LinearSVC | min_df `[2, 3, 4]`; C `[0.5, 0.3]`; loss `[squared_hinge]`; weight `[1.5, 1.6]` | 12 |
| Multinomial NB | α `[0.01, 0.1, 0.001]` × weight `[1.0, 1.2, 1.4, 1.6, 1.8, 2.0]` | 18 (theo source hiện tại) |
| K-Nearest Neighbors | k `[15, 25, 35, 45, 50]` × weights `[uniform, distance]` × metric `[cosine, euclidean]` | 20 (×3 fold = 60 fit) |

**Không nhất quán tài liệu:**

- Decision Tree markdown ghi “GroupKFold(5)” nhưng code dùng `n_splits=3`.
- Decision Tree markdown nói dùng full CSV, nhưng cell 13 vẫn cắt còn 20.000 dòng để search; chỉ lúc fit cuối mới dùng full.
- Random Forest markdown ghi 7 mức weight, depth `[10,20,30,None]`, 112 cấu hình; code thực tế là 3 weight, depth `[None, 20000]`, 12 cấu hình.
- LinearSVC markdown ghi “5 C × 2 loss × 4 weight = 40 cấu hình”; code thực tế là 12 cấu hình (3 min_df × 2 C × 1 loss × 2 weight).
- Multinomial NB source ghi `ALPHA_GRID = [0.01, 0.1, 0.001]`, nhưng **output đã lưu** in `[0.01, 0.1, 0.3, 1.0, 3.0]`; top 10 còn có α = 0.3 và 1.0. Output này được tạo từ một phiên bản code khác với source hiện tại.
- KNN markdown nói mục tiêu là **F2 của nhãn tiêu cực** và có sàn precision `MIN_NEGATIVE_PRECISION = 0.75`, nhưng code **bỏ qua sàn** và chọn cấu hình theo **F1 macro** (`mean_test_f1_macro`). Vì vậy KNN đang tối ưu một tiêu chí khác với 5 mô hình còn lại.

---

## 9. Kết quả từng mô hình

> Tất cả số liệu dưới đây lấy từ **output cell đã lưu** trong notebook, không chạy lại.

### 9.1. Logistic Regression

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `LogisticRegression(C=5.0, max_iter=2000)`
- `class_weight = {'không liên quan': 1.0, 'tiêu cực': 2.2, 'tích cực': 1.0}`

**Cross-validation (`GroupKFold(3)`):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | **0.9164 ± 0.0011** |
| CV Recall tiêu cực | 0.9339 |
| CV Precision tiêu cực | 0.8524 |
| CV F1 macro | 0.7578 |
| Đạt sàn precision 0.85? | **Có** |

**Test (16.705 dòng, split 17):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | **0.8879** |
| F1 macro | **0.7733** |
| F2 tiêu cực | **0.9215** |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.67 | 0.42 | 0.52 | 762 |
| `tiêu cực` | 0.85 | 0.94 | 0.90 | 7.190 |
| `tích cực` | 0.93 | 0.89 | 0.91 | 8.753 |
| Macro avg | 0.82 | 0.75 | 0.77 | 16.705 |
| Weighted avg | 0.89 | 0.89 | 0.88 | 16.705 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 320 | 262 | 180 |
| `tiêu cực` | 47 | 6.758 | 385 |
| `tích cực` | 111 | 887 | 7.755 |

**Nhận xét:**

- Là mô hình duy nhất đạt sàn precision tiêu cực 0.85 trên CV.
- Recall tiêu cực 0.94, precision 0.85: ưu tiên bắt tiêu cực nhưng vẫn giữ precision khá.
- Nhãn `không liên quan` vẫn yếu (F1 0.52), nhưng tốt hơn NB/DT.

---

### 9.2. Decision Tree

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df` bị comment (không dùng), `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `DecisionTreeClassifier(random_state=17)`
- `criterion='gini'`, `max_depth=None`, `min_samples_leaf=20`, `ccp_alpha=0.0`, `max_features=None`
- `class_weight`: tiêu cực `2.4`, còn lại `1.0`

**Cross-validation (`GroupKFold(3)`, search trên 20.000 dòng):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | 0.8273 ± 0.0048 |
| CV Recall tiêu cực | 0.8819 |
| CV Precision tiêu cực | **0.6638** |
| CV F1 macro | 0.5730 |
| Đạt sàn precision 0.85? | **Không** (fallback chọn F2 cao nhất) |

**Test (15.772 dòng, split 17, fit trên toàn bộ 63.466):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.7679 |
| F1 macro | 0.5851 |
| F2 tiêu cực | 0.8474 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.36 | 0.13 | 0.19 | 581 |
| `tiêu cực` | 0.70 | 0.90 | 0.78 | 7.000 |
| `tích cực` | 0.88 | 0.70 | 0.78 | 8.191 |
| Macro avg | 0.64 | 0.58 | 0.59 | 15.772 |
| Weighted avg | 0.78 | 0.77 | 0.76 | 15.772 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 75 | 393 | 113 |
| `tiêu cực` | 54 | 6.273 | 673 |
| `tích cực` | 80 | 2.348 | 5.763 |

**Nhận xét:**

- Precision tiêu cực rất thấp (0.66 CV, 0.70 test) do weight 2.4 đẩy mạnh recall.
- Nhãn `không liên quan` gần như bị “nuốt” (recall 0.13).
- Là mô hình yếu thứ nhì trong 6 mô hình (chỉ sau KNN).

---

### 9.3. Multinomial Naive Bayes

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `MinMaxScaler(clip=True)` cho 7 đặc trưng
- `MultinomialNB(alpha=0.1)`
- `class_prior` theo weight tiêu cực `2.0`: `[0.030442, 0.62057, 0.348988]`

**Cross-validation (`GroupKFold(5)`):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | 0.9119 ± 0.0088 |
| CV Recall tiêu cực | **0.9567** |
| CV Precision tiêu cực | **0.7681** |
| CV F1 macro | 0.5817 |
| Đạt sàn precision 0.85? | **Không** (fallback chọn F2 cao nhất) |

**Test (16.705 dòng, split 17):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.8427 |
| F1 macro | 0.5816 |
| F2 tiêu cực | 0.9128 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.89 | **0.01** | **0.02** | 762 |
| `tiêu cực` | 0.77 | 0.96 | 0.85 | 7.190 |
| `tích cực` | 0.93 | 0.82 | 0.87 | 8.753 |
| Macro avg | 0.86 | 0.60 | 0.58 | 16.705 |
| Weighted avg | 0.86 | 0.84 | 0.82 | 16.705 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 8 | 518 | 236 |
| `tiêu cực` | 1 | 6.890 | 299 |
| `tích cực` | 0 | 1.574 | 7.179 |

**Thử nghiệm bổ sung — Balanced Weight:**

- Weight cân bằng: `không liên quan = 7.5523`, `tiêu cực = 0.7409`, `tích cực = 0.6588`
- `class_prior` cân bằng: `[0.3333, 0.3333, 0.3333]`
- Kết quả test:

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.56 | 0.21 | 0.31 | 762 |
| `tiêu cực` | 0.84 | 0.92 | 0.88 | 7.190 |
| `tích cực` | 0.90 | 0.88 | 0.89 | 8.753 |
| Macro avg | 0.77 | 0.67 | 0.69 | 16.705 |
| Weighted avg | 0.86 | 0.87 | 0.86 | 16.705 |

**Nhận xét:**

- MNB có recall tiêu cực cao nhất (0.96) nhưng gần như **không dự đoán được `không liên quan`** (chỉ 8/762 đúng).
- F1 macro thấp (0.58) vì lớp thiểu số gần như bị bỏ qua, dù accuracy 0.84.
- Balanced weight cải thiện F1 macro lên 0.69 và recall `không liên quan` lên 0.21, nhưng vẫn thấp.

---

### 9.4. Random Forest

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `RandomForestClassifier(random_state=17)`
- `criterion='gini'`, `n_estimators=200` (chọn ở bước 6b), `max_depth=20000`, `min_samples_leaf=1`, `max_features=0.01`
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
| 200 | 0.8525 | 0.8695 | 0.7913 | 0.6629 | 127.04 s |
| 400 | **0.8527** | 0.8694 | 0.7922 | 0.6608 | 254.16 s |
| 500 | 0.8520 | 0.8688 | 0.7915 | 0.6620 | 321.72 s |

- F2 tốt nhất tại 400 cây.
- Chọn **200 cây** vì nằm trong khoảng 1 độ lệch chuẩn của F2 tốt nhất và ít thời gian huấn luyện hơn.
- Không mức `n_estimators` nào đạt sàn precision 0.85.

**Test (16.705 dòng, split 17, fit trên toàn bộ 62.533):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.8373 |
| F1 macro | 0.6959 |
| F2 tiêu cực | 0.8754 |
| Recall tiêu cực | 0.8942 |
| Precision tiêu cực | 0.8078 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.53 | 0.30 | 0.38 | 762 |
| `tiêu cực` | 0.81 | 0.89 | 0.85 | 7.190 |
| `tích cực` | 0.88 | 0.84 | 0.86 | 8.753 |
| Macro avg | 0.74 | 0.68 | 0.70 | 16.705 |
| Weighted avg | 0.83 | 0.84 | 0.83 | 16.705 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 225 | 232 | 305 |
| `tiêu cực` | 75 | 6.429 | 686 |
| `tích cực` | 122 | 1.298 | 7.333 |

**So sánh baseline và tuned (test):**

| Mô hình | Accuracy | F1 macro | Recall tiêu cực | Precision tiêu cực | F2 tiêu cực |
|---|---:|---:|---:|---:|---:|
| RF baseline (weight tiêu cực = 1.0, 200 cây) | **0.8398** | 0.6943 | 0.8822 | **0.8239** | 0.8699 |
| RF tuned (weight tiêu cực = 1.6, 200 cây) | 0.8373 | **0.6959** | **0.8942** | 0.8078 | **0.8754** |

**Nhận xét:**

- Tuned chỉ tăng nhẹ recall/F2, đổi lại giảm nhẹ accuracy/precision.
- Weight 1.6 đẩy nhãn tiêu cực lên **56.68% trọng số hiệu dụng**, vượt 50%; notebook có cảnh báo dễ tăng false positive.
- Nhãn `không liên quan` vẫn yếu (F1 0.38).

---

### 9.5. LinearSVC

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `LinearSVC(C=0.5, loss='squared_hinge', dual=True, max_iter=5000, random_state=17)`
- `class_weight`: tiêu cực `1.6`, còn lại `1.0`

**Cross-validation (`GroupKFold(3)`, search trên 20.000 dòng):**

| Chỉ số | Giá trị |
|---|---:|
| CV F2 tiêu cực | 0.8955 ± 0.0006 |
| CV Recall tiêu cực | 0.9086 |
| CV Precision tiêu cực | **0.8471** |
| CV F1 macro | 0.7116 |
| Đạt sàn precision 0.85? | **Không** (sát sàn, fallback chọn F2 cao nhất) |

**Test (15.772 dòng, split 17, fit trên toàn bộ 63.466):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | **0.8910** |
| F1 macro | 0.7444 |
| F2 tiêu cực | 0.9168 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.62 | 0.32 | 0.42 | 581 |
| `tiêu cực` | 0.87 | 0.93 | 0.90 | 7.000 |
| `tích cực` | 0.92 | 0.90 | 0.91 | 8.191 |
| Macro avg | 0.80 | 0.72 | 0.74 | 15.772 |
| Weighted avg | 0.89 | 0.89 | 0.89 | 15.772 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 188 | 190 | 203 |
| `tiêu cực` | 45 | 6.499 | 456 |
| `tích cực` | 71 | 754 | 7.366 |

**Cảnh báo khi chạy:**

- `ConvergenceWarning: Liblinear failed to converge, increase the number of iterations.`
- Cảnh báo xuất hiện ở bước search và/hoặc fit cuối. Cần tăng `max_iter` hoặc kiểm tra scale nếu muốn đảm bảo hội tụ.

**Nhận xét:**

- Accuracy cao nhất trong 6 mô hình (0.8910), F2 tiêu cực 0.9168 rất sát Logistic Regression.
- Precision tiêu cực CV 0.8471, chỉ **thiếu 0.0029** so với sàn 0.85.
- Có cảnh báo hội tụ, nên kết quả có thể chưa ổn định.

---

### 9.6. K-Nearest Neighbors

**Cấu hình:**

- TF (1,2), `min_df=2`, `max_df=0.95`, `use_idf=False`
- `StandardScaler` cho 7 đặc trưng
- `KNeighborsClassifier(n_neighbors=25, weights='distance', metric='euclidean', algorithm='brute', n_jobs=1)`
- **Không có `class_weight`**; không thể tăng trọng số trực tiếp cho nhãn tiêu cực.

**Đặc trưng đầu vào (mẫu 2.000 dòng train):**

- `shape = (2000, 6066)`
- `nnz = 68.089` — ma trận thưa nhiều chiều.

**Cross-validation (`GroupKFold(3)`, search trên toàn bộ train 62.533):**

| Chỉ số | Giá trị |
|---|---:|
| Cấu hình chọn | `k=25`, `weights='distance'`, `metric='euclidean'` |
| CV F1 macro | 0.5558 ± 0.0019 |
| CV F2 tiêu cực | 0.7007 ± 0.0124 |
| CV Recall tiêu cực | 0.6902 |
| CV Precision tiêu cực | 0.7465 |
| Sàn precision khai báo | 0.75 |
| Đạt sàn precision? | **Không** — và code **không lọc** theo sàn |

> **Lưu ý quan trọng:** KNN khai báo `MIN_NEGATIVE_PRECISION = 0.75` nhưng **không áp dụng**. Code chọn trực tiếp cấu hình có **F1 macro lớn nhất**. Cấu hình được chọn có precision tiêu cực `0.7465`, **thấp hơn sàn 0.75**; nếu áp dụng sàn, cấu hình này sẽ bị loại.

**Top 5 cấu hình theo F1 macro (CV):**

| k | weights | metric | F1 macro | F2 tiêu cực | Recall tiêu cực | Precision tiêu cực |
|---:|---|---|---:|---:|---:|---:|
| 25 | distance | euclidean | **0.5558** | 0.7007 | 0.6902 | 0.7465 |
| 35 | distance | euclidean | 0.5554 | 0.7077 | 0.6994 | 0.7439 |
| 15 | distance | euclidean | 0.5539 | 0.6920 | 0.6790 | 0.7497 |
| 25 | uniform | euclidean | 0.5529 | 0.7017 | 0.6919 | 0.7442 |
| 35 | uniform | euclidean | 0.5525 | 0.7107 | 0.7033 | 0.7423 |

**Test (16.705 dòng, split 17):**

| Chỉ số | Giá trị |
|---|---:|
| Accuracy | 0.6604 |
| F1 macro | 0.5562 |
| F2 tiêu cực | 0.7011 |

**Classification report:**

| Nhãn | Precision | Recall | F1-score | Support |
|---|---:|---:|---:|---:|
| `không liên quan` | 0.15 | 0.59 | 0.24 | 762 |
| `tiêu cực` | 0.74 | 0.69 | 0.71 | 7.190 |
| `tích cực` | 0.80 | 0.64 | 0.71 | 8.753 |
| Macro avg | 0.56 | 0.64 | 0.56 | 16.705 |
| Weighted avg | 0.74 | 0.66 | 0.69 | 16.705 |

**Confusion matrix:**

| Thật \ Dự đoán | `không liên quan` | `tiêu cực` | `tích cực` |
|---|---:|---:|---:|
| `không liên quan` | 450 | 100 | 212 |
| `tiêu cực` | 1.001 | 4.983 | 1.206 |
| `tích cực` | 1.462 | 1.692 | 5.599 |

**Nhận xét:**

- Là mô hình **kém nhất trong 6 mô hình** trên cả accuracy, F1 macro và F2 tiêu cực.
- KNN dự đoán nhãn `không liên quan` quá nhiều: precision chỉ 0.15, dù recall 0.59. Tổng số dự đoán `không liên quan` là 2.913 trong khi thực tế chỉ 762.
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
| Logistic Regression | 17 (16.705) | 0.8879 | **0.7733** | **0.9215** | 0.94 | 0.85 |
| LinearSVC | 17 (15.772) | **0.8910** | 0.7444 | 0.9168 | 0.93 | 0.87 |
| Multinomial NB | 17 (16.705) | 0.8427 | 0.5816 | 0.9128 | **0.96** | 0.77 |
| Random Forest | 17 (16.705) | 0.8373 | 0.6959 | 0.8754 | 0.89 | 0.81 |
| Decision Tree | 17 (15.772) | 0.7679 | 0.5851 | 0.8474 | 0.90 | 0.70 |
| K-Nearest Neighbors | 17 (16.705) | 0.6604 | 0.5562 | 0.7011 | 0.69 | 0.74 |

> Các giá trị recall/precision 2 chữ số được lấy từ `classification_report`. F2 là giá trị in trực tiếp từ notebook.

### 10.2. So sánh trong cùng split

**Split 17 (Logistic Regression / NB / Random Forest / KNN):**

- F2 tiêu cực: **LR (0.9215) > NB (0.9128) > RF (0.8754) > KNN (0.7011)**.
- Accuracy: **LR (0.8879) > NB (0.8427) > RF (0.8373) > KNN (0.6604)**.
- F1 macro: **LR (0.7733) > RF (0.6959) > NB (0.5816) > KNN (0.5562)**.
- Kết luận: **Logistic Regression** là lựa chọn cân bằng nhất trên split này; **KNN kém nhất** trên cả 3 chỉ số.

**Split 17 (Decision Tree / LinearSVC):**

- Accuracy: **SVM (0.8910) > DT (0.7679)**.
- F1 macro: **SVM (0.7444) > DT (0.5851)**.
- F2 tiêu cực: **SVM (0.9168) > DT (0.8474)**.
- Kết luận: **LinearSVC** vượt trội hoàn toàn so với Decision Tree trên split này.

### 10.3. So sánh Logistic Regression và LinearSVC

Đây là hai mô hình tốt nhất, nhưng **khác test set**:

| Tiêu chí | Logistic Regression | LinearSVC | Nhận xét |
|---|---:|---:|---|
| Accuracy | 0.8879 | 0.8910 | SVM nhỉnh hơn 0.0031 |
| F1 macro | 0.7733 | 0.7444 | LR tốt hơn 0.0289 |
| F2 tiêu cực | 0.9215 | 0.9168 | LR nhỉnh hơn 0.0047 |
| Precision tiêu cực (CV) | 0.8524 | 0.8471 | LR đạt sàn, SVM sát sàn |
| Cảnh báo | Không | Có `ConvergenceWarning` | SVM cần tăng `max_iter` |

**Kết luận tạm thời:** nếu cần một mô hình “an toàn” và cân bằng, **Logistic Regression** đang là lựa chọn tốt nhất. Nếu ưu tiên accuracy tuyệt đối và sẵn sàng xử lý cảnh báo hội tụ, **LinearSVC** là phương án thay thế. Tuy nhiên, cần chạy lại trên cùng split để kết luận chính thức.

### 10.4. Vấn đề sàn precision 0.85

| Mô hình | CV Precision tiêu cực | Đạt 0.85? |
|---|---:|---|
| Logistic Regression | 0.8524 | **Có** |
| LinearSVC | 0.8471 | Không (thiếu 0.0029) |
| Random Forest | 0.7884 | Không |
| Multinomial NB | 0.7681 | Không |
| Decision Tree | 0.6638 | Không |
| K-Nearest Neighbors | 0.7465 | Không (sàn riêng 0.75; code không áp dụng) |

Trong 6 mô hình, chỉ **Logistic Regression** đạt sàn precision 0.85. **Decision Tree / Naive Bayes / Random Forest / SVM** không đạt sàn 0.85 và đã **fallback chọn F2 cao nhất**. **KNN** khai báo sàn riêng 0.75 nhưng **bỏ qua lọc precision**, chọn theo F1 macro; cấu hình được chọn có precision 0.7465 < 0.75.

Điều này có nghĩa:

- Kết quả của các mô hình không đạt sàn **không đáp ứng ràng buộc precision** như mục tiêu ban đầu.
- Nếu báo cáo/đồ án khẳng định “precision tiêu cực ≥ 0.85”, chỉ có Logistic Regression là đúng trên CV; các mô hình còn lại cần tinh chỉnh thêm hoặc hạ sàn.
- Nếu báo cáo/đồ án muốn dùng KNN, cần thống nhất lại tiêu chí chọn: F2 + sàn precision (như 5 mô hình kia) hay F1 macro (như code KNN hiện tại).

---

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

### 11.3. Đường dẫn dữ liệu theo output

- Preprocessing ghi `cleaned_data_v2_update.csv` và `preprocess_v2.joblib` tại `d:\ManhL\ml\` (theo output).
- Các notebook model đọc `cleaned_data_v2_update.csv` từ working directory.
- Folder `report` **không chứa** `data_update.csv`, `cleaned_data_v2_update.csv` hay `preprocess_v2.joblib`.

---

## 12. Hạn chế và thông tin còn thiếu

### 12.1. Thiếu dữ liệu mẫu

- Không có file CSV mẫu trong folder `report`.
- Không thể trích một dòng dữ liệu crawl thật để minh họa.
- Chỉ có schema từ `crawl_gplay_simple.py`.

**Cần bổ sung:** `crawl_data_v3.csv` (hoặc một file mẫu 100–1.000 dòng) và `game_mapping(v3).json`.

### 12.2. Thiếu kết quả crawl thực tế

- Không có số app/review thực tế đã crawl.
- Không có log lỗi app nào bị bỏ qua.
- Không có mapping v3.

**Cần bổ sung:** log crawl hoặc file output thực tế.

### 12.3. Thiếu quy trình gán nhãn

- Chỉ có `system_prompt.txt`.
- Không có script gọi LLM, tên model/provider, version, temperature, batch size, retry, parse JSON, xử lý `bỏ qua`.
- Không có thống kê số review được gán mỗi nhãn từ LLM (trước khi lọc 2.116 dòng).

**Cần bổ sung:** notebook/script gán nhãn và log kết quả.

### 12.4. Thiếu đánh giá chất lượng nhãn

- Không có tập nhãn vàng, inter-annotator agreement, audit thủ công.
- Không có ước lượng label noise.
- Dedup bầu nhãn đa số chỉ xử lý trùng nội dung, không xử lý nhãn sai.

**Cần bổ sung:** mẫu audit và chỉ số đồng thuận nếu muốn báo cáo độ tin cậy.

### 12.5. Thiếu artefact dữ liệu và mô hình

- Không có `data_update.csv`, `cleaned_data_v2_update.csv`, `preprocess_v2.joblib`.
- Không có file `.joblib` của 6 mô hình.
- Không có `requirements.txt` hay export conda environment.

**Cần bổ sung:** các file trên nếu muốn tái lập trong `D:\miniconda3\envs\course`.

### 12.6. Không nhất quán giữa source và output

| Vị trí | Source hiện tại | Output đã lưu |
|---|---|---|
| NB `ALPHA_GRID` | `[0.01, 0.1, 0.001]` | `[0.01, 0.1, 0.3, 1.0, 3.0]` |
| NB grid mô tả | 3 α × 6 weight = 18 | 5 α × 6 weight = 30 (theo output) |
| RF grid mô tả | 3 weight, depth `[None, 20000]`, 12 cấu hình | Markdown ghi 7 weight, depth `[10,20,30,None]`, 112 cấu hình |
| DT CV | `GroupKFold(3)` | Markdown ghi `GroupKFold(5)` |
| SVM grid mô tả | 12 cấu hình | Markdown ghi 40 cấu hình |
| KNN tiêu chí chọn | Markdown: F2 + sàn `0.75`; code: `refit='neg_f2'` nhưng **tự chọn theo F1 macro**, bỏ qua sàn | Chọn `k=25/distance/euclidean`; precision `0.7465 < 0.75` |
| Features output | Code ghi `cleaned_data_v2_update.csv` | Intro ghi `cleaned_reviews_v2.csv` |

**Cần xác nhận:** bản nào là bản chính thức để trích vào báo cáo/đồ án.

### 12.7. Khác biệt môi trường chạy

- Output model có path `/content/...` và warning từ `/usr/local/lib/python3.13/...` → chạy trên **Colab/Linux Python 3.13**.
- Preprocessing notebook lại trỏ NLTK data tới `D:\miniconda3\envs\course\nltk_data` → chạy trên **Windows local**.
- Kết quả lưu có thể không tái lập chính xác trên môi trường `D:\miniconda3\envs\course` nếu version thư viện khác.

**Cần bổ sung:** chốt môi trường chạy chính thức và export package versions.

### 12.8. Khác biệt test split

- LR/NB/RF/KNN dùng `random_state=17` (test 16.705).
- DT/SVM dùng `random_state=17` (test 15.772).

**Hệ quả:** bảng so sánh 6 mô hình không công bằng. Muốn so sánh khoa học, cần chạy lại tất cả trên cùng một split (cùng `random_state` và cùng tập test).

### 12.9. Search trên subset 20.000 dòng

- DT, RF, SVM chỉ search siêu tham số trên 20.000 dòng đầu của train.
- LR, NB và KNN search trên toàn bộ train.

**Hệ quả:** siêu tham số của DT/RF/SVM có thể chưa tối ưu cho toàn bộ dữ liệu; kết quả có thể thay đổi nếu search trên full train.

### 12.10. Sàn precision không đạt

- Trong 5 mô hình dùng sàn 0.85 (LR, SVM, RF, NB, DT), chỉ **Logistic Regression** đạt; 4 mô hình còn lại phải fallback.
- KNN dùng sàn riêng 0.75 nhưng code **bỏ qua**; cấu hình được chọn có precision 0.7465 < 0.75.
- Nếu mục tiêu báo cáo là “precision ≥ 0.85”, cần tinh chỉnh thêm hoặc hạ sàn và ghi rõ.

### 12.11. KNN dùng tiêu chí chọn khác

- Folder `report` hiện có 6 mô hình: LR, LinearSVC, Decision Tree, Random Forest, Multinomial NB, KNN.
- KNN được chọn theo **F1 macro**, không theo F2 + sàn precision như 5 mô hình còn lại; kết quả KNN vì vậy không cùng “hệ quy chiếu” để so sánh.
- Nếu muốn so sánh công bằng, cần chạy lại KNN với tiêu chí F2 + sàn precision (0.75 hoặc 0.85) hoặc chạy lại 5 mô hình kia theo F1 macro.

---

## 13. Kết luận và khuyến nghị

### 13.1. Kết luận

1. Pipeline đã có đủ các thành phần cơ bản: crawl → lọc trùng → gán nhãn → tiền xử lý → huấn luyện → đánh giá.
2. Dữ liệu sạch có **79.238 review**, **414 game**, 3 nhãn; nhãn `không liên quan` chỉ chiếm 4.44%.
3. **Logistic Regression** là mô hình tốt nhất theo F2 tiêu cực (0.9215) và F1 macro (0.7733) trên split 17; đồng thời là mô hình duy nhất đạt sàn precision tiêu cực 0.85 trên CV.
4. **LinearSVC** có accuracy cao nhất (0.8910) và F2 tiêu cực 0.9168 trên split 17, nhưng chưa thể so sánh trực tiếp với LR do khác test set; có cảnh báo hội tụ.
5. **Multinomial NB** có recall tiêu cực cao nhất nhưng gần như không dự đoán được `không liên quan`; **Decision Tree** yếu thứ nhì trong 6 mô hình.
6. **K-Nearest Neighbors** là mô hình kém nhất (accuracy 0.6604, F1 macro 0.5562, F2 0.7011) và được chọn theo **F1 macro**, không theo F2 + sàn precision như 5 mô hình còn lại.
7. Kết quả hiện tại **chưa đủ điều kiện để khẳng định mô hình tốt nhất một cách tuyệt đối** vì khác split, khác dữ liệu search, khác tiêu chí chọn (KNN), và thiếu artefact tái lập.

### 13.2. Khuyến nghị

1. **Chốt một split duy nhất** cho cả 6 mô hình (ví dụ `random_state=17`, `test_size=0.2`, `GroupShuffleSplit` theo `name`) và chạy lại toàn bộ để so sánh công bằng.
2. **Search trên toàn bộ train** cho DT/RF/SVM, hoặc ghi rõ trong báo cáo là search trên 20.000 dòng.
3. **Đồng bộ source và output**: sửa markdown/grid cho khớp code, hoặc chạy lại notebook để output khớp source.
4. **Bổ sung dữ liệu mẫu và artefact** vào folder report:
   - `crawl_data_v3.csv` mẫu
   - `game_mapping(v3).json`
   - `cleaned_data_v2_update.csv`
   - `preprocess_v2.joblib`
   - 6 file `.joblib`
   - `requirements.txt` / export conda env
5. **Bổ sung quy trình gán nhãn**: model/provider, prompt version, log, thống kê nhãn, audit chất lượng.
6. **Cân nhắc lại sàn precision 0.85**: nếu mục tiêu là recall tiêu cực, có thể chấp nhận precision thấp hơn; nếu cần precision cao, chỉ LR đáp ứng, cần tinh chỉnh thêm SVM (tăng `max_iter`, thử `C`, `class_weight`, calibration).
7. **Cải thiện lớp `không liên quan`**: dùng class weight/prior mạnh hơn, thêm đặc trưng, hoặc thu thập thêm dữ liệu; hiện tại NB/DT gần như bỏ qua lớp này, còn KNN dự đoán quá nhiều.
8. **Xử lý cảnh báo hội tụ của LinearSVC** trước khi dùng kết quả chính thức.
9. **Thống nhất tiêu chí chọn cho KNN**: nếu muốn so sánh với 5 mô hình còn lại, chạy lại KNN với F2 + sàn precision; nếu muốn giữ F1 macro, ghi rõ KNN là mô hình tham chiếu khác tiêu chí.

---

## Phụ lục A — Bảng cấu hình nhanh

| Thành phần | Giá trị |
|---|---|
| Số nhãn huấn luyện | 3 (`tích cực`, `tiêu cực`, `không liên quan`) |
| Số nhãn prompt | 4 (thêm `bỏ qua`) |
| Số dòng sạch | 79.238 |
| Số game | 414 |
| Vectorizer | `TfidfVectorizer(use_idf=False, norm='l2', ngram_range=(1,2), min_df=2, max_df=0.95, lowercase=False)` |
| Scaler | `StandardScaler` (LR/SVM/DT/RF/KNN), `MinMaxScaler(clip=True)` (NB) |
| Metric chọn | F2 one-vs-rest của nhãn `tiêu cực`; riêng KNN chọn theo F1 macro |
| Sàn precision | 0.85 (CV, trừ KNN khai báo 0.75 nhưng không áp dụng) |
| Split | `GroupShuffleSplit(test_size=0.2)` theo `name`; seed 17 hoặc 17 |
| CV | `GroupKFold(3)` (LR/SVM/DT/RF/KNN), `GroupKFold(5)` (NB) |
| Search subset | Full train (LR/NB/KNN); 20.000 dòng (DT/RF/SVM) |

---

## Phụ lục B — Checklist thông tin cần bổ sung

- [ ] File CSV mẫu đúng form crawl (`crawl_data_v3.csv` hoặc tương đương).
- [ ] `game_mapping(v3).json` và log crawl thực tế.
- [ ] Script/notebook gán nhãn + tên model/provider + prompt version.
- [ ] Thống kê nhãn trước/sau khi loại `bỏ qua` và `trung tính`.
- [ ] Audit chất lượng nhãn / tập nhãn vàng.
- [ ] `data_update.csv`, `cleaned_data_v2_update.csv`, `preprocess_v2.joblib`.
- [ ] 6 file mô hình `.joblib`.
- [ ] `requirements.txt` hoặc export conda environment.
- [ ] Xác nhận bản source/output chính thức cho NB, RF, DT, SVM, KNN.
- [ ] Quyết định có chạy lại trên cùng split hay không.
- [ ] Xác nhận tiêu chí chọn cho KNN (F2 + sàn precision hay F1 macro).
