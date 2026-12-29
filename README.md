# J.A.R.V.I.S. Holografik HUD & Mobil Taktik Kumanda Sistemi

Iron Man / J.A.R.V.I.S. estetiğinden ilham alan, **PC Ana Monitör HUD Ekranı (`/hud`)** ile **Telefon Dokunmatik Kumandasını (`/remote`)** yerel Wi-Fi ağı üzerinden gerçek zamanlı WebSocket protokolüyle birleştiren sesli, görüntülü ve el hareketi destekli kişisel asistan platformu.

---

## 1. Proje Mimarisi ve Ekranlar

Sistem, düşük gecikmeli bir **FastAPI + WebSocket** omurgası etrafında birbirinden bağımsız (decoupled) çalışan dört ana bileşenden oluşur:

```text
jarvis-hud/
├── backend/
│   ├── main.py             # FastAPI sunucusu, WebSocket merkezi (/ws/hud, /ws/remote, /ws/watcher) ve durum senkronizasyonu
│   ├── news_service.py     # Google News Türkçe RSS çekici, HTML temizleyici ve opsiyonel Ollama LLM özetleyici
│   ├── tts_service.py      # Microsoft Edge Neural TTS (tr-TR-AhmetNeural) MP3 üretici ve SHA-256 önbellek
│   ├── command_parser.py   # Doğal Türkçe sesli/yazılı komut ayrıştırıcı (niyet ve konu çıkarımı)
│   └── vision_watcher.py   # Opsiyonel YOLOv8n (Kedi / Misafir) kamera izleme ve simülasyon istemcisi
├── frontend/
│   ├── hud/                # PC Ana Monitör Arayüzü (3D çekirdek, ses dalga formu, haber/video HUD, STT, MediaPipe)
│   ├── remote/             # Mobil Dokunmatik Kumanda (Swipe-Up fırlatma alanı, hızlı konu çipleri, taktik kontrol barı)
│   └── assets/
│       └── demo.mp4        # Dahili H.264 + AAC bilim-kurgu taktik veri akışı demo videosu
├── requirements.txt        # Temel Python bağımlılıkları (hızlı kurulum)
├── run.bat                 # Windows 10/11 tek tıkla kurulum, yerel IP tespiti ve başlatma betiği
└── README.md               # Kurulum, kullanım ve sorun giderme kılavuzu
```

### Ekranların Rolleri
* **PC Ana Ekran (`/hud` — `http://localhost:8000/hud`)**: Bilgisayar monitöründe tam ekran açık duran ana holografik komuta merkezidir. 3D dönen reaktör küresi, gerçek zamanlı ses frekans/dalga formu görselleştiricisi, haber kartları karuseli, tam ekran ve köşe (PiP) video oynatıcı, Türkçe sürekli/bas-konuş sesli komut (Web Speech API) ve webcam üzerinden temassız el hareketi (MediaPipe Hands) kontrolü içerir.
* **Mobil Kumanda (`/remote` — `http://192.168.x.x:8000/remote`)**: Aynı Wi-Fi ağındaki telefonun tarayıcısından açılan tek el kullanımına uygun kumandadır. Haber kartlarını parmağınızla **yukarı kaydırarak ("Fırlatma" mekaniği)** anında PC monitörüne yansıtabilir (`SHOW_ON_HUD`), kartlar arasında gezinebilir, detaylı özet isteyebilir, videoyu başlatıp küçültebilir ve tek tuşla ekranı temizleyebilirsiniz.
* **Görüntü İzleyici (`backend/vision_watcher.py`)**: Ana sunucuyu yavaşlatmamak için ayrı bir süreç olarak çalışan opsiyonel YOLOv8 modülüdür. Kamerada **kedi (`cat`)** veya **kişi (`person`)** algıladığında `/ws/watcher` kanalından sunucuyu tetikler; JARVIS ekranda uyarı açar ve *"Sanırım bir misafirimiz var."* diyerek sesli bildirim verir.

---

## 2. Kurulum ve Çalıştırma

### Gereksinimler
* **Python 3.11+** (Windows 10/11, Linux veya macOS)
* **Tarayıcı**: Google Chrome veya Microsoft Edge (Web Speech API ve MediaPipe performansı için önerilir)

