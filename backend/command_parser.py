"""Turkish Voice & Text Command Parser for JARVIS HUD."""

from __future__ import annotations

import re
from typing import Any

# Explicit Turkish uppercase mapping before .lower() to prevent 'İ' -> 'i\u0307'
_TR_LOWER_MAP = str.maketrans({
    "İ": "i",
    "I": "ı",
    "Ş": "ş",
    "Ğ": "ğ",
    "Ü": "ü",
    "Ö": "ö",
    "Ç": "ç",
})

_TR_ASCII_MAP = str.maketrans({
    "ı": "i",
    "ş": "s",
    "ğ": "g",
    "ü": "u",
    "ö": "o",
    "ç": "c",
})

DEFAULT_NEWS_QUERY = "gündem teknoloji"


def tr_lower(text: str) -> str:
    """Lowercase text safely according to Turkish alphabet rules."""
    return text.translate(_TR_LOWER_MAP).lower()


def normalize_ascii(text: str) -> str:
    """Normalize Turkish text to lowercase ASCII letters and single spaces."""
    lowered = tr_lower(text)
    ascii_text = lowered.translate(_TR_ASCII_MAP)
    ascii_text = re.sub(r"[^\w\s]", " ", ascii_text)
    return re.sub(r"\s+", " ", ascii_text).strip()


def clean_tr_spaces(text: str) -> str:
    """Preserve Turkish characters while normalizing punctuation and whitespace."""
    lowered = tr_lower(text)
    cleaned = re.sub(r"[^\w\s]", " ", lowered, flags=re.UNICODE)
    return re.sub(r"\s+", " ", cleaned).strip()


def _clean_topic(raw_topic: str) -> str:
    """Clean extracted news topic while preserving Turkish characters."""
    topic = raw_topic.strip(" .,!?:;\"'-")
    # Strip conversational prefixes like "jarvis", "bana", "lütfen", "son"
    prefix_pattern = re.compile(
        r"^(?:hey\s+|merhaba\s+)?(?:jarvis\s+)?(?:lütfen\s+|lutfen\s+)?(?:bana\s+|şimdi\s+|simdi\s+)?",
        flags=re.IGNORECASE | re.UNICODE,
    )
    topic = prefix_pattern.sub("", topic).strip(" .,!?:;\"'-")
    if not topic or normalize_ascii(topic) in {"son", "guncel", "yeni", "tum", "butun"}:
        return DEFAULT_NEWS_QUERY
    return topic


# Topic extraction regexes applied against Turkish-preserved cleaned text AND ASCII-normalized spans
_TOPIC_PATTERNS_TR = [
    re.compile(
        r"^(?P<topic>.+?)\s+(?:ile\s+ilgili|hakkında|hakkinda|üzerine|uzerine|konusunda|konulu)\s+"
        r"(?:son\s+|güncel\s+|guncel\s+)?haber(?:leri|ler)?(?:\s+(?:getir|göster|goster|listele|aç|ac|bul|ara))?$",
        re.UNICODE,
    ),
    re.compile(
        r"^(?P<topic>.+?)\s+haberlerini(?:\s+(?:getir|göster|goster|listele|aç|ac|bul|oku))?$",
        re.UNICODE,
    ),
    re.compile(
        r"^(?P<topic>.+?)\s+haberleri\s+(?:getir|göster|goster|listele|aç|ac|neler)$",
        re.UNICODE,
    ),
]


