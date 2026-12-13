from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from typing import Iterable, Sequence

import joblib
import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin

from config import (
    NLTK_DATA_CANDIDATES,
    PREPROCESS_BUNDLE_CANDIDATES,
    STAT_FEATURES,
)

# ---------------------------------------------------------------------------
# Hằng số tiền xử lý (copy đúng từ sentiment_features_v2.ipynb)
# ---------------------------------------------------------------------------
TOKEN_PATTERN = re.compile(r"[a-z0-9]+(?:'[a-z]+)?")
RAW_WORD_PATTERN = re.compile(r"[A-Za-z]+(?:['’][A-Za-z]+)?|\d+")
POS_MAP = {"J": "a", "V": "v", "N": "n", "R": "r"}

NEGATION_WORDS = {
    "no", "not", "nor", "never", "neither", "none", "nothing", "nobody",
    "nowhere", "without", "hardly", "barely",
}
CONTRAST_WORDS = {"but", "however", "although", "though", "yet"}

CONTRACTIONS = {
    "isn't": "is not", "aren't": "are not", "wasn't": "was not", "weren't": "were not",
    "don't": "do not", "doesn't": "does not", "didn't": "did not",
    "can't": "can not", "couldn't": "could not", "wouldn't": "would not", "shouldn't": "should not",
    "won't": "will not", "haven't": "have not", "hasn't": "has not", "hadn't": "had not", "mustn't": "must not",
    "it's": "it is", "that's": "that is", "there's": "there is", "here's": "here is", "what's": "what is",
    "i'm": "i am", "i've": "i have", "i'll": "i will", "i'd": "i would",
    "you're": "you are", "you've": "you have", "you'll": "you will", "you'd": "you would",
    "we're": "we are", "we've": "we have", "we'll": "we will", "we'd": "we would",
    "they're": "they are", "they've": "they have", "they'll": "they will", "they'd": "they would",
    "he's": "he is", "she's": "she is", "he'll": "he will", "she'll": "she will",
}

MANUAL_WHITELIST = {
    "gacha", "gatcha", "p2w", "f2p", "paytowin", "op", "devs", "dev", "nerf", "nerfed",
    "buff", "buffed", "rng", "moba", "rpg", "mmorpg", "fps", "rts", "pve", "pvp",
    "gvg", "afk", "dlc", "dps", "tank", "healer", "laggy", "lag", "gameplay",
    "farming", "grind", "grindy", "skins", "skin", "gems", "kewl", "luv", "pls",
    "plz", "thx", "imo", "imho", "idk", "ngl", "tbh", "btw", "gg", "ez", "noob",
    "noobs", "addicting", "addictive", "buggy", "glitchy", "clunky", "paywall",
    "microtransaction", "microtransactions",
}


def extract_stat_features(text: object) -> dict:
    """Bảy đặc trưng thống kê tính trên văn bản thô (trước khi làm sạch)."""
    value = text if isinstance(text, str) else ""
    words = RAW_WORD_PATTERN.findall(value)
    word_count = len(words)
    return {
        "word_count": word_count,
        "character_count": len(value),
        "average_word_length": (
            sum(len(word) for word in words) / word_count if word_count else 0.0
        ),
        "stopwords_count": sum(word.lower() in _english_stop_words() for word in words),
        "special_characters_count": sum(
            not char.isalnum() and not char.isspace() for char in value
        ),
        "numeric_values_count": sum(char.isdigit() for char in value),
        "uppercase_words_count": sum(
            len(word) > 1 and word.isalpha() and word.isupper() for word in words
        ),
    }


_STOP_WORDS_CACHE: frozenset | None = None


def _english_stop_words() -> frozenset:
    global _STOP_WORDS_CACHE
    if _STOP_WORDS_CACHE is None:
        from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

        _STOP_WORDS_CACHE = frozenset(ENGLISH_STOP_WORDS)
    return _STOP_WORDS_CACHE


