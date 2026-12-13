from __future__ import annotations

from app.schemas import (
    FunnelStep,
    LabelingExample,
    LabelingStep,
    PipelineHealthResponse,
    ResourceStatusItem,
)
from app.services.dataset_service import dataset_service
from app.services.model_registry import registry

# Phễu dữ liệu chính xác theo Bảng tab:cleaning_summary (Chương 4)
_DATA_FUNNEL: list[FunnelStep] = [
    FunnelStep(
        step=1,
        stage="Sau gán nhãn sơ bộ (LLM)",
        count=86945,
        delta=0,
        note="Tổng số bình luận sau lọc trùng L1 và gán nhãn tự động theo system_prompt.txt.",
    ),
    FunnelStep(
        step=2,
        stage="Lọc 3 nhãn hợp lệ",
        count=84828,
        delta=-2117,
        note="Loại 2.117 bản ghi ngoài 3 lớp hợp lệ (chủ yếu nhãn bỏ qua / không phải tiếng Anh).",
    ),
    FunnelStep(
        step=3,
        stage="Sau làm sạch văn bản",
        count=84140,
        delta=-688,
        note="Loại 688 bình luận trở thành chuỗi rỗng sau 10 bước chuẩn hóa & SymSpell.",
    ),
    FunnelStep(
        step=4,
        stage="Sau lọc trùng tầng 2",
        count=79237,
        delta=-4903,
        note="Loại 4.786 bản ghi trùng content_processed và 117 ca hòa phiếu nhãn (lưu ở removed_records.csv).",
    ),
    FunnelStep(
        step=5,
        stage="Tập dữ liệu sạch cuối",
        count=79291,
        delta=54,
        note="Bổ sung +54 mẫu từ rà soát thủ công (mannual_label_same_label.csv), chia 62.574 Train / 16.717 Test.",
    ),
]

# Quy trình gán nhãn 5 bước (Chương 3)
_LABELING_STEPS: list[LabelingStep] = [
    LabelingStep(
        step=1,
        condition="Không phải tiếng Anh",
        output_label="bỏ qua (loại khỏi tập ML)",
        rule="Không áp dụng cho tiếng Anh viết tắt, slang, sai chính tả nhẹ hay có chèn emoji.",
    ),
    LabelingStep(
        step=2,
        condition="Không chứa cảm xúc / trải nghiệm game",
        output_label="không liên quan",
        rule="Lời chào, chuỗi chỉ emoji/dấu câu, câu hỏi thông tin thực tế hoặc nội dung vô nghĩa.",
    ),
    LabelingStep(
        step=3,
        condition="Có ít nhất 1 khiếu nại nghiêm trọng",
        output_label="tiêu cực",
        rule="Crash, lag nặng, mất dữ liệu, ép nạp P2W, quá nhiều quảng cáo hoặc bản cập nhật làm hỏng game — bất kể có kèm lời khen.",
    ),
    LabelingStep(
        step=4,
        condition="Có lời khen rõ ràng & không khiếu nại nghiêm trọng",
        output_label="tích cực",
        rule="Khen trực diện (fun, great, addictive, can't stop playing), chấp nhận góp ý nhẹ về giao diện hoặc ít cập nhật.",
    ),
    LabelingStep(
        step=5,
        condition="Nhận xét lưng chừng / còn lại",
        output_label="tiêu cực",
        rule="Loại bỏ lớp trung tính: bình luận kiểu 'ok', 'fine', 'average' biểu thị mức hài lòng thấp nên được đưa vào nhóm cần theo dõi.",
    ),
]

_LABELING_EXAMPLES: list[LabelingExample] = [
    LabelingExample(
        text="good night / ❤️❤️❤️",
        label="không liên quan",
        rule="Lời chào hoặc chỉ có emoji, không đánh giá trải nghiệm trò chơi.",
    ),
    LabelingExample(
        text="When is the next update?",
        label="không liên quan",
        rule="Câu hỏi thông tin thực tế thuần túy.",
    ),
    LabelingExample(
        text="Why is this game so broken?",
        label="tiêu cực",
        rule="Câu hỏi tu từ bộc lộ sự bực bội về trải nghiệm game.",
    ),
    LabelingExample(
        text="Gameplay is great but the developer rarely updates it.",
        label="tích cực",
        rule="Lời khen rõ ràng đi kèm phàn nàn mức vừa phải.",
    ),
    LabelingExample(
        text="Gameplay is great but there are way too many ads.",
        label="tiêu cực",
        rule="Lời khen bị phủ định bởi khiếu nại nghiêm trọng về quảng cáo dày đặc.",
    ),
    LabelingExample(
        text="It's okay, nothing special.",
        label="tiêu cực",
        rule="Chính sách bỏ lớp trung tính: đánh giá lưng chừng quy về Tiêu cực.",
    ),
]