### Yöntem A: Windows 10/11 Tek Tıkla Başlatma (`run.bat`)
Proje klasöründeki **`run.bat`** dosyasına çift tıklamanız yeterlidir. Betik otomatik olarak:
1. Python kurulumunu kontrol eder, yoksa `.venv` sanal ortamını oluşturur.
2. Eksik paket varsa `requirements.txt` içeriğini yükler.
3. Bilgisayarınızın yerel Wi-Fi IPv4 adresini (`192.168.x.x`) tespit edip ekrana yazdırır.
4. Sunucuyu `0.0.0.0:8000` adresinde başlatır.

### Yöntem B: Terminal ile Manuel Kurulum (Windows / Linux / macOS)

```bash
# 1. Proje dizinine geçin
cd jarvis-hud

# 2. Sanal ortam oluşturun
python -m venv .venv

# 3. Sanal ortamı etkinleştirin
# Windows (CMD / PowerShell):
.venv\Scripts\activate
# Linux / macOS:
source .venv/bin/activate

# 4. Temel bağımlılıkları yükleyin
pip install -r requirements.txt

# 5. Sunucuyu tüm yerel ağ arayüzlerini dinleyecek şekilde başlatın
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Sunucu başladığında terminalde aşağıdaki bağlantılar görüntülenir:
* **PC Ana Ekran (HUD):** `http://localhost:8000/hud`
* **Telefon Kumanda:** `http://192.168.x.x:8000/remote`

> **İlk Açılış İpucu:** PC tarayıcısında `http://localhost:8000/hud` adresini açtıktan sonra tarayıcının ses otomatik oynatma (Autoplay) kilidini açmak için ekrandaki **"JARVIS SİSTEMİNİ BAŞLAT / UYANDIR"** düğmesine bir kez tıklayın.

---

## 3. Aynı Wi-Fi Ağından Telefonla Bağlanma ve Güvenlik Duvarı (Firewall)

1. Bilgisayarınızın ve telefonunuzun **aynı Wi-Fi ağına** bağlı olduğundan emin olun (Misafir ağı / AP Isolation kapalı olmalıdır).
2. `run.bat` konsolunda veya PC HUD ekranının üst bilgi panelinde yazan `http://192.168.x.x:8000/remote` adresini telefonunuzun tarayıcısına girin.

### Windows Güvenlik Duvarı (Firewall) Port 8000 İzni
PC'de `/hud` açıldığı halde telefondan `http://192.168.x.x:8000/remote` adresine girerken bağlantı zaman aşımına uğruyorsa Windows Güvenlik Duvarı gelen 8000 portunu engelliyor demektir.

**Çözüm:** Başlat menüsünden **Komut İstemi (CMD)** veya **PowerShell**'i **Yönetici Olarak Çalıştırın** ve şu komutu yapıştırın:

```bat
netsh advfirewall firewall add rule name="JARVIS HUD Port 8000" dir=in action=allow protocol=TCP localport=8000
```

Ayrıca Windows **Ayarlar > Ağ ve İnternet > Wi-Fi** altından bağlı olduğunuz ağ profilinin **Özel Ağ (Private)** olarak seçili olduğundan emin olun.

---

## 4. Sesli Komut Listesi ve El Hareketi (Swipe) Kullanımı

### Türkçe Sesli ve Yazılı Komutlar
PC HUD ekranındaki mikrofonu aktif ederek (veya HUD / Telefon üzerindeki hızlı komut kutusuna yazarak) aşağıdaki doğal Türkçe ifadeleri kullanabilirsiniz:

| Amaç / Aksiyon | Örnek Türkçe Sesli Komutlar | Tetiklenen Sistem Olayı |
| :--- | :--- | :--- |
| **Sistemi Uyandırma** | `"Jarvis uyan"`, `"uyan"`, `"sistemleri aç"`, `"merhaba Jarvis"` | `WAKE_UP` + Sesli Karşılama |
| **Konuya Göre Haber Getirme** | `"uzay ile ilgili haberleri getir"`, `"yapay zeka haberlerini getir"`, `"savunma hakkında haberler"`, `"haberleri getir"` | `FETCH_NEWS` -> `NEWS_RESULTS` |
| **Sonraki Habere Geçme** | `"sonraki haber"`, `"sağa kaydır"`, `"ileri"` | `NAVIGATE_CARD` (`right`) |
| **Önceki Habere Geçme** | `"önceki haber"`, `"sola kaydır"`, `"geri"` | `NAVIGATE_CARD` (`left`) |
| **Detaylı Özet / Analiz** | `"detaylı araştır"`, `"haberi özetle"`, `"araştır"`, `"detay ver"` | `RESEARCH_DETAIL` + Sesli Okuma |
| **Video Oynatma** | `"son videomu aç"`, `"videoyu aç"`, `"video oynat"` | `PLAY_VIDEO` (`/assets/demo.mp4`) |
| **Videoyu Küçültme (PiP)** | `"videoyu küçült"`, `"küçült"` | `MINIMIZE_VIDEO` |
| **Ekranı Temizleme / Geri Alma** | `"kapat"`, `"geri al"`, `"ekranı temizle"`, `"iptal"` | `CLOSE_OVERLAY` |