def _to_text_list(values: object) -> list[str]:
    if values is None:
        return []
    if isinstance(values, str):
        return [values]
    if isinstance(values, pd.DataFrame):
        if "content_original" in values.columns:
            return values["content_original"].fillna("").astype(str).tolist()
        return values.iloc[:, 0].fillna("").astype(str).tolist()
    if isinstance(values, pd.Series):
        return values.fillna("").astype(str).tolist()
    return ["" if value is None else str(value) for value in values]


class TextPreprocessor(BaseEstimator, TransformerMixin):
    """Tiền xử lý text giống file tiền xử lý, giữ nguyên whitelist tần suất.

    - Dùng bundle `preprocess_v2.joblib` để lấy `corpus_freq`, `manual_whitelist`,
      `auto_whitelist_min_count`, `spell_max_edit_distance` nên khớp đúng lúc train.
    - `use_frequency_whitelist=True` giữ quy tắc "token lặp >= N lần thì không sửa".
    """

    def __init__(
        self,
        bundle_path: str | Path | None = None,
        auto_whitelist_min_count: int = 5,
        max_edit_distance: int = 1,
        nltk_data_paths: Sequence[str] | None = None,
        use_frequency_whitelist: bool = True,
    ) -> None:
        self.bundle_path = bundle_path
        self.auto_whitelist_min_count = auto_whitelist_min_count
        self.max_edit_distance = max_edit_distance
        self.nltk_data_paths = nltk_data_paths
        self.use_frequency_whitelist = use_frequency_whitelist
        self._ready = False

    # -- khởi tạo tài nguyên NLP ------------------------------------------------
    def _ensure_ready(self) -> None:
        if self._ready:
            return

        import nltk
        from nltk.stem import WordNetLemmatizer

        for path in (self.nltk_data_paths or NLTK_DATA_CANDIDATES):
            if path and path not in nltk.data.path:
                nltk.data.path.insert(0, path)

        self._nltk = nltk
        self._lemmatizer = WordNetLemmatizer()

        try:
            import symspellpy
            from symspellpy import SymSpell, Verbosity
        except ImportError as exc:  # pragma: no cover
            raise RuntimeError(
                "Cần cài symspellpy: D:\\miniconda3\\envs\\course\\python.exe -m pip install symspellpy"
            ) from exc

        dictionary_path = (
            Path(symspellpy.__file__).resolve().parent
            / "frequency_dictionary_en_82_765.txt"
        )
        if not dictionary_path.exists():
            raise FileNotFoundError(f"Không tìm thấy từ điển SymSpell: {dictionary_path}")

        self._verbosity = Verbosity
        self._spellchecker = SymSpell(
            max_dictionary_edit_distance=int(self.max_edit_distance),
            prefix_length=7,
        )
        if not self._spellchecker.load_dictionary(str(dictionary_path), 0, 1):
            raise RuntimeError(f"Không đọc được từ điển SymSpell: {dictionary_path}")

        self.corpus_freq: Counter = Counter()
        self.manual_whitelist = set(MANUAL_WHITELIST)
        self.auto_whitelist_min_count = int(self.auto_whitelist_min_count)
        self.max_edit_distance = int(self.max_edit_distance)

        bundle_path = self._resolve_bundle()
        if bundle_path is not None:
            bundle = joblib.load(bundle_path)
            self.corpus_freq = Counter(bundle.get("corpus_freq", {}))
            if bundle.get("manual_whitelist"):
                self.manual_whitelist = set(bundle["manual_whitelist"])
            self.auto_whitelist_min_count = int(
                bundle.get("auto_whitelist_min_count", self.auto_whitelist_min_count)
            )
            self.max_edit_distance = int(
                bundle.get("spell_max_edit_distance", self.max_edit_distance)
            )
            print(f"[preprocessing] loaded bundle: {bundle_path}")
        else:
            print(
                "[preprocessing] WARNING: preprocess_v2.joblib not found; "
                "frequency whitelist has no corpus data."
            )

        self._cache: dict[str, str] = {}
        self._ready = True

    def _resolve_bundle(self) -> Path | None:
        if self.bundle_path:
            path = Path(self.bundle_path)
            return path if path.exists() else None
        for candidate in PREPROCESS_BUNDLE_CANDIDATES:
            if Path(candidate).exists():
                return Path(candidate)
        return None

    # -- chuẩn hóa / sửa chính tả ---------------------------------------------
    def _normalize(self, text: str) -> str:
        text = text.lower().replace("’", "'")
        text = re.sub(r"(.)\1{2,}", r"\1\1", text)
        for contraction, expanded in CONTRACTIONS.items():
            text = re.sub(rf"\b{re.escape(contraction)}\b", expanded, text)
        return text

    def _correct_spelling(self, token: str) -> str:
        if token in self._cache:
            return self._cache[token]

        if (not token.isalpha()) or len(token) <= 2:
            result = token
        elif token in self.manual_whitelist:
            result = token
        elif self.use_frequency_whitelist and self.corpus_freq.get(
            token, 0
        ) >= self.auto_whitelist_min_count:
            result = token
        elif self._spellchecker.lookup(
            token, self._verbosity.TOP, max_edit_distance=0, include_unknown=False
        ):
            result = token
        else:
            suggestions = self._spellchecker.lookup(
                token,
                self._verbosity.CLOSEST,
                max_edit_distance=self.max_edit_distance,
                include_unknown=False,
            )
            result = (
                max(suggestions, key=lambda item: item.count).term
                if suggestions
                else token
            )

        self._cache[token] = result
        return result

    def transform(self, values: object) -> np.ndarray:
        self._ensure_ready()
        processed = [self._preprocess_text(text) for text in _to_text_list(values)]
        return np.asarray(processed, dtype=object)

    def fit(self, values: object = None, y: object = None) -> "TextPreprocessor":
        self._ensure_ready()
        return self

    def _preprocess_text(self, text: str) -> str:
        if not isinstance(text, str):
            return ""
        tokens = TOKEN_PATTERN.findall(self._normalize(text))
        tokens = [self._correct_spelling(token) for token in tokens]
        if not tokens:
            return ""
        tagged_tokens = self._nltk.pos_tag(tokens)
        lemmas = [
            self._lemmatizer.lemmatize(token, POS_MAP.get(tag[:1], "n"))
            for token, tag in tagged_tokens
        ]
        cleaned_tokens = [re.sub(r"[^a-z0-9]", "", token) for token in lemmas]
        return " ".join(token for token in cleaned_tokens if token)


