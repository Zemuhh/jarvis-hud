#!/usr/bin/env python3
"""
JARVIS HUD - Opsiyonel Görüntü İşleme & Misafir/Kedi Algılama Modülü (vision_watcher.py)

Bu betik ana sistemden tamamen bağımsız (decoupled) çalışır.
YOLOv8n (COCO sınıf 0: person, sınıf 15: cat) ile kamera görüntüsünü analiz eder ve
algılama gerçekleştiğinde WebSocket üzerinden FastAPI sunucusuna (/ws/watcher)
GUEST_DETECTED olayı gönderir.

Fiziksel kamera veya ultralytics kurulu olmadan test etmek için:
    python backend/vision_watcher.py --simulate cat
    python backend/vision_watcher.py --simulate person
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from typing import Any, Optional, Tuple

# COCO veri seti hedef sınıf kimlikleri
TARGET_CLASSES = {
    0: "person",
    15: "cat",
}

TURKISH_LABELS = {
    "person": "Kişi (Misafir)",
    "cat": "Kedi",
}


def build_arg_parser() -> argparse.ArgumentParser:
    default_ws = os.environ.get("JARVIS_WS_URL", "ws://127.0.0.1:8000/ws/watcher")
    parser = argparse.ArgumentParser(
        prog="vision_watcher.py",
        description="JARVIS HUD - YOLOv8 Misafir / Kedi Algılama Servisi (Opsiyonel Modül)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Örnek Kullanımlar:\n"
            "  python backend/vision_watcher.py\n"
            "  python backend/vision_watcher.py --camera 0 --conf 0.50 --cooldown 15 --show\n"
            "  python backend/vision_watcher.py --simulate cat\n"
            "  python backend/vision_watcher.py --simulate person --server ws://127.0.0.1:8000/ws/watcher\n"
        ),
    )
    parser.add_argument(
        "--server",
        type=str,
        default=default_ws,
        help=f"JARVIS Backend WebSocket adresi (varsayılan: {default_ws})",
    )
    parser.add_argument(
        "--camera",
        type=str,
        default="0",
        help="Kamera indeksi (örn. 0, 1) veya video/RTSP kaynağı (varsayılan: 0)",
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.45,
        help="Minimum algılama güven eşiği 0.0-1.0 arası (varsayılan: 0.45)",
    )
    parser.add_argument(
        "--cooldown",
        type=float,
        default=15.0,
        help="İki bildirim arası bekleme süresi - saniye (varsayılan: 15)",
    )
    parser.add_argument(
        "--model",
        type=str,
        default="yolov8n.pt",
        help="Kullanılacak YOLOv8 ağırlık dosyası (varsayılan: yolov8n.pt)",
    )
    parser.add_argument(
        "--show",
        action="store_true",
        help="Kamera önizleme penceresini ekranda göster (çıkmak için Q veya ESC)",
    )
    parser.add_argument(
        "--simulate",
        choices=["cat", "person"],
        default=None,
        help="Kamera/YOLO olmadan WebSocket üzerinden simülasyon tetiklemesi gönder (cat veya person)",
    )
    return parser


def build_guest_payload(label: str, confidence: float) -> dict[str, Any]:
    return {
        "type": "GUEST_DETECTED",
        "payload": {
            "label": label,
            "confidence": round(float(confidence), 2),
        },
        "sender": "watcher",
    }


def check_websockets_installed() -> Any:
    try:
        import websockets  # type: ignore

        return websockets
    except ImportError:
        print(
            "\n[JARVIS-WATCHER] Eksik paket: 'websockets' bulunamadı.\n"
            "Kurulum için şu komutu çalıştırın:\n"
            "    pip install websockets\n",
            file=sys.stderr,
        )
        sys.exit(1)


def check_vision_dependencies() -> Tuple[Any, Any]:
    missing: list[str] = []
    cv2_mod = None
    yolo_cls = None

    try:
        import cv2  # type: ignore

        cv2_mod = cv2
    except ImportError:
        missing.append("opencv-python")

    try:
        from ultralytics import YOLO  # type: ignore

        yolo_cls = YOLO
    except ImportError:
        missing.append("ultralytics")

    if missing:
        print("\n" + "=" * 68)
        print(" [JARVIS VISION WATCHER] Opsiyonel Görüntü İşleme Paketleri Eksik")
        print("=" * 68)
        print(f" Eksik kütüphaneler: {', '.join(missing)}")
        print("\n Kedi / Misafir algılama modülünü kullanmak için lütfen kurun:")
        print("     pip install ultralytics opencv-python")
        print("\n Not: Kamera olmadan WebSocket bağlantısını test etmek isterseniz:")
        print("     python backend/vision_watcher.py --simulate cat")
        print("=" * 68 + "\n")
        sys.exit(1)

    return cv2_mod, yolo_cls


async def run_simulation(server_url: str, label: str, confidence: float = 0.94) -> int:
    websockets = check_websockets_installed()
    event = build_guest_payload(label=label, confidence=confidence)
    tr_name = TURKISH_LABELS.get(label, label)

    print(f"[JARVIS-WATCHER] Simülasyon modu başlatıldı -> Hedef: {server_url}")
    print(f"[JARVIS-WATCHER] Gönderilecek algılama: {tr_name} ({label}, güven={confidence:.2f})")

    try:
        async with websockets.connect(server_url, open_timeout=5.0, close_timeout=3.0) as ws:
            # Sunucunun ilk STATE_SYNC mesajını göndermesine fırsat tanı ve gönderimi yap
            await ws.send(json.dumps(event, ensure_ascii=False))
            print(f"[JARVIS-WATCHER] GUEST_DETECTED olayı başarıyla iletildi: {json.dumps(event, ensure_ascii=False)}")

            # Sunucunun mesajı işlemesi ve olası yanıt/state mesajlarını okumak için kısa bekleme
            end_wait = time.monotonic() + 0.75
            while time.monotonic() < end_wait:
                remaining = max(0.05, end_wait - time.monotonic())
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=remaining)
                    try:
                        parsed = json.loads(raw)
                        msg_type = parsed.get("type", "UNKNOWN")
                        if msg_type == "GUEST_DETECTED":
                            print("[JARVIS-WATCHER] Sunucu GUEST_DETECTED yayınını onayladı.")
                            break
                    except json.JSONDecodeError:
                        pass
                except asyncio.TimeoutError:
                    break
        return 0
    except Exception as exc:
        print(
            f"[JARVIS-WATCHER] HATA: JARVIS sunucusuna bağlanılamadı ({server_url}).\n"
            f"Detay: {exc}\n"
            "Lütfen önce ana sunucunun çalıştığından emin olun:\n"
            "    python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000",
            file=sys.stderr,
        )
        return 1


class ResilientWatcherClient:
    """Arka planda kopmalara karşı otomatik yeniden bağlanan WebSocket istemcisi."""

    def __init__(self, server_url: str, websockets_mod: Any) -> None:
        self.server_url = server_url
        self._websockets = websockets_mod
        self._queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=16)
        self._connected = False
        self._stop_event = asyncio.Event()

    @property
    def connected(self) -> bool:
        return self._connected

    def stop(self) -> None:
        self._stop_event.set()

    def enqueue_detection(self, label: str, confidence: float) -> None:
        payload = build_guest_payload(label=label, confidence=confidence)
        if self._queue.full():
            try:
                self._queue.get_nowait()
            except asyncio.QueueEmpty:
                pass
        self._queue.put_nowait(payload)

    async def run(self) -> None:
        retry_delay = 2.0
        while not self._stop_event.is_set():
            try:
                async with self._websockets.connect(
                    self.server_url,
                    ping_interval=20.0,
                    ping_timeout=20.0,
                    open_timeout=5.0,
                ) as ws:
                    self._connected = True
                    retry_delay = 2.0
                    print(f"[JARVIS-WATCHER] Sunucu bağlantısı kuruldu: {self.server_url}")

                    recv_task = asyncio.create_task(self._drain_incoming(ws))
                    try:
                        while not self._stop_event.is_set():
                            try:
                                item = await asyncio.wait_for(self._queue.get(), timeout=0.4)
                                await ws.send(json.dumps(item, ensure_ascii=False))
                                lbl = item["payload"]["label"]
                                conf = item["payload"]["confidence"]
                                print(
                                    f"[JARVIS-WATCHER] Bildirim gönderildi -> "
                                    f"{TURKISH_LABELS.get(lbl, lbl)} (güven: {conf:.2f})"
                                )
                            except asyncio.TimeoutError:
                                if recv_task.done():
                                    # Bağlantı karşı taraftan kapatıldıysa döngüden çıkıp yeniden bağlan
                                    exc = recv_task.exception()
                                    if exc:
                                        raise exc
                                    break
                    finally:
                        recv_task.cancel()
                        try:
                            await recv_task
                        except (asyncio.CancelledError, Exception):
                            pass
            except asyncio.CancelledError:
                break
            except Exception as exc:
                if self._connected:
                    print(f"[JARVIS-WATCHER] Sunucu bağlantısı koptu ({exc}). Yeniden bağlanılıyor...")
                else:
                    print(
                        f"[JARVIS-WATCHER] Sunucu bekleniyor ({self.server_url}) - "
                        f"{retry_delay:.0f} sn sonra tekrar denenecek..."
                    )
                self._connected = False
                try:
                    await asyncio.wait_for(self._stop_event.wait(), timeout=retry_delay)
                except asyncio.TimeoutError:
                    retry_delay = min(10.0, retry_delay + 1.5)

        self._connected = False

    async def _drain_incoming(self, ws: Any) -> None:
        async for _ in ws:
            if self._stop_event.is_set():
                break


def parse_camera_source(raw_cam: str) -> int | str:
    stripped = raw_cam.strip()
    if stripped.isdigit():
        return int(stripped)
    return stripped


def extract_best_detection(
    results: Any,
    min_conf: float,
) -> Tuple[Optional[str], float, list[Tuple[str, float, Tuple[int, int, int, int]]]]:
    """
    YOLO sonuçlarından person (0) ve cat (15) nesnelerini süzer.
    En yüksek güven skorlu algılamayı ve çizim için tüm kutuları döndürür.
    """
    best_label: Optional[str] = None
    best_conf: float = 0.0
    boxes_out: list[Tuple[str, float, Tuple[int, int, int, int]]] = []

    for result in results:
        boxes = getattr(result, "boxes", None)
        if boxes is None:
            continue
        for box in boxes:
            cls_id = int(box.cls[0].item())
            conf = float(box.conf[0].item())
            if cls_id not in TARGET_CLASSES or conf < min_conf:
                continue
            label = TARGET_CLASSES[cls_id]
            x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
            boxes_out.append((label, conf, (x1, y1, x2, y2)))

            # Kedi algılandığında veya daha yüksek güven bulunduğunda seç
            if best_label is None or conf > best_conf or (label == "cat" and best_label != "cat" and conf >= min_conf):
                best_label = label
                best_conf = conf

    return best_label, best_conf, boxes_out


async def run_camera_watcher(args: argparse.Namespace) -> int:
    websockets = check_websockets_installed()
    cv2, YOLO = check_vision_dependencies()

    cam_source = parse_camera_source(args.camera)
    print(f"[JARVIS-WATCHER] YOLOv8 modeli yükleniyor: {args.model} ...")
    try:
        model = YOLO(args.model)
    except Exception as exc:
        print(f"[JARVIS-WATCHER] Model yüklenemedi ({args.model}): {exc}", file=sys.stderr)
        return 1

    print(f"[JARVIS-WATCHER] Kamera açılıyor (kaynak: {cam_source}) ...")
    cap = cv2.VideoCapture(cam_source)
    if not cap.isOpened():
        print(
            f"\n[JARVIS-WATCHER] HATA: Kamera kaynağı ({cam_source}) açılamadı!\n"
            "İpuçları:\n"
            "  - Farklı bir kamera indeksi deneyin: --camera 1\n"
            "  - Kamerayı başka bir uygulamanın (tarayıcı vb.) kilitlemediğinden emin olun.\n"
            "  - Kamerasız test için simülasyon modunu kullanın:\n"
            "      python backend/vision_watcher.py --simulate cat\n",
            file=sys.stderr,
        )
        return 1

    ws_client = ResilientWatcherClient(server_url=args.server, websockets_mod=websockets)
    ws_task = asyncio.create_task(ws_client.run())

    last_trigger_time = 0.0
    print(
        f"[JARVIS-WATCHER] İzleme aktif! Hedef sınıflar: Kişi (0), Kedi (15) | "
        f"Eşik: {args.conf:.2f} | Cooldown: {args.cooldown:.0f}s"
    )
    if args.show:
        print("[JARVIS-WATCHER] Önizleme penceresini kapatmak için 'q' veya 'ESC' tuşuna basın.")

    try:
        while True:
            ok, frame = await asyncio.to_thread(cap.read)
            if not ok or frame is None:
                print("[JARVIS-WATCHER] Kameradan kare okunamadı, 1 sn bekleniyor...")
                await asyncio.sleep(1.0)
                continue

            results = await asyncio.to_thread(
                model.predict,
                source=frame,
                conf=args.conf,
                classes=list(TARGET_CLASSES.keys()),
                verbose=False,
            )

            best_label, best_conf, detections = extract_best_detection(results, args.conf)
            now = time.monotonic()

            if best_label is not None and (now - last_trigger_time) >= args.cooldown:
                last_trigger_time = now
                ws_client.enqueue_detection(label=best_label, confidence=best_conf)

            if args.show:
                for lbl, conf, (x1, y1, x2, y2) in detections:
                    color = (0, 191, 255) if lbl == "cat" else (255, 229, 0)
                    cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                    caption = f"JARVIS // {lbl.upper()} {conf * 100:.0f}%"
                    cv2.putText(
                        frame,
                        caption,
                        (x1, max(24, y1 - 8)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.6,
                        color,
                        2,
                        cv2.LINE_AA,
                    )

                status_txt = "WS: BAGLI" if ws_client.connected else "WS: BEKLENIYOR"
                cv2.putText(
                    frame,
                    f"JARVIS VISION WATCHER | {status_txt}",
                    (12, 28),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    (255, 229, 0),
                    2,
                    cv2.LINE_AA,
                )
                cv2.imshow("JARVIS Vision Watcher - Misafir/Kedi Algilama", frame)
                key = cv2.waitKey(1) & 0xFF
                if key in (27, ord("q"), ord("Q")):
                    print("[JARVIS-WATCHER] Kullanıcı tarafından sonlandırıldı.")
                    break

            await asyncio.sleep(0.04)
    except KeyboardInterrupt:
        print("\n[JARVIS-WATCHER] Durduruluyor...")
    finally:
        ws_client.stop()
        cap.release()
        if args.show:
            try:
                cv2.destroyAllWindows()
            except Exception:
                pass
        ws_task.cancel()
        try:
            await ws_task
        except (asyncio.CancelledError, Exception):
            pass

    return 0


def main() -> int:
    parser = build_arg_parser()
    args = parser.parse_args()

    if args.simulate:
        return asyncio.run(run_simulation(server_url=args.server, label=args.simulate))

    return asyncio.run(run_camera_watcher(args))


if __name__ == "__main__":
    raise SystemExit(main())