### El Hareketi ile Kontrol (MediaPipe Hands Kamera Swipe)
PC HUD ekranında (`http://localhost:8000/hud`) **"KAMERA HAREKET KONTROLÜ"** düğmesini açtığınızda tarayıcı içinde `@mediapipe/hands` modeli devreye girer:
* Elinizi kameraya gösterip yatay olarak **sağa** veya **sola** savurduğunuzda (swipe), bilek/işaret parmağı hız vektörü algılanır ve haber kartları temassız olarak kaydırılır (`NAVIGATE_CARD`).
* İstemsiz çift tetiklemeleri önlemek için ~900 ms bekleme koruması (debounce) bulunur.
* Kameranız yoksa veya kapalıysa klavyedeki **Sol Ok (`←`)** ve **Sağ Ok (`→`)** tuşlarıyla aynı geçişi yapabilirsiniz.

### Telefondan Monitöre Haber Fırlatma (Swipe-Up)
`/remote` ekranında seçili haber kartını parmağınızla **yukarı doğru hızlıca kaydırdığınızda** (veya kart üzerindeki **"HUD'a Fırlat ▲"** düğmesine dokunduğunuzda), ilgili kart animasyonla PC ana ekranının merkezinde holografik vitrin olarak açılır ve JARVIS başlığı seslendirir.

---

## 5. Opsiyonel Modüller

Ana kurulumun saniyeler içinde tamamlanması için ağır görüntü işleme ve yerel büyük dil modeli araçları tamamen **opsiyonel** tutulmuştur.

### Modül 1: `vision_watcher.py` (YOLOv8 Kedi / Misafir Algılama)
Bilgisayarınıza bağlı bir kameradan **Kedi (COCO sınıf 15)** veya **Kişi (COCO sınıf 0)** algılandığında HUD ekranına otomatik uyarı düşürmek için kullanılır.

**Kurulum:**
```bash
pip install ultralytics opencv-python
```

**Kamerayla Çalıştırma (Ayrı bir terminalde):**
```bash
# Varsayılan kamera (0), %45 güven eşiği ve 15 saniye bildirim aralığı ile:
python backend/vision_watcher.py

# Canlı kamera penceresini görerek ve özel parametrelerle çalıştırma:
python backend/vision_watcher.py --camera 0 --conf 0.50 --cooldown 15 --show
```

**Kamera veya `ultralytics` Olmadan Simülasyon Testi:**
Fiziksel kameranız olmasa veya `ultralytics` kurmasanız bile WebSocket uyarı akışını doğrudan test edebilirsiniz:
```bash
# Kedi algılama simülasyonu ("Sanırım bir misafirimiz var." uyarısını tetikler)
python backend/vision_watcher.py --simulate cat

# Kişi/Misafir algılama simülasyonu
python backend/vision_watcher.py --simulate person
```
Ana sunucu yeniden başlatılsa bile `vision_watcher.py` çökmez; arka planda otomatik olarak yeniden bağlanır.