def parse_command(text: str) -> dict[str, Any]:
    """Parse a Turkish voice or text command into a structured intent dictionary."""
    if not text or not text.strip():
        return {"intent": "UNKNOWN", "raw": text or ""}

    raw_clean = clean_tr_spaces(text)
    norm = normalize_ascii(text)

    # Strip optional leading "jarvis" wake prefix for command evaluation (unless it's ONLY wake up)
    norm_no_wake = re.sub(r"^(?:hey\s+)?jarvis\s+", "", norm).strip()
    raw_no_wake = re.sub(r"^(?:hey\s+)?jarvis\s+", "", raw_clean).strip()

    # 1. WAKE_UP
    wake_exact = {
        "jarvis",
        "jarvis uyan",
        "uyan jarvis",
        "uyan",
        "sistemleri ac",
        "sistemi ac",
        "sistemleri baslat",
        "sistemi baslat",
        "merhaba jarvis",
        "selam jarvis",
        "hey jarvis",
        "aktif ol",
        "jarvis sistemleri ac",
        "jarvis aktif ol",
    }
    if norm in wake_exact or norm_no_wake in {"uyan", "sistemleri ac", "sistemi ac", "sistemleri baslat", "sistemi baslat"}:
        return {"intent": "WAKE_UP"}

    # 2. MINIMIZE_VIDEO (check before generic video/close patterns)
    minimize_phrases = (
        "videoyu kucult",
        "video kucult",
        "pencereyi kucult",
        "ekrani kucult",
        "mini oynatici",
        "kucuk ekran",
    )
    if norm_no_wake == "kucult" or any(p in norm_no_wake for p in minimize_phrases):
        return {"intent": "MINIMIZE_VIDEO"}

    # 3. CLOSE_OVERLAY (check "geri al" BEFORE "geri" in NAVIGATE_CARD!)
    close_exact = {
        "kapat",
        "geri al",
        "ekrani temizle",
        "iptal",
        "iptal et",
        "temizle",
        "ekrani kapat",
        "pencereyi kapat",
        "arayuzu kapat",
        "videoyu kapat",
        "haberi kapat",
        "detayi kapat",
        "gizle",
    }
    close_substrings = (
        "geri al",
        "ekrani temizle",
        "ekrani kapat",
        "pencereyi kapat",
        "videoyu kapat",
        "haberi kapat",
    )
    if norm_no_wake in close_exact or any(p in norm_no_wake for p in close_substrings):
        return {"intent": "CLOSE_OVERLAY"}

    # 4. PLAY_VIDEO
    video_phrases = (
        "son videomu ac",
        "videomu ac",
        "videoyu ac",
        "video ac",
        "video oynat",
        "videoyu oynat",
        "videoyu baslat",
        "video baslat",
        "son videoyu ac",
    )
    if norm_no_wake in video_phrases or any(p in norm_no_wake for p in video_phrases):
        return {"intent": "PLAY_VIDEO"}

    # 5. RESEARCH_DETAIL
    research_phrases = (
        "detayli arastir",
        "haberi ozetle",
        "haberi arastir",
        "detay ver",
        "detaylari ver",
        "detaylari goster",
        "haberi analiz et",
        "analiz et",
        "derinlemesine arastir",
    )
    if norm_no_wake in {"arastir", "ozetle", "detay"} or any(p in norm_no_wake for p in research_phrases):
        return {"intent": "RESEARCH_DETAIL"}

    # 6. NAVIGATE_CARD (right & left)
    nav_right_exact = {
        "sonraki haber",
        "sonraki",
        "bir sonraki haber",
        "diger haber",
        "saga kaydir",
        "saga gec",
        "ileri",
        "ileri git",
        "sag",
    }
    nav_right_substrings = ("sonraki haber", "saga kaydir", "bir sonraki", "diger haber")
    if norm_no_wake in nav_right_exact or any(p in norm_no_wake for p in nav_right_substrings):
        return {"intent": "NAVIGATE_CARD", "direction": "right"}

    nav_left_exact = {
        "onceki haber",
        "onceki",
        "bir onceki haber",
        "sola kaydir",
        "sola gec",
        "geri",
        "geri git",
        "geri don",
        "sol",
    }
    nav_left_substrings = ("onceki haber", "sola kaydir", "bir onceki")
    if norm_no_wake in nav_left_exact or any(p in norm_no_wake for p in nav_left_substrings):
        return {"intent": "NAVIGATE_CARD", "direction": "left"}

    # 7. FETCH_NEWS (generic default topic first, then topic extraction)
    generic_news_exact = {
        "haberleri getir",
        "haberler",
        "haberleri goster",
        "haberleri ac",
        "haberleri listele",
        "son haberler",
        "son haberleri getir",
        "guncel haberler",
        "guncel haberleri getir",
        "gundem haberleri",
        "gundem",
    }
    if norm_no_wake in generic_news_exact:
        return {"intent": "FETCH_NEWS", "query": DEFAULT_NEWS_QUERY}

    for pattern in _TOPIC_PATTERNS_TR:
        match = pattern.match(raw_no_wake)
        if match:
            topic = _clean_topic(match.group("topic"))
            return {"intent": "FETCH_NEWS", "query": topic}

    # Additional loose topic patterns (e.g., "uzay haberleri", "haber getir yapay zeka")
    m_loose_suffix = re.match(
        r"^(?P<topic>.+?)\s+(?:hakkında|hakkinda|ile\s+ilgili)\s+haber(?:ler|leri)?.*$",
        raw_no_wake,
        flags=re.UNICODE,
    )
    if m_loose_suffix:
        return {"intent": "FETCH_NEWS", "query": _clean_topic(m_loose_suffix.group("topic"))}

    m_news_suffix = re.match(r"^(?P<topic>.+?)\s+haberleri$", raw_no_wake, flags=re.UNICODE)
    if m_news_suffix:
        topic_candidate = _clean_topic(m_news_suffix.group("topic"))
        if normalize_ascii(topic_candidate) not in {"onceki", "sonraki", "diger"}:
            return {"intent": "FETCH_NEWS", "query": topic_candidate}

    m_prefix_news = re.match(
        r"^(?:haberleri\s+getir|haber\s+getir|haber\s+ara)\s+(?P<topic>.+)$",
        raw_no_wake,
        flags=re.UNICODE,
    )
    if m_prefix_news:
        return {"intent": "FETCH_NEWS", "query": _clean_topic(m_prefix_news.group("topic"))}

    return {"intent": "UNKNOWN", "raw": text.strip()}
