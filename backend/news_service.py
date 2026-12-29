"""Google News Turkish RSS Service & Optional Local Ollama Summarizer for JARVIS HUD."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import html
import logging
import os
import re
from typing import Any
import urllib.parse

import feedparser
import httpx

logger = logging.getLogger("jarvis.news")

GOOGLE_NEWS_RSS_TEMPLATE = (
    "https://news.google.com/rss/search?q={query}&hl=tr&gl=TR&ceid=TR:tr"
)

REQUEST_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.7,en;q=0.6",
}

_TR_MONTHS = (
    "Oca",
    "Şub",
    "Mar",
    "Nis",
    "May",
    "Haz",
    "Tem",
    "Ağu",
    "Eyl",
    "Eki",
    "Kas",
    "Ara",
)

_TR_TZ = timezone(timedelta(hours=3))


def clean_html_text(raw_html: str) -> str:
    """Strip HTML tags, unescape entities, and normalize whitespace cleanly."""
    if not raw_html:
        return ""
    # Preserve list/line boundaries as subtle separators before stripping tags
    text = re.sub(r"</(?:li|p|div|tr)>|<br\s*/?>", " • ", raw_html, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    text = text.replace("\xa0", " ")
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"(?:\s*•\s*)+", " • ", text).strip(" •-")
    return text


def format_published_date(raw_published: str) -> str:
    """Convert RFC-2822 RSS date string to crisp Turkish timestamp (UTC+3)."""
    if not raw_published:
        now_tr = datetime.now(_TR_TZ)
        return f"{now_tr.day:02d} {_TR_MONTHS[now_tr.month - 1]} {now_tr.year} • {now_tr:%H:%M}"
    try:
        dt = parsedate_to_datetime(raw_published)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt_tr = dt.astimezone(_TR_TZ)
        month_tr = _TR_MONTHS[dt_tr.month - 1]
        return f"{dt_tr.day:02d} {month_tr} {dt_tr.year} • {dt_tr:%H:%M}"
    except Exception:
        return clean_html_text(raw_published)[:32]


def _extract_title_and_source(entry: Any) -> tuple[str, str]:
    """Extract clean headline and publisher source from a feedparser entry."""
    raw_title = clean_html_text(str(entry.get("title", "") or ""))
    source_obj = entry.get("source")
    source_title = ""
    if isinstance(source_obj, dict):
        source_title = clean_html_text(str(source_obj.get("title", "") or ""))
    elif hasattr(source_obj, "title"):
        source_title = clean_html_text(str(getattr(source_obj, "title", "") or ""))

    if source_title and raw_title.endswith(f" - {source_title}"):
        raw_title = raw_title[: -len(f" - {source_title}")].strip()
    elif " - " in raw_title:
        parts = raw_title.rsplit(" - ", 1)
        if len(parts) == 2 and 1 < len(parts[1]) <= 45:
            if not source_title:
                source_title = parts[1].strip()
            raw_title = parts[0].strip()

    if not source_title:
        source_title = "Google Haberler"
    if not raw_title:
        raw_title = "Güncel Gelişme"
    return raw_title, source_title


def _build_clean_summary(raw_summary: str, title: str, source: str, query: str) -> str:
    """Clean Google News RSS summary HTML and avoid redundant title+source echo."""
    cleaned = clean_html_text(raw_summary)
    # Remove trailing duplicate source token often appended by Google News RSS
    if source and cleaned.endswith(source):
        cleaned = cleaned[: -len(source)].strip(" •-")

    norm_cleaned = re.sub(r"\W+", "", cleaned.lower())
    norm_title = re.sub(r"\W+", "", title.lower())

    if not cleaned or norm_cleaned == norm_title or len(cleaned) < 20:
        return f"{source} kaynağından aktarılan güncel '{query}' gelişmesi: {title}."

    if len(cleaned) > 340:
        cleaned = cleaned[:337].rsplit(" ", 1)[0] + "..."
    return cleaned


def _parse_rss_xml(xml_text: str, query: str, limit: int = 12) -> list[dict[str, Any]]:
    """Parse RSS XML string into structured JARVIS HUD news items."""
    parsed = feedparser.parse(xml_text)
    entries = getattr(parsed, "entries", []) or []
    items: list[dict[str, Any]] = []

    for entry in entries:
        if len(items) >= limit:
            break
        title, source = _extract_title_and_source(entry)
        raw_summary = str(entry.get("summary") or entry.get("description") or "")
        summary = _build_clean_summary(raw_summary, title=title, source=source, query=query)
        published = format_published_date(str(entry.get("published") or entry.get("updated") or ""))
        link = str(entry.get("link") or "https://news.google.com/?hl=tr&gl=TR&ceid=TR:tr").strip()

        idx = len(items)
        items.append(
            {
                "id": f"news-{idx}",
                "index": idx,
                "title": title,
                "source": source,
                "published": published,
                "link": link,
                "summary": summary,
                "is_fallback": False,
            }
        )

    return items


def _build_offline_fallback_items(query: str) -> list[dict[str, Any]]:
    """Curated Turkish fallback items used ONLY when external network is completely unreachable."""
    now_str = format_published_date("")
    topic = (query or "gündem teknoloji").strip()
    templates = [
        (
            f"{topic.title()} Alanında Yeni Nesil Otonom Sistemler Tanıtıldı",
            "JARVIS Çevrimdışı Arşiv",
            f"Küresel teknoloji merkezlerinde {topic} odaklı yeni nesil yapay zeka ve donanım mimarileri test aşamasına geçti.",
        ),
        (
            "Türkiye Uzay ve Havacılık Ekosisteminde Yerli Uydu Haberleşme Atılımı",
            "Bilim & Teknoloji Bülteni",
            "Yüksek bant genişlikli yörünge haberleşme modülleri ve otonom yer istasyonu yazılımları başarıyla doğrulandı.",
        ),
        (
            "Kuantum Hesaplama ve Siber Güvenlikte Post-Kuantum Şifreleme Standartları",
            "Siber Savunma Analiz",
            "Kritik altyapılar için geliştirilen yeni kriptografik protokoller veri güvenliğinde gecikmeyi minimuma indiriyor.",
        ),
        (
            "Yeni Nesil Nöromorfik İşlemcilerle Uç Cihazlarda Gerçek Zamanlı Görüntü İşleme",
            "Donanım Teknolojileri",
            "Düşük güç tüketimli sensör füzyonu çipleri yerel ağ üzerinde bulut bağımsız yapay zeka çıkarımı sağlıyor.",
        ),
    ]
    return [
        {
            "id": f"news-{i}",
            "index": i,
            "title": title,
            "source": source,
            "published": now_str,
            "link": f"https://news.google.com/search?q={urllib.parse.quote(topic)}&hl=tr&gl=TR&ceid=TR:tr",
            "summary": summary,
            "is_fallback": True,
        }
        for i, (title, source, summary) in enumerate(templates)
    ]


async def fetch_news(query: str = "yapay zeka ve teknoloji", limit: int = 12) -> list[dict[str, Any]]:
    """Fetch live Turkish Google News RSS items asynchronously with offline fallback."""
    clean_query = (query or "yapay zeka ve teknoloji").strip()
    rss_url = GOOGLE_NEWS_RSS_TEMPLATE.format(query=urllib.parse.quote(clean_query))

    try:
        async with httpx.AsyncClient(
            headers=REQUEST_HEADERS,
            follow_redirects=True,
            timeout=httpx.Timeout(8.0, connect=4.0),
        ) as client:
            response = await client.get(rss_url)
            response.raise_for_status()
            items = _parse_rss_xml(response.text, query=clean_query, limit=limit)
            if items:
                return items
            logger.warning("Google News RSS returned 0 entries for query=%r", clean_query)
            return []
    except Exception as exc:
        logger.warning("Google News RSS unreachable (%s); serving flagged offline fallback.", exc)
        return _build_offline_fallback_items(clean_query)


def fetch_news_sync(query: str = "yapay zeka ve teknoloji", limit: int = 12) -> list[dict[str, Any]]:
    """Synchronous counterpart to fetch_news."""
    clean_query = (query or "yapay zeka ve teknoloji").strip()
    rss_url = GOOGLE_NEWS_RSS_TEMPLATE.format(query=urllib.parse.quote(clean_query))

    try:
        with httpx.Client(
            headers=REQUEST_HEADERS,
            follow_redirects=True,
            timeout=httpx.Timeout(8.0, connect=4.0),
        ) as client:
            response = client.get(rss_url)
            response.raise_for_status()
            items = _parse_rss_xml(response.text, query=clean_query, limit=limit)
            if items:
                return items
            return []
    except Exception as exc:
        logger.warning("Google News RSS unreachable in sync mode (%s); serving fallback.", exc)
        return _build_offline_fallback_items(clean_query)


def _build_jarvis_rss_fallback_summary(item: dict[str, Any]) -> dict[str, Any]:
    """Construct a crisp JARVIS-style Turkish tactical briefing when local Ollama is offline."""
    title = clean_html_text(str(item.get("title") or "Güncel Haber"))
    source = clean_html_text(str(item.get("source") or "Google Haberler"))
    published = clean_html_text(str(item.get("published") or ""))
    raw_summary = clean_html_text(str(item.get("summary") or ""))

    norm_summary = re.sub(r"\W+", "", raw_summary.lower())
    norm_title = re.sub(r"\W+", "", title.lower())

    time_clause = f" ({published})" if published else ""
    if raw_summary and norm_summary != norm_title and title.lower() not in raw_summary.lower():
        detail_sentence = raw_summary if raw_summary.endswith((".", "!", "?")) else f"{raw_summary}."
        analysis = (
            f"{source}{time_clause} kaynağına göre: {title}. "
            f"Öne çıkan detaylar: {detail_sentence} "
            f"Tam metin için kaynak bağlantısı HUD üzerinden açılabilir efendim."
        )
    else:
        analysis = (
            f"{source}{time_clause} tarafından aktarılan rapora göre, \"{title}\" başlıklı gelişme gündemde öne çıkıyor. "
            f"Mevcut RSS veri akışında ek alt metin yer almıyor; detaylı inceleme için orijinal kaynağı açabilirsiniz efendim."
        )

    return {
        "analysis": analysis,
        "used_llm": False,
        "model": None,
    }


def _build_ollama_prompt(item: dict[str, Any]) -> str:
    title = item.get("title", "")
    source = item.get("source", "")
    summary = item.get("summary", "")
    published = item.get("published", "")
    return (
        "Sen Iron Man filmindeki JARVIS yapay zeka asistanısın. "
        "Aşağıdaki Türkçe haberi kullanıcıya sesli okunacak şekilde, 2 veya 3 kısa, net ve akıcı Türkçe cümleyle özetle. "
        "Markdown veya madde işareti kullanma.\n\n"
        f"Başlık: {title}\n"
        f"Kaynak: {source}\n"
        f"Tarih: {published}\n"
        f"Özet Verisi: {summary}\n"
    )


def _select_ollama_model(tags_payload: dict[str, Any]) -> str | None:
    env_model = os.getenv("JARVIS_OLLAMA_MODEL", "").strip()
    if env_model:
        return env_model
    models = tags_payload.get("models") or []
    if not models:
        return None
    first = models[0]
    if isinstance(first, dict):
        return str(first.get("name") or first.get("model") or "").strip() or None
    return None


async def summarize_news_item_async(item: dict[str, Any]) -> dict[str, Any]:
    """
    Summarize a news item using local Ollama (http://127.0.0.1:11434) if running,
    falling back gracefully to a formatted Turkish RSS summary within ~2.5s.
    """
    if not item:
        return {
            "analysis": "İncelenecek aktif bir haber kartı bulunamadı efendim.",
            "used_llm": False,
            "model": None,
        }

    ollama_base = os.getenv("JARVIS_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(2.5, connect=0.8)) as client:
            tags_resp = await client.get(f"{ollama_base}/api/tags")
            tags_resp.raise_for_status()
            model_name = _select_ollama_model(tags_resp.json())
            if not model_name:
                return _build_jarvis_rss_fallback_summary(item)

            gen_resp = await client.post(
                f"{ollama_base}/api/generate",
                json={
                    "model": model_name,
                    "prompt": _build_ollama_prompt(item),
                    "stream": False,
                    "options": {"temperature": 0.3, "num_predict": 160},
                },
            )
            gen_resp.raise_for_status()
            llm_text = clean_html_text(str(gen_resp.json().get("response") or ""))
            if len(llm_text) >= 20:
                return {
                    "analysis": llm_text,
                    "used_llm": True,
                    "model": model_name,
                }
    except Exception as exc:
        logger.debug("Local Ollama unavailable (%s); using clean RSS summary fallback.", exc)

    return _build_jarvis_rss_fallback_summary(item)


def summarize_news_item(item: dict[str, Any]) -> dict[str, Any]:
    """
    Synchronous news summarizer with optional Ollama probe (timeout ~2.5s) and clean RSS fallback.
    """
    if not item:
        return {
            "analysis": "İncelenecek aktif bir haber kartı bulunamadı efendim.",
            "used_llm": False,
            "model": None,
        }

    ollama_base = os.getenv("JARVIS_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
    try:
        with httpx.Client(timeout=httpx.Timeout(2.5, connect=0.8)) as client:
            tags_resp = client.get(f"{ollama_base}/api/tags")
            tags_resp.raise_for_status()
            model_name = _select_ollama_model(tags_resp.json())
            if not model_name:
                return _build_jarvis_rss_fallback_summary(item)

            gen_resp = client.post(
                f"{ollama_base}/api/generate",
                json={
                    "model": model_name,
                    "prompt": _build_ollama_prompt(item),
                    "stream": False,
                    "options": {"temperature": 0.3, "num_predict": 160},
                },
            )
            gen_resp.raise_for_status()
            llm_text = clean_html_text(str(gen_resp.json().get("response") or ""))
            if len(llm_text) >= 20:
                return {
                    "analysis": llm_text,
                    "used_llm": True,
                    "model": model_name,
                }
    except Exception as exc:
        logger.debug("Local Ollama unavailable in sync mode (%s); using RSS fallback.", exc)

    return _build_jarvis_rss_fallback_summary(item)