### Modül 2: Yerel Ollama LLM ile Yapay Zeka Haber Özeti
`"Detaylı araştır"` komutu verildiğinde sistem önce yerel bilgisayarınızda `http://127.0.0.1:11434` adresinde çalışan bir **Ollama** servisi olup olmadığını kontrol eder:
1. [Ollama](https://ollama.com/) kuruluysa terminalde modeli indirin ve servisi başlatın:
   ```bash
   ollama pull llama3.2
   ollama serve
   ```
2. Ollama aktifse haber içeriği yerel LLM tarafından 2-3 cümlelik akıcı bir JARVIS brifingine dönüştürülür ve ekranda **`OLLAMA YEREL LLM`** rozetiyle gösterilir.
3. **Otomatik Fallback:** Ollama kurulu değilse veya kapalıysa sistem hiçbir hata üretmez; ~2.5 saniye içinde otomatik olarak temizlenmiş RSS içeriğinden oluşturulan **`RSS HIZLI ÖZET`** moduna döner ve özeti seslendirir.

---

## 6. Güvenlik, Tarayıcı İzinleri ve Sorun Giderme

### Neden Telefon Tarayıcısında (`http://192.168.x.x`) Mikrofon ve Kamera Kısıtlanır?
Modern web tarayıcıları (Chrome, Safari, Edge), kullanıcı gizliliğini korumak amacıyla `navigator.mediaDevices.getUserMedia` (Kamera/Mikrofon) ve `Web Speech API` özelliklerini yalnızca **Güvenli Bağlamlarda (Secure Contexts)** çalıştırır:
* `http://localhost:8000` ve `http://127.0.0.1:8000` adresleri tarayıcı standartlarına göre **güvenli (secure origin)** sayılır. Bu nedenle **PC Ana Ekranı (`http://localhost:8000/hud`) üzerinde hem Türkçe sesli komut mikrofonu hem de webcam el hareketi takibi kutudan çıktığı gibi tam yetkiyle çalışır.**
* Buna karşılık `http://192.168.x.x:8000/remote` adresi düz HTTP üzerinden yerel ağ IP'si kullandığı için mobil tarayıcılar mikrofon erişimini varsayılan olarak kısıtlar. Bu yüzden `/remote` arayüzü **hiçbir mikrofon/kamera iznine ihtiyaç duymadan** dokunmatik fırlatma (swipe-up), kontrol butonları ve yazılı hızlı komut girişiyle %100 işlevsel çalışacak biçimde tasarlanmıştır.

### Telefonda da Mikrofon İzni Açmak İçin 2 Çözüm

#### Çözüm 1: Chrome Güvenli Kaynak Bayrağı (Android / Masaüstü Chrome — En Pratik)
1. Telefonunuzdaki Chrome adres çubuğuna şu adresi yazıp açın:
   ```text
   chrome://flags/#unsafely-treat-insecure-origin-as-secure
   ```
2. Metin kutusuna PC sunucunuzun tam adresini yazın (örnek: `http://192.168.1.42:8000`).
3. Ayarı **Enabled** konumuna getirin ve alttaki **Relaunch** düğmesiyle Chrome'u yeniden başlatın. Artık `/remote` üzerindeki mikrofon düğmesi doğrudan çalışacaktır.

#### Çözüm 2: `mkcert` ile Yerel HTTPS Sertifikası Kullanmak (iOS Safari & Tüm Cihazlar)
1. Bilgisayarınıza [mkcert](https://github.com/FiloSottile/mkcert) aracını kurun ve yerel sertifika üretin:
   ```bash
   mkcert -install
   mkcert -key-file key.pem -cert-file cert.pem localhost 127.0.0.1 192.168.1.42
   ```
2. Uvicorn sunucusunu SSL parametreleriyle başlatın:
   ```bash
   python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --ssl-keyfile key.pem --ssl-certfile cert.pem
   ```
3. Artık hem PC'den (`https://localhost:8000/hud`) hem telefondan (`https://192.168.1.42:8000/remote`) güvenli `https://` ve `wss://` bağlantısıyla tüm sensör izinlerini kullanabilirsiniz.

### Sık Karşılaşılan Sorunlar
* **JARVIS'in sesi çıkmıyor:** Tarayıcılar kullanıcı etkileşimi olmadan ses çalınmasını engeller. PC HUD ekranında bir kez **"JARVIS SİSTEMİNİ BAŞLAT"** butonuna veya ekranın herhangi bir yerine tıklayarak ses motorunu etkinleştirin. İnternet bağlantısı yoksa sistem `edge-tts` yerine tarayıcının yerleşik Türkçe `speechSynthesis` sesine otomatik geçiş yapar.
* **Webcam açılmıyor:** Kamerayı aynı anda hem tarayıcıdaki MediaPipe hem de `vision_watcher.py` kullanmaya çalışırsa Windows tek kamerayı kilitleyebilir. İki özelliği aynı anda tek kamerada deniyorsanız birini kapatın veya ikinci bir USB kamera için `python backend/vision_watcher.py --camera 1` parametresini kullanın.