class StatFeatures(BaseEstimator, TransformerMixin):
    """Trả về ma trận 7 đặc trưng thống kê (n, 7)."""

    def fit(self, values: object = None, y: object = None) -> "StatFeatures":
        return self

    def transform(self, values: object) -> np.ndarray:
        rows = [extract_stat_features(text) for text in _to_text_list(values)]
        return np.asarray(
            [[row[name] for name in STAT_FEATURES] for row in rows],
            dtype=np.float64,
        ).reshape((-1, len(STAT_FEATURES)))


class PrepareRawText(BaseEstimator, TransformerMixin):
    """Biến raw text thành DataFrame gồm `content` (đã xử lý) + 7 đặc trưng."""

    def __init__(self, preprocessor: TextPreprocessor | None = None) -> None:
        self.preprocessor = preprocessor
        self._ready = False

    def _ensure_ready(self) -> None:
        if self._ready:
            return
        if self.preprocessor is None:
            self.preprocessor = TextPreprocessor()
        self.preprocessor.fit()
        self._ready = True

    def fit(self, values: object = None, y: object = None) -> "PrepareRawText":
        self._ensure_ready()
        return self

    def transform(self, values: object) -> pd.DataFrame:
        self._ensure_ready()
        texts = _to_text_list(values)
        processed = self.preprocessor.transform(texts)
        stats = StatFeatures().transform(texts)
        frame = pd.DataFrame(stats, columns=STAT_FEATURES)
        frame["content"] = processed
        return frame[["content", *STAT_FEATURES]]