def get_pipeline_health() -> PipelineHealthResponse:
    models = registry.list_models_metadata()
    loaded_count = sum(1 for m in models if m["loaded"])
    missing_items = [m for m in models if m["size_mb"] <= 0]
    missing_keys = {m["key"] for m in missing_items}
    missing_names = [m["file_name"] for m in missing_items]

    prep_diag = registry.get_preprocessor_diagnostics()
    data_diag = dataset_service.get_diagnostics()

    resources: list[ResourceStatusItem] = []

    if not missing_items:
        resources.append(
            ResourceStatusItem(
                id="models",
                name="Kho 6 tệp mô hình (.joblib)",
                status="ok",
                detail=f"Đủ 6/6 tệp mô hình ({loaded_count}/6 đang nạp trên RAM).",
            )
        )
    elif missing_keys == {"random_forest"}:
        resources.append(
            ResourceStatusItem(
                id="models",
                name="Kho tệp mô hình (.joblib)",
                status="warning",
                detail=f"Sẵn sàng 5/6 mô hình nhẹ ({loaded_count}/6 đang nạp trên RAM). Chưa có Random Forest (581 MB, không đẩy lên GitHub vì vượt 100 MB — xem README để tạo lại nếu cần).",
            )
        )
    else:
        resources.append(
            ResourceStatusItem(
                id="models",
                name="Kho tệp mô hình (.joblib)",
                status="error",
                detail=f"Thiếu {len(missing_names)} tệp: {', '.join(missing_names)}.",
            )
        )

    if data_diag["exists"]:
        resources.append(
            ResourceStatusItem(
                id="dataset",
                name="Tập dữ liệu sạch cleaned_data_v2_update.csv",
                status="ok",
                detail=f"{data_diag['total_reviews']:,} bình luận thuộc {data_diag['total_games']} tựa game ({data_diag['size_mb']} MB).",
                path=data_diag["path"],
            )
        )
    else:
        resources.append(
            ResourceStatusItem(
                id="dataset",
                name="Tập dữ liệu sạch cleaned_data_v2_update.csv",
                status="error",
                detail="Không tìm thấy tệp CSV dữ liệu sạch.",
                path=data_diag["path"],
            )
        )

    if prep_diag["ready"]:
        resources.append(
            ResourceStatusItem(
                id="nlp_runtime",
                name="SymSpell & NLTK (POS tagger + WordNet)",
                status="ok",
                detail=f"Sẵn sàng: từ điển SymSpell {prep_diag['symspell_words']:,} từ + {prep_diag['manual_whitelist_size']} từ ngoại lệ miền game.",
            )
        )
    else:
        resources.append(
            ResourceStatusItem(
                id="nlp_runtime",
                name="SymSpell & NLTK (POS tagger + WordNet)",
                status="error",
                detail="Bộ tiền xử lý NLP chưa khởi tạo được.",
            )
        )

    if prep_diag["bundle_found"]:
        resources.append(
            ResourceStatusItem(
                id="preprocess_bundle",
                name="Từ điển tần suất corpus (preprocess_v2.joblib)",
                status="ok",
                detail=f"Đã nạp {prep_diag['corpus_freq_size']:,} từ vựng whitelist theo tần suất tập huấn luyện.",
                path=prep_diag["bundle_path"],
            )
        )
    else:
        resources.append(
            ResourceStatusItem(
                id="preprocess_bundle",
                name="Từ điển tần suất corpus (preprocess_v2.joblib)",
                status="warning",
                detail="Chưa có tệp preprocess_v2.joblib; hệ thống đang dùng fallback 56 từ MANUAL_WHITELIST + từ điển SymSpell chuẩn 82.765 từ.",
            )
        )

    statuses = {r.status for r in resources}
    if "error" in statuses:
        overall = "error"
    elif "warning" in statuses:
        overall = "warning"
    else:
        overall = "ok"

    return PipelineHealthResponse(
        overall_status=overall,
        loaded_models_count=loaded_count,
        total_models=len(models),
        models=models,
        resources=resources,
        data_funnel=_DATA_FUNNEL,
        split_summary={
            "total": 79291,
            "train": 62574,
            "test": 16717,
            "overlapping_games": 0,
        },
        labeling_steps=_LABELING_STEPS,
        labeling_examples=_LABELING_EXAMPLES,
    )
