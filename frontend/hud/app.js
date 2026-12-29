/**
 * J.A.R.V.I.S. // PC Ana Monitör Taktik Holografik HUD Uygulaması
 * Saf Vanilla JS (ES2022) — WebSocket Senkronizasyonu, Three.js + Canvas 3B Çekirdek,
 * Web Audio API Canlı Spektrum, Web Speech API Türkçe STT ve MediaPipe El Hareketi Kontrolü.
 */
(() => {
  'use strict';

  // =========================================================================
  // MERKEZİ DURUM (STATE)
  // =========================================================================
  const state = {
    awake: false,
    ws: null,
    wsConnected: false,
    reconnectDelay: 1200,
    reconnectTimer: null,

    localIp: location.hostname || '127.0.0.1',
    remoteUrl: `${location.protocol}//${location.hostname || '127.0.0.1'}:${location.port || 8000}/remote`,
    clients: { hud: 1, remote: 0, watcher: 0 },

    query: 'yapay zeka ve teknoloji',
    news: [],
    activeIndex: 0,
    overlayMode: null, // null | 'news' | 'research' | 'video'

    video: {
      open: false,
      minimized: false,
      url: '/assets/demo.mp4',
      title: 'JARVIS Taktik Veri Akışı',
      isYoutube: false,
    },

    audio: {
      unlocked: false,
      ctx: null,
      analyser: null,
      sourceAttached: false,
      freqData: new Uint8Array(128),
      timeData: new Uint8Array(128),
      isPlayingElement: false,
      isSimulatedSpeaking: false,
      pendingSpeak: null,
      currentLevel: 0,
      lastResearchAnalysis: '',
    },

    core: {
      mode: 'canvas', // 'three' | 'canvas'
      burstBoost: 0,
      dragActive: false,
      lastPointerX: 0,
      lastPointerY: 0,
      userRotX: 0.22,
      userRotY: 0,
      velRotX: 0,
      velRotY: 0,
    },

    stt: {
      supported: false,
      recognition: null,
      listening: false,
      continuousMode: false,
      wakeWindowUntil: 0,
      webSpeechBlocked: false,
      pausedForTts: false,
      suppressNextInterimFlush: false,
      ttsCooldownUntil: 0,
      lastWebSpeechResultAt: 0,
      lastProcessedText: '',
      lastProcessedAt: 0,
      pttActive: false,
      pttStartedAt: 0,
      pttSpeechDetected: false,
      pttConsecutiveVoiceFrames: 0,
      pttLastVoiceAt: 0,
      pttPeak: 0,
      pttChunks: [],
      pttWebSpeechDelivered: false,
      pttFinalizeTimer: null,
      backendSttBusy: false,
    },

    mic: {
      selectedDeviceId: '',
      activeDeviceId: '',
      stream: null,
      ctx: null,
      sourceNode: null,
      processorNode: null,
      zeroGainNode: null,
      sampleRate: 48000,
      liveRms: 0,
      smoothedLevel: 0,
      noiseFloor: 0.0055,
      voiceHoldUntil: 0,
      lastUiUpdateAt: 0,
      permissionDenied: false,
      preRollFrames: [],
      vadSpeaking: false,
      vadVoiceMs: 0,
      vadStartedAt: 0,
      vadLastVoiceAt: 0,
      vadPeak: 0,
      vadChunks: [],
    },

    gesture: {
      active: false,
      loading: false,
      stream: null,
      hands: null,
      rafId: null,
      sendingFrame: false,
      history: [],
      lastSwipeAt: 0,
      cooldownMs: 900,
    },

    guestAlertTimer: null,
    flashToastTimer: null,
  };

  // =========================================================================
  // DOM REFERANSLARI
  // =========================================================================
  const dom = {
    body: document.getElementById('hud-body'),
    bootSweep: document.getElementById('hud-boot-sweep'),
    btnBoot: document.getElementById('btn-boot-jarvis'),
    btnBootLabel: document.getElementById('btn-boot-label'),
    awakeBadge: document.getElementById('system-awake-badge'),
    audioBadge: document.getElementById('audio-engine-badge'),

    clockTime: document.getElementById('hud-clock-time'),
    clockDate: document.getElementById('hud-clock-date'),

    countHud: document.getElementById('count-hud'),
    countRemote: document.getElementById('count-remote'),
    countWatcher: document.getElementById('count-watcher'),
    remoteUrlText: document.getElementById('remote-url-text'),
    btnCopyRemote: document.getElementById('btn-copy-remote-url'),
    copyRemoteStatus: document.getElementById('copy-remote-status'),
    wsPill: document.getElementById('ws-status-pill'),
    wsText: document.getElementById('ws-status-text'),

    // Sol Kanat: Sesli Komut & Telemetri
    insecureOriginBanner: document.getElementById('insecure-origin-banner'),
    btnOpenLocalhost: document.getElementById('btn-open-localhost'),
    btnPttMic: document.getElementById('btn-ptt-mic'),
    pttMicLabel: document.getElementById('ptt-mic-label'),
    btnContinuousMic: document.getElementById('btn-continuous-mic'),
    continuousMicLed: document.getElementById('continuous-mic-led'),
    micDeviceSelect: document.getElementById('mic-device-select'),
    btnMicInit: document.getElementById('btn-mic-init'),
    micLiveVuRow: document.getElementById('mic-live-vu-row'),
    micLiveState: document.getElementById('mic-live-state'),
    micLiveDb: document.getElementById('mic-live-db'),
    micLiveMeterFill: document.getElementById('mic-live-meter-fill'),
    toggleWakeWord: document.getElementById('toggle-wake-word'),
    sttStatusTag: document.getElementById('stt-status-tag'),
    transcriptIntent: document.getElementById('transcript-intent-badge'),
    transcriptText: document.getElementById('live-transcript-text'),
    quickCommandForm: document.getElementById('quick-command-form'),
    quickCommandInput: document.getElementById('quick-command-input'),
    telemetryFps: document.getElementById('telemetry-fps'),
    barReactorPower: document.getElementById('bar-reactor-power'),
    valReactorPower: document.getElementById('val-reactor-power'),
    barAudioLevel: document.getElementById('bar-audio-level'),
    valAudioLevel: document.getElementById('val-audio-level'),
    eventLog: document.getElementById('hud-event-log'),

    // Merkez: 3B Çekirdek & Görselleştirici
    coreContainer: document.getElementById('core-3d-container'),
    coreFallbackCanvas: document.getElementById('core-fallback-canvas'),
    reactorBurstRing: document.getElementById('reactor-burst-ring'),
    reactorEngineTag: document.getElementById('reactor-engine-tag'),
    reactorStateLabel: document.getElementById('reactor-state-label'),
    audioRingCanvas: document.getElementById('audio-ring-canvas'),
    audioBarsCanvas: document.getElementById('audio-bars-canvas'),
    speechText: document.getElementById('jarvis-speech-text'),
    ttsAudio: document.getElementById('tts-audio'),

    // Sağ Kanat: El Hareketi & Seçili Kart
    btnToggleGesture: document.getElementById('btn-toggle-gesture-cam'),
    gestureLed: document.getElementById('gesture-cam-led'),
    gestureBtnText: document.getElementById('gesture-cam-btn-text'),
    gestureStatusPill: document.getElementById('gesture-status-pill'),
    gestureVideo: document.getElementById('gesture-video'),
    gestureCanvas: document.getElementById('gesture-canvas'),
    gesturePlaceholder: document.getElementById('gesture-placeholder'),
    gestureNoticeText: document.getElementById('gesture-notice-text'),
    gestureVelocityBar: document.getElementById('gesture-velocity-bar'),
    btnSimSwipeLeft: document.getElementById('btn-sim-swipe-left'),
    btnSimSwipeRight: document.getElementById('btn-sim-swipe-right'),

    inspectorIndex: document.getElementById('inspector-card-index'),
    inspectorHeadline: document.getElementById('inspector-headline'),
    inspectorMeta: document.getElementById('inspector-meta'),
    btnInspectorSpotlight: document.getElementById('btn-inspector-spotlight'),
    btnInspectorResearch: document.getElementById('btn-inspector-research'),

    // Alt Haber Karuseli
    newsTopicBadge: document.getElementById('news-topic-badge'),
    newsCounter: document.getElementById('news-counter'),
    btnNewsPrev: document.getElementById('btn-news-prev'),
    btnNewsNext: document.getElementById('btn-news-next'),
    newsTrack: document.getElementById('news-cards-track'),

    // Uyarılar & Bildirimler
    guestBanner: document.getElementById('guest-alert-banner'),
    guestLabel: document.getElementById('guest-alert-label'),
    guestConf: document.getElementById('guest-alert-conf'),
    guestMsg: document.getElementById('guest-alert-msg'),
    btnDismissGuest: document.getElementById('btn-dismiss-guest'),
    gestureFlashToast: document.getElementById('gesture-flash-toast'),
    gestureFlashText: document.getElementById('gesture-flash-text'),

    // Modallar & Video Oynatıcı
    spotlightModal: document.getElementById('spotlight-modal'),
    spotlightSource: document.getElementById('spotlight-source'),
    spotlightDate: document.getElementById('spotlight-date'),
    spotlightTitle: document.getElementById('spotlight-title'),
    spotlightSummary: document.getElementById('spotlight-summary'),
    spotlightLinkHost: document.getElementById('spotlight-link-host'),
    btnSpotlightSource: document.getElementById('btn-spotlight-source'),
    btnSpotlightResearch: document.getElementById('btn-spotlight-research'),
    btnSpotlightDismiss: document.getElementById('btn-spotlight-dismiss'),
    btnCloseSpotlight: document.getElementById('btn-close-spotlight'),

    researchModal: document.getElementById('research-modal'),
    researchEngineBadge: document.getElementById('research-engine-badge'),
    researchSource: document.getElementById('research-source'),
    researchPublished: document.getElementById('research-published'),
    researchTitle: document.getElementById('research-title'),
    researchAnalysisText: document.getElementById('research-analysis-text'),
    btnResearchSpeak: document.getElementById('btn-research-speak'),
    btnResearchSourceLink: document.getElementById('btn-research-source-link'),
    btnResearchDone: document.getElementById('btn-research-done'),
    btnCloseResearch: document.getElementById('btn-close-research'),

    videoStage: document.getElementById('video-stage-container'),
    videoTitle: document.getElementById('video-hud-title'),
    btnVideoUnmute: document.getElementById('btn-video-unmute'),
    btnVideoTogglePip: document.getElementById('btn-video-toggle-pip'),
    btnVideoClose: document.getElementById('btn-video-close'),
    html5Video: document.getElementById('hud-html5-video'),
    youtubeIframe: document.getElementById('hud-youtube-iframe'),
  };

  // =========================================================================
  // YARDIMCI FONKSİYONLAR & OLAY GÜNLÜĞÜ
  // =========================================================================
  function logEvent(message) {
    if (!dom.eventLog) return;
    const now = new Date();
    const ts = now.toLocaleTimeString('tr-TR', { hour12: false });
    const li = document.createElement('li');
    li.className = 'event-log-item';

    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = ts;

    li.appendChild(timeSpan);
    li.appendChild(document.createTextNode(message));
    dom.eventLog.prepend(li);

    while (dom.eventLog.children.length > 14) {
      dom.eventLog.removeChild(dom.eventLog.lastChild);
    }
  }

  function normalizeTurkish(str) {
    return (str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i')
      .replace(/ş/g, 's')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .trim();
  }

  function extractHostname(url) {
    if (!url || url === '#') return 'news.google.com';
    try {
      return new URL(url, location.origin).hostname.replace(/^www\./, '');
    } catch {
      return 'news.google.com';
    }
  }

  function extractYouTubeId(url) {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    const patterns = [
      /(?:youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/,
      /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
      /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
      /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    ];
    for (const re of patterns) {
      const m = trimmed.match(re);
      if (m && m[1]) return m[1];
    }
    return null;
  }

  function flashGestureFeedback(text) {
    if (!dom.gestureFlashToast || !dom.gestureFlashText) return;
    dom.gestureFlashText.textContent = text;
    dom.gestureFlashToast.classList.remove('hidden');
    // Animasyonu yeniden tetikle
    dom.gestureFlashToast.style.animation = 'none';
    void dom.gestureFlashToast.offsetWidth;
    dom.gestureFlashToast.style.animation = '';

    if (state.flashToastTimer) clearTimeout(state.flashToastTimer);
    state.flashToastTimer = setTimeout(() => {
      dom.gestureFlashToast.classList.add('hidden');
    }, 680);
  }

  // =========================================================================
  // SİSTEM SAATİ
  // =========================================================================
  function startClock() {
    const update = () => {
      const now = new Date();
      if (dom.clockTime) {
        dom.clockTime.textContent = now.toLocaleTimeString('tr-TR', { hour12: false });
      }
      if (dom.clockDate) {
        dom.clockDate.textContent = now
          .toLocaleDateString('tr-TR', {
            weekday: 'long',
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          })
          .toLocaleUpperCase('tr-TR');
      }
    };
    update();
    setInterval(update, 1000);
  }

  // =========================================================================
  // UYANMA (WAKE_UP) VE REAKTÖR ŞOK DALGASI ANİMASYONU
  // =========================================================================
  function triggerReactorBurst(isAmber = false) {
    state.core.burstBoost = 1.0;
    if (dom.reactorBurstRing) {
      dom.reactorBurstRing.classList.remove('is-bursting', 'is-amber-bursting');
      void dom.reactorBurstRing.offsetWidth;
      dom.reactorBurstRing.classList.add(isAmber ? 'is-amber-bursting' : 'is-bursting');
    }
  }

  function triggerBootSweep() {
    if (!dom.bootSweep) return;
    dom.bootSweep.classList.remove('is-sweeping');
    void dom.bootSweep.offsetWidth;
    dom.bootSweep.classList.add('is-sweeping');
  }

  function setAwakeState(isAwake, animateBurst = true) {
    const changed = state.awake !== isAwake;
    state.awake = isAwake;

    if (isAwake) {
      dom.body.classList.remove('hud-dormant');
      dom.body.classList.add('hud-awake');
      dom.awakeBadge.textContent = 'AKTİF // ÇEVRİMİÇİ';
      dom.awakeBadge.className = 'status-pill status-online';
      dom.reactorStateLabel.textContent = 'ARK REAKTÖRÜ TAM GÜÇTE // KOMUT DİNLENİYOR';
      dom.btnBootLabel.textContent = 'SİSTEM AKTİF // UYANDIR';
      dom.barReactorPower.style.width = '94%';
      dom.valReactorPower.textContent = '%94';

      if (animateBurst || changed) {
        triggerReactorBurst(false);
        triggerBootSweep();
      }
    } else {
      dom.body.classList.add('hud-dormant');
      dom.body.classList.remove('hud-awake');
      dom.awakeBadge.textContent = 'BEKLEME MODU';
      dom.awakeBadge.className = 'status-pill status-standby';
      dom.reactorStateLabel.textContent = 'BEKLEME DURUMU — UYANDIRMAK İÇİN TETİKLEYİN';
      dom.barReactorPower.style.width = '38%';
      dom.valReactorPower.textContent = '%38';
    }
  }

  // =========================================================================
  // WEB AUDIO API & TTS SES SENTEZİ (SPEAK EVENT + AUTOPLAY UNLOCK)
  // =========================================================================
  async function unlockAudioEngine() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !state.audio.ctx) {
        state.audio.ctx = new AudioCtx();
        state.audio.analyser = state.audio.ctx.createAnalyser();
        state.audio.analyser.fftSize = 256;
        state.audio.analyser.smoothingTimeConstant = 0.78;
        state.audio.freqData = new Uint8Array(state.audio.analyser.frequencyBinCount);
        state.audio.timeData = new Uint8Array(state.audio.analyser.frequencyBinCount);
      }

      if (state.audio.ctx && state.audio.ctx.state === 'suspended') {
        await state.audio.ctx.resume();
      }

      if (state.audio.ctx && state.audio.ctx.state === 'running') {
        if (!state.audio.sourceAttached && dom.ttsAudio) {
          try {
            const mediaSource = state.audio.ctx.createMediaElementSource(dom.ttsAudio);
            mediaSource.connect(state.audio.analyser);
            state.audio.analyser.connect(state.audio.ctx.destination);
            state.audio.sourceAttached = true;
          } catch {
            // MediaElementSource zaten bağlıysa güvenli şekilde devam et
          }
        }
        state.audio.unlocked = true;
        if (dom.audioBadge) {
          dom.audioBadge.textContent = 'SES: AKTİF';
        }
      }
    } catch {
      // Tarayıcı kısıtlaması durumunda sessizce devam et
    }

    if (state.audio.pendingSpeak) {
      const pending = state.audio.pendingSpeak;
      state.audio.pendingSpeak = null;
      handleSpeakPayload(pending);
    }
  }

  function speakWithBrowserSynthesis(text) {
    if (!text) return;
    if (!('speechSynthesis' in window)) {
      // SpeechSynthesis yoksa bile görsel dalga simülasyonunu kısa süre çalıştır
      state.audio.isSimulatedSpeaking = true;
      notifyTtsStarted();
      setTimeout(() => {
        state.audio.isSimulatedSpeaking = false;
        notifyTtsEnded();
      }, Math.min(5500, Math.max(1600, text.length * 60)));
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'tr-TR';
      utter.rate = 1.03;
      utter.pitch = 0.96;

      const voices = window.speechSynthesis.getVoices();
      const trVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('tr'));
      if (trVoice) utter.voice = trVoice;

      state.audio.isSimulatedSpeaking = true;
      notifyTtsStarted();
      const safetyTimer = setTimeout(() => {
        state.audio.isSimulatedSpeaking = false;
        notifyTtsEnded();
      }, Math.min(12000, Math.max(2200, text.length * 75)));

      utter.onend = () => {
        clearTimeout(safetyTimer);
        state.audio.isSimulatedSpeaking = false;
        notifyTtsEnded();
      };
      utter.onerror = () => {
        clearTimeout(safetyTimer);
        state.audio.isSimulatedSpeaking = false;
        notifyTtsEnded();
      };

      window.speechSynthesis.speak(utter);
    } catch {
      state.audio.isSimulatedSpeaking = false;
      notifyTtsEnded();
    }
  }

  async function handleSpeakPayload(p) {
    const text = (p && p.text) ? String(p.text).trim() : '';
    const audioUrl = (p && p.audio_url) ? String(p.audio_url).trim() : '';

    if (text && dom.speechText) {
      dom.speechText.textContent = text;
    }

    if (audioUrl && dom.ttsAudio) {
      // AudioContext açık değilse bağlamayı dene
      if (state.audio.ctx && state.audio.ctx.state === 'suspended') {
        try {
          await state.audio.ctx.resume();
        } catch {
          // Kullanıcı henüz tıklamadıysa aşağıda yakalanır
        }
      }

      try {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        state.audio.isSimulatedSpeaking = false;
        notifyTtsStarted();
        dom.ttsAudio.pause();
        dom.ttsAudio.src = audioUrl;
        dom.ttsAudio.currentTime = 0;

        await dom.ttsAudio.play();
        state.audio.isPlayingElement = true;
        // Eğer AudioContext henüz bağlanmamışsa (autoplay kısmi izni) simüle dalga göster
        if (!state.audio.sourceAttached) {
          state.audio.isSimulatedSpeaking = true;
        }
        return;
      } catch (err) {
        state.audio.isPlayingElement = false;
        if (err && err.name === 'NotAllowedError' && !state.audio.unlocked) {
          state.audio.pendingSpeak = { text, audio_url: audioUrl };
          logEvent('Ses otomatik oynatma kilidi: Başlat butonuna tıklayın.');
          speakWithBrowserSynthesis(text);
          return;
        }
        // MP3 yüklenemezse tarayıcı TTS'e düş
        speakWithBrowserSynthesis(text);
        return;
      }
    }

    if (text) {
      speakWithBrowserSynthesis(text);
    }
  }

  function setupAudioElementListeners() {
    if (!dom.ttsAudio) return;
    dom.ttsAudio.addEventListener('play', () => {
      state.audio.isPlayingElement = true;
      notifyTtsStarted();
    });
    dom.ttsAudio.addEventListener('ended', () => {
      state.audio.isPlayingElement = false;
      state.audio.isSimulatedSpeaking = false;
      notifyTtsEnded();
    });
    dom.ttsAudio.addEventListener('pause', () => {
      state.audio.isPlayingElement = false;
      state.audio.isSimulatedSpeaking = false;
      notifyTtsEnded();
    });
    dom.ttsAudio.addEventListener('error', () => {
      state.audio.isPlayingElement = false;
      state.audio.isSimulatedSpeaking = false;
      notifyTtsEnded();
    });
  }

  // =========================================================================
  // CANLI SES SPEKTRUMU VE OSİLOSKOP GÖRSELLEŞTİRİCİSİ (60 FPS)
  // =========================================================================
  function renderAudioVisualizers(nowMs) {
    const ringCanvas = dom.audioRingCanvas;
    const barsCanvas = dom.audioBarsCanvas;
    if (!ringCanvas || !barsCanvas) return;

    const rCtx = ringCanvas.getContext('2d');
    const bCtx = barsCanvas.getContext('2d');
    const t = nowMs * 0.001;

    const bins = 64;
    const values = new Float32Array(bins);
    let avgEnergy = 0;

    if (state.audio.sourceAttached && state.audio.analyser && state.audio.isPlayingElement) {
      state.audio.analyser.getByteFrequencyData(state.audio.freqData);
      for (let i = 0; i < bins; i++) {
        const v = (state.audio.freqData[i] || 0) / 255;
        values[i] = v;
        avgEnergy += v;
      }
      avgEnergy /= bins;
    } else if (state.audio.isSimulatedSpeaking || state.audio.isPlayingElement) {
      // Gerçekçi konuşma kadansı harmonik zarfı
      const cadence = Math.max(0, Math.sin(t * 9.5) * 0.55 + Math.sin(t * 4.3) * 0.35 + 0.35);
      for (let i = 0; i < bins; i++) {
        const wave =
          Math.abs(Math.sin(t * 11 + i * 0.32)) * 0.55 +
          Math.abs(Math.cos(t * 17 - i * 0.19)) * 0.35;
        const envelope = Math.exp(-Math.pow((i - 16) / 24, 2));
        const v = Math.min(1, wave * cadence * (0.35 + 0.75 * envelope));
        values[i] = v;
        avgEnergy += v;
      }
      avgEnergy /= bins;
    } else {
      // Sakin bekleme / rölanti nefes alma dalgası
      const idleAmp = state.awake ? 0.06 : 0.025;
      for (let i = 0; i < bins; i++) {
        values[i] = idleAmp * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 0.25));
        avgEnergy += values[i];
      }
      avgEnergy /= bins;
    }

    state.audio.currentLevel = state.audio.currentLevel * 0.8 + avgEnergy * 0.2;

    // Telemetri ses çubuğunu güncelle
    const pct = Math.min(100, Math.round(state.audio.currentLevel * 145));
    if (dom.barAudioLevel && dom.valAudioLevel) {
      dom.barAudioLevel.style.width = `${Math.max(3, pct)}%`;
      const db = pct > 5 ? `-${Math.max(1, Math.round((100 - pct) * 0.42))} dB` : '0 dB';
      dom.valAudioLevel.textContent = db;
    }

    // 1. Dairesel Reaktör Ses Halkası Çizimi
    const rw = ringCanvas.width;
    const rh = ringCanvas.height;
    const cx = rw / 2;
    const cy = rh / 2;
    const baseRadius = 178;

    rCtx.clearRect(0, 0, rw, rh);

    rCtx.save();
    rCtx.beginPath();
    const totalPoints = 96;
    for (let i = 0; i <= totalPoints; i++) {
      const idx = i % totalPoints;
      const angle = (idx / totalPoints) * Math.PI * 2 - Math.PI / 2;
      const mirrorBin = idx < totalPoints / 2 ? idx : totalPoints - idx;
      const amp = values[mirrorBin % bins] || 0;
      const r = baseRadius + amp * 46;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) rCtx.moveTo(x, y);
      else rCtx.lineTo(x, y);
    }
    rCtx.closePath();
    rCtx.strokeStyle = avgEnergy > 0.08 ? 'rgba(0, 229, 255, 0.92)' : 'rgba(56, 189, 248, 0.35)';
    rCtx.lineWidth = avgEnergy > 0.08 ? 2.2 : 1.3;
    rCtx.shadowColor = '#00e5ff';
    rCtx.shadowBlur = avgEnergy > 0.08 ? 16 : 4;
    rCtx.stroke();

    // Radyal frekans çubukları
    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const amp = values[i % bins] || 0;
      if (amp < 0.04) continue;
      const r1 = baseRadius - 10;
      const r2 = r1 - amp * 26;
      rCtx.beginPath();
      rCtx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
      rCtx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
      rCtx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
      rCtx.lineWidth = 2;
      rCtx.stroke();
    }
    rCtx.restore();

    // 2. Yatay Simetrik Spektrum Çubukları
    const bw = barsCanvas.width;
    const bh = barsCanvas.height;
    bCtx.clearRect(0, 0, bw, bh);

    const barCount = 44;
    const gap = 4;
    const barW = (bw - gap * (barCount - 1)) / barCount;
    const midY = bh / 2;

    for (let i = 0; i < barCount; i++) {
      const distFromCenter = Math.abs(i - (barCount - 1) / 2);
      const binIdx = Math.min(bins - 1, Math.floor(distFromCenter * 1.6));
      const amp = values[binIdx] || 0;
      const barH = Math.max(3, amp * (bh - 6));
      const x = i * (barW + gap);

      bCtx.fillStyle = amp > 0.35 ? '#00e5ff' : 'rgba(56, 189, 248, 0.65)';
      bCtx.fillRect(x, midY - barH / 2, barW, barH);
    }
  }

  // =========================================================================
  // 3B HOLOGRAFİK ARK REAKTÖRÜ (THREE.JS + OTOMATİK SAF CANVAS 3B FALLBACK)
  // =========================================================================
  let threeRenderer = null;
  let threeScene = null;
  let threeCamera = null;
  let threeOuterMesh = null;
  let threeInnerMesh = null;
  let threeNucleus = null;
  let threeRingA = null;
  let threeRingB = null;
  let threeParticles = null;

  // Saf Canvas 3B Geometri Verileri (Offline / WebGL Fallback için her zaman hazır)
  const fallback3D = {
    vertices: [],
    edges: [],
    particles: [],
  };

  function buildFallback3DGeometry() {
    // İkosahedron (20 yüzlü jeodezik çekirdek) köşe noktaları
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawVerts = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
    ];
    fallback3D.vertices = rawVerts.map(([x, y, z]) => {
      const len = Math.hypot(x, y, z);
      return { x: x / len, y: y / len, z: z / len };
    });

    fallback3D.edges = [];
    for (let i = 0; i < fallback3D.vertices.length; i++) {
      for (let j = i + 1; j < fallback3D.vertices.length; j++) {
        const a = fallback3D.vertices[i];
        const b = fallback3D.vertices[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        if (d < 1.15) {
          fallback3D.edges.push([i, j]);
        }
      }
    }

    // Fibonacci Küresi Parçacık Bulutu (130 nokta)
    fallback3D.particles = [];
    const count = 130;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      const rScale = 1.24 + (i % 3) * 0.08;
      fallback3D.particles.push({
        x: Math.cos(theta) * radius * rScale,
        y: y * rScale,
        z: Math.sin(theta) * radius * rScale,
      });
    }
  }

  function init3DCore() {
    buildFallback3DGeometry();
    setupCorePointerDrag();

    if (window.THREE && dom.coreContainer) {
      try {
        const THREE = window.THREE;
        threeRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        threeRenderer.setSize(320, 320);

        threeScene = new THREE.Scene();
        threeCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
        threeCamera.position.z = 4.2;

        // 1. Dış Jeodezik Tel Kafes Küre
        const outerGeo = new THREE.IcosahedronGeometry(1.18, 2);
        const outerMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          wireframe: true,
          transparent: true,
          opacity: 0.42,
        });
        threeOuterMesh = new THREE.Mesh(outerGeo, outerMat);
        threeScene.add(threeOuterMesh);

        // 2. İç Ters Dönen Çekirdek Kafes
        const innerGeo = new THREE.IcosahedronGeometry(0.76, 1);
        const innerMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          wireframe: true,
          transparent: true,
          opacity: 0.68,
        });
        threeInnerMesh = new THREE.Mesh(innerGeo, innerMat);
        threeScene.add(threeInnerMesh);

        // 3. Merkez Enerji Çekirdeği
        const nucGeo = new THREE.OctahedronGeometry(0.34, 1);
        const nucMat = new THREE.MeshBasicMaterial({
          color: 0xe0faff,
          wireframe: false,
          transparent: true,
          opacity: 0.85,
        });
        threeNucleus = new THREE.Mesh(nucGeo, nucMat);
        threeScene.add(threeNucleus);

        // 4. Jiroskopik Yörünge Halkaları
        const ringGeoA = new THREE.TorusGeometry(1.44, 0.014, 8, 72);
        const ringMatA = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.72,
        });
        threeRingA = new THREE.Mesh(ringGeoA, ringMatA);
        threeRingA.rotation.x = Math.PI / 2.6;
        threeScene.add(threeRingA);

        const ringGeoB = new THREE.TorusGeometry(1.56, 0.011, 8, 72);
        const ringMatB = new THREE.MeshBasicMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.52,
        });
        threeRingB = new THREE.Mesh(ringGeoB, ringMatB);
        threeRingB.rotation.y = Math.PI / 3;
        threeScene.add(threeRingB);

        // 5. 3B Parçacık Yörüngesi
        const pCount = 240;
        const positions = new Float32Array(pCount * 3);
        for (let i = 0; i < pCount; i++) {
          const u = Math.random();
          const v = Math.random();
          const theta = 2 * Math.PI * u;
          const phi = Math.acos(2 * v - 1);
          const r = 1.32 + Math.random() * 0.38;
          positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
          positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
          positions[i * 3 + 2] = r * Math.cos(phi);
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const pMat = new THREE.PointsMaterial({
          color: 0x00e5ff,
          size: 0.036,
          transparent: true,
          opacity: 0.85,
        });
        threeParticles = new THREE.Points(pGeo, pMat);
        threeScene.add(threeParticles);

        if (dom.coreFallbackCanvas) {
          dom.coreFallbackCanvas.classList.add('hidden');
        }
        dom.coreContainer.appendChild(threeRenderer.domElement);
        state.core.mode = 'three';
        if (dom.reactorEngineTag) {
          dom.reactorEngineTag.textContent = 'ARK REAKTÖRÜ // THREE.JS WEBGL 3B';
        }
        if (dom.telemetryFps) {
          dom.telemetryFps.textContent = '60 FPS // WEBGL 3B';
        }
        return;
      } catch {
        threeRenderer = null;
      }
    }

    // Fallback: Saf HTML5 Canvas 3B Perspektif Motoru
    state.core.mode = 'canvas';
    if (dom.coreFallbackCanvas) {
      dom.coreFallbackCanvas.classList.remove('hidden');
    }
    if (dom.reactorEngineTag) {
      dom.reactorEngineTag.textContent = 'ARK REAKTÖRÜ // CANVAS 3B HOLOGRAM';
    }
    if (dom.telemetryFps) {
      dom.telemetryFps.textContent = '60 FPS // CANVAS 3B';
    }
  }

  function setupCorePointerDrag() {
    const el = dom.coreContainer;
    if (!el) return;

    el.addEventListener('pointerdown', (e) => {
      state.core.dragActive = true;
      state.core.lastPointerX = e.clientX;
      state.core.lastPointerY = e.clientY;
      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      if (!state.core.dragActive) return;
      const dx = e.clientX - state.core.lastPointerX;
      const dy = e.clientY - state.core.lastPointerY;
      state.core.lastPointerX = e.clientX;
      state.core.lastPointerY = e.clientY;
      state.core.velRotY = dx * 0.008;
      state.core.velRotX = dy * 0.008;
      state.core.userRotY += state.core.velRotY;
      state.core.userRotX += state.core.velRotX;
    });

    const endDrag = () => {
      state.core.dragActive = false;
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  }

  function rotate3DPoint(pt, rx, ry, rz) {
    // Y ekseni
    let x1 = pt.x * Math.cos(ry) + pt.z * Math.sin(ry);
    let y1 = pt.y;
    let z1 = -pt.x * Math.sin(ry) + pt.z * Math.cos(ry);
    // X ekseni
    let x2 = x1;
    let y2 = y1 * Math.cos(rx) - z1 * Math.sin(rx);
    let z2 = y1 * Math.sin(rx) + z1 * Math.cos(rx);
    // Z ekseni
    return {
      x: x2 * Math.cos(rz) - y2 * Math.sin(rz),
      y: x2 * Math.sin(rz) + y2 * Math.cos(rz),
      z: z2,
    };
  }

  function renderFallbackCanvas3D(nowMs) {
    const canvas = dom.coreFallbackCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);

    const speedMult = (state.awake ? 1.45 : 0.7) + state.core.burstBoost * 3.2;
    const t = nowMs * 0.001 * speedMult;
    const pulse = 1 + state.audio.currentLevel * 0.28 + state.core.burstBoost * 0.18;
    const scale = 96 * pulse;
    const fov = 3.6;

    const rx = state.core.userRotX + t * 0.42;
    const ry = state.core.userRotY + t * 0.68;
    const rz = t * 0.22;

    // Merkez enerji parıltısı
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 82 * pulse);
    grad.addColorStop(0, 'rgba(224, 250, 255, 0.92)');
    grad.addColorStop(0.28, 'rgba(0, 229, 255, 0.42)');
    grad.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 82 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Dış İkosahedron Tel Kafes Projeksiyonu
    const projected = fallback3D.vertices.map((v) => {
      const r = rotate3DPoint(v, rx, ry, rz);
      const perspective = fov / (fov + r.z);
      return {
        x: cx + r.x * scale * perspective,
        y: cy + r.y * scale * perspective,
        z: r.z,
      };
    });

    ctx.lineWidth = 1.35;
    for (const [i, j] of fallback3D.edges) {
      const a = projected[i];
      const b = projected[j];
      const depthAlpha = Math.max(0.16, Math.min(0.88, 0.54 - ((a.z + b.z) * 0.5) * 0.28));
      ctx.strokeStyle = `rgba(0, 229, 255, ${depthAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // İç Ters Dönen Çekirdek Kafesi
    const innerScale = scale * 0.62;
    const innerProj = fallback3D.vertices.map((v) => {
      const r = rotate3DPoint(v, -rx * 1.25, -ry * 1.15, -rz);
      const perspective = fov / (fov + r.z);
      return {
        x: cx + r.x * innerScale * perspective,
        y: cy + r.y * innerScale * perspective,
      };
    });

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
    ctx.lineWidth = 1;
    for (const [i, j] of fallback3D.edges) {
      ctx.beginPath();
      ctx.moveTo(innerProj[i].x, innerProj[i].y);
      ctx.lineTo(innerProj[j].x, innerProj[j].y);
      ctx.stroke();
    }

    // 3B Fibonacci Küre Parçacıkları
    for (const pt of fallback3D.particles) {
      const r = rotate3DPoint(pt, rx * 0.65, -ry * 0.8, rz * 0.5);
      const perspective = fov / (fov + r.z);
      const px = cx + r.x * scale * perspective;
      const py = cy + r.y * scale * perspective;
      const size = Math.max(1.1, 2.3 * perspective);
      const alpha = Math.max(0.18, Math.min(0.95, 0.62 - r.z * 0.3));
      ctx.fillStyle = `rgba(0, 229, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function startMainAnimationLoop() {
    const tick = (nowMs) => {
      // Sürükleme ataleti sönümleme
      if (!state.core.dragActive) {
        state.core.velRotX *= 0.93;
        state.core.velRotY *= 0.93;
        state.core.userRotX += state.core.velRotX;
        state.core.userRotY += state.core.velRotY;
      }
      state.core.burstBoost *= 0.94;
      if (state.core.burstBoost < 0.002) state.core.burstBoost = 0;

      renderAudioVisualizers(nowMs);

      if (state.core.mode === 'three' && threeRenderer && threeScene && threeCamera) {
        const baseSpin = (state.awake ? 0.009 : 0.004) + state.core.burstBoost * 0.055;
        const audioScale = 1 + state.audio.currentLevel * 0.32 + state.core.burstBoost * 0.2;

        threeOuterMesh.rotation.y += baseSpin + state.core.velRotY;
        threeOuterMesh.rotation.x += baseSpin * 0.55 + state.core.velRotX;
        threeOuterMesh.scale.setScalar(audioScale);

        threeInnerMesh.rotation.y -= baseSpin * 1.45;
        threeInnerMesh.rotation.z += baseSpin * 0.9;
        threeInnerMesh.scale.setScalar(1 + state.audio.currentLevel * 0.44);

        const nucScale = 1 + state.audio.currentLevel * 0.7 + Math.sin(nowMs * 0.005) * 0.08;
        threeNucleus.scale.setScalar(nucScale);
        threeNucleus.rotation.y += baseSpin * 2.1;

        threeRingA.rotation.z += baseSpin * 1.2;
        threeRingA.rotation.y += baseSpin * 0.5;
        threeRingB.rotation.x -= baseSpin * 1.1;
        threeRingB.rotation.z += baseSpin * 0.7;

        threeParticles.rotation.y -= baseSpin * 0.45;
        threeParticles.rotation.x += baseSpin * 0.2;

        threeRenderer.render(threeScene, threeCamera);
      } else {
        renderFallbackCanvas3D(nowMs);
      }

      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // =========================================================================
  // HABER KARTLARI KARUSELİ & SPOTLIGHT / RESEARCH MODALLARI
  // =========================================================================
  function getActiveNewsItem() {
    if (!Array.isArray(state.news) || state.news.length === 0) return null;
    const safeIdx = ((state.activeIndex % state.news.length) + state.news.length) % state.news.length;
    return state.news[safeIdx] || null;
  }

  function renderNewsCarousel() {
    const items = Array.isArray(state.news) ? state.news : [];
    if (dom.newsTopicBadge) {
      dom.newsTopicBadge.textContent = (state.query || 'GÜNDEM TEKNOLOJİ').toLocaleUpperCase('tr-TR');
    }

    if (items.length === 0) {
      if (dom.newsCounter) dom.newsCounter.textContent = '00 / 00';
      if (dom.newsTrack) {
        dom.newsTrack.innerHTML =
          '<div class="news-card"><div class="news-card-title">İstihbarat akışı bekleniyor...</div></div>';
      }
      return;
    }

    state.activeIndex = ((state.activeIndex % items.length) + items.length) % items.length;

    const currentStr = String(state.activeIndex + 1).padStart(2, '0');
    const totalStr = String(items.length).padStart(2, '0');
    if (dom.newsCounter) {
      dom.newsCounter.textContent = `${currentStr} / ${totalStr}`;
    }

    if (dom.newsTrack) {
      dom.newsTrack.innerHTML = '';
      items.forEach((item, idx) => {
        const card = document.createElement('article');
        card.className = `news-card${idx === state.activeIndex ? ' is-active' : ''}`;
        card.setAttribute('role', 'option');
        card.setAttribute('aria-selected', idx === state.activeIndex ? 'true' : 'false');
        card.dataset.index = String(idx);

        const topRow = document.createElement('div');
        topRow.className = 'news-card-top';

        const sourceSpan = document.createElement('span');
        sourceSpan.className = 'news-card-source';
        sourceSpan.textContent = item.source || 'GOOGLE NEWS';

        const indexSpan = document.createElement('span');
        indexSpan.className = 'news-card-index';
        indexSpan.textContent = `#${String(idx + 1).padStart(2, '0')}`;

        topRow.appendChild(sourceSpan);
        topRow.appendChild(indexSpan);

        const titleEl = document.createElement('h3');
        titleEl.className = 'news-card-title';
        titleEl.textContent = item.title || 'Başlıksız İstihbarat Kaydı';

        const footerRow = document.createElement('div');
        footerRow.className = 'news-card-footer';

        const dateSpan = document.createElement('span');
        dateSpan.className = 'news-card-date';
        dateSpan.textContent = item.published || 'Canlı Akış';

        const btnsWrap = document.createElement('div');
        btnsWrap.className = 'news-card-btns';

        const btnFocus = document.createElement('button');
        btnFocus.type = 'button';
        btnFocus.className = 'card-mini-btn';
        btnFocus.textContent = 'YANSIT';
        btnFocus.addEventListener('click', (ev) => {
          ev.stopPropagation();
          sendWS('SHOW_ON_HUD', { item_type: 'news', index: idx, item });
          openSpotlightModal(item, idx);
        });

        const btnAnalyze = document.createElement('button');
        btnAnalyze.type = 'button';
        btnAnalyze.className = 'card-mini-btn';
        btnAnalyze.textContent = 'ARAŞTIR';
        btnAnalyze.addEventListener('click', (ev) => {
          ev.stopPropagation();
          state.activeIndex = idx;
          updateActiveCardSelection();
          sendWS('RESEARCH_DETAIL', { index: idx, item });
        });

        btnsWrap.appendChild(btnFocus);
        btnsWrap.appendChild(btnAnalyze);

        footerRow.appendChild(dateSpan);
        footerRow.appendChild(btnsWrap);

        card.appendChild(topRow);
        card.appendChild(titleEl);
        card.appendChild(footerRow);

        card.addEventListener('click', () => {
          if (state.activeIndex === idx) {
            sendWS('SHOW_ON_HUD', { item_type: 'news', index: idx, item });
            openSpotlightModal(item, idx);
          } else {
            sendWS('NAVIGATE_CARD', { index: idx });
            state.activeIndex = idx;
            updateActiveCardSelection();
          }
        });

        dom.newsTrack.appendChild(card);
      });
    }

    updateActiveCardSelection();
  }

  function updateActiveCardSelection() {
    const items = Array.isArray(state.news) ? state.news : [];
    if (items.length === 0) return;

    state.activeIndex = ((state.activeIndex % items.length) + items.length) % items.length;
    const currentStr = String(state.activeIndex + 1).padStart(2, '0');
    const totalStr = String(items.length).padStart(2, '0');
    if (dom.newsCounter) {
      dom.newsCounter.textContent = `${currentStr} / ${totalStr}`;
    }

    if (dom.newsTrack) {
      const cards = dom.newsTrack.querySelectorAll('.news-card');
      cards.forEach((el, idx) => {
        const isActive = idx === state.activeIndex;
        el.classList.toggle('is-active', isActive);
        el.setAttribute('aria-selected', isActive ? 'true' : 'false');
        if (isActive) {
          el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
      });
    }

    const activeItem = getActiveNewsItem();
    if (activeItem) {
      if (dom.inspectorIndex) dom.inspectorIndex.textContent = `#${currentStr}`;
      if (dom.inspectorHeadline) dom.inspectorHeadline.textContent = activeItem.title || '';
      if (dom.inspectorMeta) {
        dom.inspectorMeta.textContent = `${activeItem.source || 'KAYNAK'} • ${activeItem.published || 'GÜNCEL'}`;
      }
      // Eğer Spotlight modal zaten açıksa yeni karta senkronize güncelle
      if (state.overlayMode === 'news' && dom.spotlightModal && !dom.spotlightModal.classList.contains('hidden')) {
        populateSpotlightFields(activeItem);
      }
    }
  }

  function populateSpotlightFields(item) {
    if (!item) return;
    if (dom.spotlightSource) dom.spotlightSource.textContent = item.source || 'HABER KAYNAĞI';
    if (dom.spotlightDate) dom.spotlightDate.textContent = item.published || '';
    if (dom.spotlightTitle) dom.spotlightTitle.textContent = item.title || '';
    if (dom.spotlightSummary) {
      dom.spotlightSummary.textContent =
        item.summary || 'Detaylı özet ve analiz için "Detaylı Araştır" komutunu kullanabilirsiniz.';
    }
    const link = item.link || item.url || '#';
    if (dom.btnSpotlightSource) dom.btnSpotlightSource.href = link;
    if (dom.spotlightLinkHost) dom.spotlightLinkHost.textContent = extractHostname(link);
  }

  function openSpotlightModal(item, index) {
    if (!item) return;
    if (typeof index === 'number' && state.news.length > 0) {
      state.activeIndex = ((index % state.news.length) + state.news.length) % state.news.length;
      updateActiveCardSelection();
    }

    if (dom.researchModal) dom.researchModal.classList.add('hidden');
    // Tam ekran video varsa kapat veya PiP'de değilse gizle
    if (state.video.open && !state.video.minimized) {
      minimizeVideoPlayer();
    }

    populateSpotlightFields(item);
    state.overlayMode = 'news';

    if (dom.spotlightModal) {
      dom.spotlightModal.classList.remove('hidden');
    }
    triggerReactorBurst(false);
  }

  function openResearchModal(payload) {
    const idx = typeof payload.index === 'number' ? payload.index : state.activeIndex;
    const item = payload.item || state.news[idx] || getActiveNewsItem() || {};
    const analysis = payload.analysis || item.summary || 'İstihbarat özeti hazırlandı.';
    const usedLlm = Boolean(payload.used_llm);

    state.audio.lastResearchAnalysis = analysis;

    if (dom.spotlightModal) dom.spotlightModal.classList.add('hidden');
    if (state.video.open && !state.video.minimized) {
      minimizeVideoPlayer();
    }

    if (dom.researchEngineBadge) {
      if (usedLlm) {
        dom.researchEngineBadge.textContent = 'OLLAMA YEREL LLM';
        dom.researchEngineBadge.className = 'llm-engine-badge llm-badge-ollama';
      } else {
        dom.researchEngineBadge.textContent = 'RSS HIZLI ÖZET';
        dom.researchEngineBadge.className = 'llm-engine-badge llm-badge-rss';
      }
    }

    if (dom.researchSource) dom.researchSource.textContent = item.source || 'İSTİHBARAT KAYNAĞI';
    if (dom.researchPublished) dom.researchPublished.textContent = item.published || 'GÜNCEL';
    if (dom.researchTitle) dom.researchTitle.textContent = item.title || 'Haber Analizi';
    if (dom.researchAnalysisText) dom.researchAnalysisText.textContent = analysis;

    const link = item.link || item.url || '#';
    if (dom.btnResearchSourceLink) dom.btnResearchSourceLink.href = link;

    state.overlayMode = 'research';
    if (dom.researchModal) {
      dom.researchModal.classList.remove('hidden');
    }
  }

  // =========================================================================
  // HOLOGRAFİK VİDEO OYNATICI (HTML5 VIDEO + YOUTUBE EMBED + PIP KÜÇÜLTME)
  // =========================================================================
  async function openVideoPlayer(opts = {}) {
    const url = opts.url || state.video.url || '/assets/demo.mp4';
    const title = opts.title || 'JARVIS Taktik Veri Akışı';
    const startMinimized = Boolean(opts.minimized);
    const ytId = extractYouTubeId(url);

    // Modalları kapat ki merkez sahne temiz olsun
    if (!startMinimized) {
      if (dom.spotlightModal) dom.spotlightModal.classList.add('hidden');
      if (dom.researchModal) dom.researchModal.classList.add('hidden');
    }

    const sameMedia = state.video.open && state.video.url === url;

    state.video.open = true;
    state.video.minimized = startMinimized;
    state.video.url = url;
    state.video.title = title;
    state.video.isYoutube = Boolean(ytId);
    state.overlayMode = 'video';

    if (dom.videoTitle) dom.videoTitle.textContent = title;
    if (dom.videoStage) {
      dom.videoStage.classList.remove('hidden');
      dom.videoStage.classList.toggle('mode-fullscreen', !startMinimized);
      dom.videoStage.classList.toggle('mode-pip', startMinimized);
    }
    if (dom.btnVideoTogglePip) {
      dom.btnVideoTogglePip.textContent = startMinimized ? '🗖 TAM SAHNE' : '🗕 KÜÇÜLT (PiP)';
    }

    if (sameMedia) {
      if (!state.video.isYoutube && dom.html5Video && dom.html5Video.paused) {
        dom.html5Video.play().catch(() => {});
      }
      return;
    }

    if (ytId) {
      if (dom.html5Video) {
        dom.html5Video.pause();
        dom.html5Video.removeAttribute('src');
        dom.html5Video.classList.add('hidden');
      }
      if (dom.btnVideoUnmute) dom.btnVideoUnmute.classList.add('hidden');
      if (dom.youtubeIframe) {
        dom.youtubeIframe.classList.remove('hidden');
        dom.youtubeIframe.src = `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1`;
      }
    } else {
      if (dom.youtubeIframe) {
        dom.youtubeIframe.src = 'about:blank';
        dom.youtubeIframe.classList.add('hidden');
      }
      if (dom.html5Video) {
        dom.html5Video.classList.remove('hidden');
        dom.html5Video.src = url;
        dom.html5Video.muted = false;
        try {
          await dom.html5Video.play();
          if (dom.btnVideoUnmute) dom.btnVideoUnmute.classList.add('hidden');
        } catch {
          // Tarayıcı sesli otomatik oynatmayı engellerse sessiz başlat ve "Sesi Aç" butonu sun
          dom.html5Video.muted = true;
          if (dom.btnVideoUnmute) dom.btnVideoUnmute.classList.remove('hidden');
          dom.html5Video.play().catch(() => {});
        }
      }
    }
  }

  function minimizeVideoPlayer() {
    if (!state.video.open) {
      openVideoPlayer({
        url: state.video.url || '/assets/demo.mp4',
        title: state.video.title || 'JARVIS Taktik Veri Akışı',
        minimized: true,
      });
      return;
    }
    state.video.minimized = true;
    if (dom.videoStage) {
      dom.videoStage.classList.remove('mode-fullscreen');
      dom.videoStage.classList.add('mode-pip');
    }
    if (dom.btnVideoTogglePip) {
      dom.btnVideoTogglePip.textContent = '🗖 TAM SAHNE';
    }
  }

  function restoreVideoFullscreen() {
    if (!state.video.open) return;
    state.video.minimized = false;
    if (dom.spotlightModal) dom.spotlightModal.classList.add('hidden');
    if (dom.researchModal) dom.researchModal.classList.add('hidden');
    if (dom.videoStage) {
      dom.videoStage.classList.remove('mode-pip');
      dom.videoStage.classList.add('mode-fullscreen');
    }
    if (dom.btnVideoTogglePip) {
      dom.btnVideoTogglePip.textContent = '🗕 KÜÇÜLT (PiP)';
    }
  }

  function closeVideoPlayer() {
    state.video.open = false;
    state.video.minimized = false;
    if (dom.html5Video) {
      dom.html5Video.pause();
      dom.html5Video.removeAttribute('src');
      dom.html5Video.load();
    }
    if (dom.youtubeIframe) {
      dom.youtubeIframe.src = 'about:blank';
    }
    if (dom.btnVideoUnmute) dom.btnVideoUnmute.classList.add('hidden');
    if (dom.videoStage) {
      dom.videoStage.classList.add('hidden');
      dom.videoStage.classList.remove('mode-pip');
      dom.videoStage.classList.add('mode-fullscreen');
    }
  }

  function closeAllOverlays() {
    if (dom.spotlightModal) dom.spotlightModal.classList.add('hidden');
    if (dom.researchModal) dom.researchModal.classList.add('hidden');
    closeVideoPlayer();
    state.overlayMode = null;
  }

  // =========================================================================
  // MİSAFİR / KEDİ ALGILAMA ÇEVRE UYARISI (GUEST_DETECTED)
  // =========================================================================
  function showGuestDetectedAlert(payload) {
    const rawLabel = String(payload.label || 'guest').toLowerCase();
    const labelMap = {
      cat: 'Kedi Algılandı',
      person: 'Kişi Algılandı',
      dog: 'Köpek Algılandı',
    };
    const displayLabel = labelMap[rawLabel] || `${payload.label || 'Misafir'} Algılandı`;

    const rawConf = typeof payload.confidence === 'number' ? payload.confidence : 0.9;
    const pct = rawConf <= 1 ? Math.round(rawConf * 100) : Math.round(rawConf);
    const message = payload.message || 'Sanırım bir misafirimiz var.';

    if (dom.guestLabel) dom.guestLabel.textContent = displayLabel;
    if (dom.guestConf) dom.guestConf.textContent = `%${pct} GÜVEN`;
    if (dom.guestMsg) dom.guestMsg.textContent = `"${message}"`;
    if (dom.guestBanner) dom.guestBanner.classList.remove('hidden');

    triggerReactorBurst(true);
    logEvent(`ÇEVRE SENSÖRÜ: ${displayLabel} (%${pct})`);

    if (state.guestAlertTimer) clearTimeout(state.guestAlertTimer);
    state.guestAlertTimer = setTimeout(() => {
      if (dom.guestBanner) dom.guestBanner.classList.add('hidden');
    }, 14000);
  }

  // =========================================================================
  // WEBSOCKET İSTEMCİSİ (/ws/hud) VE OTOMATİK YENİDEN BAĞLANMA
  // =========================================================================
  function updateClientStatusUI(payload) {
    if (payload.local_ip) {
      state.localIp = payload.local_ip;
    }
    if (payload.remote_url) {
      state.remoteUrl = payload.remote_url;
    } else if (payload.local_ip) {
      state.remoteUrl = `http://${payload.local_ip}:${location.port || 8000}/remote`;
    }

    if (dom.remoteUrlText && state.remoteUrl) {
      dom.remoteUrlText.textContent = state.remoteUrl;
    }

    if (payload.clients && typeof payload.clients === 'object') {
      const c = payload.clients;
      state.clients = c;
      if (dom.countHud) dom.countHud.textContent = String(c.hud ?? 1);
      if (dom.countRemote) dom.countRemote.textContent = String(c.remote ?? 0);
      const sensorCount = (c.watcher ?? 0) + (c.cam ?? 0);
      if (dom.countWatcher) dom.countWatcher.textContent = String(sensorCount);
    }
  }

  function setWsPillState(status) {
    if (!dom.wsPill || !dom.wsText) return;
    dom.wsPill.classList.remove('ws-connecting', 'ws-connected', 'ws-disconnected');
    if (status === 'connected') {
      dom.wsPill.classList.add('ws-connected');
      dom.wsText.textContent = 'WS: BAĞLI';
    } else if (status === 'disconnected') {
      dom.wsPill.classList.add('ws-disconnected');
      dom.wsText.textContent = 'WS: YENİDEN BAĞLANIYOR';
    } else {
      dom.wsPill.classList.add('ws-connecting');
      dom.wsText.textContent = 'WS: BAĞLANIYOR';
    }
  }

  function sendWS(type, payload = {}) {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(
        JSON.stringify({
          type,
          payload,
          sender: 'hud',
        })
      );
      return true;
    }

    // WS geçici olarak kapalıysa sesli/metin komutunu HTTP /api/command üzerinden ilet
    if (type === 'VOICE_COMMAND' && payload && payload.text) {
      fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: payload.text }),
      }).catch(() => {});
    }
    return false;
  }

  function handleServerMessage(rawData) {
    let msg;
    try {
      msg = JSON.parse(rawData);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    const type = msg.type || '';
    const p = msg.payload && typeof msg.payload === 'object' ? msg.payload : msg;

    switch (type) {
      case 'STATE_SYNC': {
        updateClientStatusUI(p);
        setAwakeState(Boolean(p.awake), false);
        if (p.query) state.query = p.query;
        const syncNews = Array.isArray(p.news) ? p.news : Array.isArray(p.items) ? p.items : null;
        if (syncNews) {
          state.news = syncNews;
        }
        if (typeof p.active_index === 'number') {
          state.activeIndex = p.active_index;
        }
        renderNewsCarousel();

        if (p.overlay_mode === 'news' && (p.active_item || getActiveNewsItem())) {
          openSpotlightModal(p.active_item || getActiveNewsItem(), state.activeIndex);
        } else if (p.overlay_mode === 'research' && p.research) {
          openResearchModal(p.research);
        } else if (p.overlay_mode === 'video' && p.video_state) {
          openVideoPlayer(p.video_state);
        } else if (p.overlay_mode === null) {
          closeAllOverlays();
        }
        logEvent('Sistem durumu senkronize edildi.');
        break;
      }

      case 'CLIENT_STATUS': {
        updateClientStatusUI(p);
        break;
      }

      case 'WAKE_UP': {
        setAwakeState(true, true);
        logEvent('WAKE_UP: Sistemler uyandırıldı.');
        break;
      }

      case 'NEWS_RESULTS': {
        if (p.query) state.query = p.query;
        state.news = Array.isArray(p.items) ? p.items : Array.isArray(p.news) ? p.news : [];
        state.activeIndex = typeof p.active_index === 'number' ? p.active_index : 0;
        renderNewsCarousel();
        logEvent(`İstihbarat güncellendi: "${state.query}" (${state.news.length} kayıt)`);
        break;
      }

      case 'NAVIGATE_CARD': {
        if (typeof p.active_index === 'number') {
          state.activeIndex = p.active_index;
        } else if (typeof p.index === 'number') {
          state.activeIndex = p.index;
        } else if (p.direction && state.news.length > 0) {
          const step = p.direction === 'left' ? -1 : 1;
          state.activeIndex = (state.activeIndex + step + state.news.length) % state.news.length;
        }
        updateActiveCardSelection();
        if (p.direction === 'left') {
          flashGestureFeedback('◀ SOLA KAYDIRMA');
        } else if (p.direction === 'right') {
          flashGestureFeedback('SAĞA KAYDIRMA ▶');
        }
        break;
      }

      case 'SHOW_ON_HUD': {
        if (!state.awake) setAwakeState(true, false);
        if (p.item_type === 'video' || (p.item && p.item.url && extractYouTubeId(p.item.url))) {
          const media = p.item || p;
          openVideoPlayer({
            url: media.url || '/assets/demo.mp4',
            title: media.title || 'JARVIS Taktik Veri Akışı',
            minimized: false,
          });
          logEvent(`Video yansıtıldı: ${media.title || media.url}`);
        } else {
          const idx = typeof p.index === 'number' ? p.index : state.activeIndex;
          const card = p.item || state.news[idx] || getActiveNewsItem();
          openSpotlightModal(card, idx);
          logEvent(`Kumandadan yansıtıldı: ${(card && card.title) ? card.title.slice(0, 38) : 'Haber'}...`);
        }
        break;
      }

      case 'RESEARCH_DETAIL': {
        if (!state.awake) setAwakeState(true, false);
        openResearchModal(p);
        logEvent(`Derin analiz hazır (${p.used_llm ? 'Ollama LLM' : 'RSS Özet'}).`);
        break;
      }

      case 'PLAY_VIDEO': {
        if (!state.awake) setAwakeState(true, false);
        openVideoPlayer({
          url: p.url || '/assets/demo.mp4',
          title: p.title || 'JARVIS Taktik Veri Akışı',
          minimized: Boolean(p.minimized),
        });
        logEvent(`Video başlatıldı: ${p.title || '/assets/demo.mp4'}`);
        break;
      }

      case 'MINIMIZE_VIDEO': {
        minimizeVideoPlayer();
        logEvent('Video oynatıcı PiP moduna küçültüldü.');
        break;
      }

      case 'CLOSE_OVERLAY': {
        closeAllOverlays();
        logEvent('Holografik katmanlar kapatıldı.');
        break;
      }

      case 'GUEST_DETECTED': {
        showGuestDetectedAlert(p);
        break;
      }

      case 'SPEAK': {
        handleSpeakPayload(p);
        break;
      }

      case 'TRANSCRIPT': {
        if (p.text && dom.transcriptText) {
          dom.transcriptText.textContent = `"${p.text}"`;
        }
        if (dom.transcriptIntent) {
          dom.transcriptIntent.textContent = p.intent || 'KOMUT';
        }
        break;
      }

      default:
        break;
    }
  }

  function connectWebSocket() {
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${location.host}/ws/hud`;
    setWsPillState('connecting');

    try {
      const ws = new WebSocket(wsUrl);
      state.ws = ws;

      ws.addEventListener('open', () => {
        state.wsConnected = true;
        state.reconnectDelay = 1200;
        setWsPillState('connected');
        logEvent('WebSocket bağlantısı kuruldu (/ws/hud).');
      });

      ws.addEventListener('message', (event) => {
        handleServerMessage(event.data);
      });

      ws.addEventListener('close', () => {
        state.wsConnected = false;
        setWsPillState('disconnected');
        scheduleReconnect();
      });

      ws.addEventListener('error', () => {
        ws.close();
      });
    } catch {
      setWsPillState('disconnected');
      scheduleReconnect();
    }
  }

  function scheduleReconnect() {
    if (state.reconnectTimer) return;
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      state.reconnectDelay = Math.min(5000, Math.round(state.reconnectDelay * 1.4));
      connectWebSocket();
    }, state.reconnectDelay);
  }

  async function probeInitialHealth() {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) return;
      const data = await res.json();
      updateClientStatusUI(data);
    } catch {
      // Sunucu başlangıç aşamasındaysa WS üzerinden senkronize olur
    }
  }

  // =========================================================================
  // MİKROFON YÖNETİMİ, 16kHz 16-BIT PCM WAV KAYDEDİCİ, VAD & HİBRİT TÜRKÇE STT
  // =========================================================================
  const MIC_STORAGE_KEY = 'jarvis_mic_device_id';
  const TARGET_WAV_SAMPLE_RATE = 16000;

  function getLocalhostHudUrl() {
    const port = location.port || '8000';
    return `http://localhost:${port}/hud`;
  }

  function setupInsecureOriginBanner() {
    const localhostUrl = getLocalhostHudUrl();
    if (dom.btnOpenLocalhost) {
      dom.btnOpenLocalhost.textContent = `🔓 MİKROFON İZNİ İÇİN LOCALHOST'TA AÇ (${localhostUrl})`;
      dom.btnOpenLocalhost.addEventListener('click', () => {
        window.location.href = localhostUrl;
      });
    }

    if (!window.isSecureContext) {
      dom.insecureOriginBanner?.classList.remove('hidden');
      if (dom.sttStatusTag) dom.sttStatusTag.textContent = 'LOCALHOST GEREKLİ';
      if (dom.micLiveDb) dom.micLiveDb.textContent = 'HTTP KISITLI';
      logEvent(`Güvensiz HTTP adresi algılandı: Mikrofon izni için ${localhostUrl} adresini açın.`);
    } else {
      dom.insecureOriginBanner?.classList.add('hidden');
    }
  }

  function loadPersistedMicDevice() {
    try {
      const saved = localStorage.getItem(MIC_STORAGE_KEY) || '';
      state.mic.selectedDeviceId = saved;
    } catch {
      state.mic.selectedDeviceId = '';
    }
  }

  function savePersistedMicDevice(deviceId) {
    state.mic.selectedDeviceId = deviceId || '';
    try {
      if (deviceId) {
        localStorage.setItem(MIC_STORAGE_KEY, deviceId);
      } else {
        localStorage.removeItem(MIC_STORAGE_KEY);
      }
    } catch {
      // Gizli sekme vb. depolama hatalarını yoksay
    }
  }

  function isCustomMicSelected() {
    return Boolean(state.mic.selectedDeviceId && state.mic.selectedDeviceId !== 'default');
  }

  function shouldUseWebSpeech() {
    return Boolean(
      state.stt.supported &&
        state.stt.recognition &&
        !state.stt.webSpeechBlocked &&
        !isCustomMicSelected()
    );
  }

  function isJarvisSpeaking() {
    return Boolean(state.audio.isPlayingElement || state.audio.isSimulatedSpeaking);
  }

  function resetContinuousVad() {
    state.mic.preRollFrames = [];
    state.mic.vadSpeaking = false;
    state.mic.vadVoiceMs = 0;
    state.mic.vadStartedAt = 0;
    state.mic.vadLastVoiceAt = 0;
    state.mic.vadPeak = 0;
    state.mic.vadChunks = [];
  }

  function notifyTtsStarted() {
    state.stt.ttsCooldownUntil = performance.now() + 600;
    resetContinuousVad();

    // Sürekli dinleme modunda JARVIS kendi konuşmasını mikrofon üzerinden dinlemesin
    if (state.stt.continuousMode && !state.stt.pttActive && state.stt.listening && state.stt.recognition) {
      state.stt.pausedForTts = true;
      state.stt.suppressNextInterimFlush = true;
      try {
        state.stt.recognition.abort();
      } catch {
        try {
          state.stt.recognition.stop();
        } catch {
          // Zaten durmuşsa yoksay
        }
      }
    }
  }

  function notifyTtsEnded() {
    state.stt.ttsCooldownUntil = performance.now() + 360;
    resetContinuousVad();

    setTimeout(() => {
      if (isJarvisSpeaking()) return;
      state.stt.pausedForTts = false;
      if (state.stt.continuousMode && !state.stt.pttActive) {
        if (dom.sttStatusTag && !state.stt.backendSttBusy) {
          dom.sttStatusTag.textContent = 'SÜREKLİ AKTİF';
        }
        if (shouldUseWebSpeech() && !state.stt.listening) {
          try {
            state.stt.recognition.start();
          } catch {
            // Zaten başlatılmışsa yoksay
          }
        }
      }
    }, 360);
  }

  async function refreshMicDeviceList() {
    if (!dom.micDeviceSelect) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
      return;
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== '');

      dom.micDeviceSelect.innerHTML = '';
      const defaultOpt = document.createElement('option');
      defaultOpt.value = '';
      defaultOpt.textContent = 'Varsayılan Sistem Mikrofonu';
      dom.micDeviceSelect.appendChild(defaultOpt);

      let foundSaved = state.mic.selectedDeviceId === '';
      audioInputs.forEach((dev, idx) => {
        if (dev.deviceId === 'default') {
          defaultOpt.textContent = dev.label
            ? `Varsayılan (${dev.label})`
            : 'Varsayılan Sistem Mikrofonu';
          return;
        }
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Mikrofon Girişi #${idx + 1}`;
        dom.micDeviceSelect.appendChild(opt);
        if (dev.deviceId === state.mic.selectedDeviceId) {
          foundSaved = true;
        }
      });

      if (foundSaved) {
        dom.micDeviceSelect.value = state.mic.selectedDeviceId;
      } else {
        savePersistedMicDevice('');
        dom.micDeviceSelect.value = '';
      }
    } catch {
      // Cihaz listeleme kısıtlıysa varsayılan seçeneği koru
    }
  }

  function teardownMicAudioNodes() {
    if (state.mic.processorNode) {
      state.mic.processorNode.onaudioprocess = null;
      try {
        state.mic.processorNode.disconnect();
      } catch {
        // Yoksay
      }
      state.mic.processorNode = null;
    }
    if (state.mic.sourceNode) {
      try {
        state.mic.sourceNode.disconnect();
      } catch {
        // Yoksay
      }
      state.mic.sourceNode = null;
    }
    if (state.mic.zeroGainNode) {
      try {
        state.mic.zeroGainNode.disconnect();
      } catch {
        // Yoksay
      }
      state.mic.zeroGainNode = null;
    }
    if (state.mic.stream) {
      state.mic.stream.getTracks().forEach((t) => t.stop());
      state.mic.stream = null;
    }
    resetContinuousVad();
  }

  async function ensureMicStream(opts = {}) {
    const forceRestart = Boolean(opts.forceRestart);

    if (!window.isSecureContext) {
      dom.insecureOriginBanner?.classList.remove('hidden');
      if (dom.sttStatusTag) dom.sttStatusTag.textContent = 'LOCALHOST GEREKLİ';
      return false;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      if (dom.micLiveDb) dom.micLiveDb.textContent = 'DESTEKLENMİYOR';
      return false;
    }

    const hasLiveStream =
      state.mic.stream &&
      state.mic.stream.getAudioTracks().some((t) => t.readyState === 'live') &&
      state.mic.processorNode;

    if (hasLiveStream && !forceRestart && state.mic.activeDeviceId === state.mic.selectedDeviceId) {
      if (state.mic.ctx && state.mic.ctx.state === 'suspended') {
        await state.mic.ctx.resume().catch(() => {});
      }
      return true;
    }

    teardownMicAudioNodes();

    const baseAudioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    const preferredId = state.mic.selectedDeviceId;
    let stream = null;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: preferredId
          ? { ...baseAudioConstraints, deviceId: { exact: preferredId } }
          : baseAudioConstraints,
        video: false,
      });
    } catch (err) {
      if (
        preferredId &&
        err &&
        (err.name === 'OverconstrainedError' ||
          err.name === 'NotFoundError' ||
          err.name === 'ConstraintNotSatisfiedError')
      ) {
        savePersistedMicDevice('');
        logEvent('Seçili mikrofon bulunamadı, varsayılan mikrofona geçiliyor.');
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: baseAudioConstraints,
            video: false,
          });
        } catch (fallbackErr) {
          err = fallbackErr;
        }
      }

      if (!stream) {
        state.mic.permissionDenied = Boolean(
          err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
        );
        if (state.mic.permissionDenied) {
          if (dom.sttStatusTag) dom.sttStatusTag.textContent = 'İZİN YOK';
          if (dom.micLiveDb) dom.micLiveDb.textContent = 'İZİN REDDEDİLDİ';
          logEvent('Mikrofon izni reddedildi: Adres çubuğundaki kilit ikonundan mikrofon izni verin.');
        } else {
          if (dom.micLiveDb) dom.micLiveDb.textContent = 'MİKROFON YOK';
          logEvent('Mikrofon giriş cihazı açılamadı; bağlantıyı kontrol edin.');
        }
        return false;
      }
    }

    state.mic.permissionDenied = false;
    state.mic.stream = stream;
    state.mic.activeDeviceId = state.mic.selectedDeviceId;

    await refreshMicDeviceList();

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!state.mic.ctx) {
        state.mic.ctx = new AudioCtx();
      }
      if (state.mic.ctx.state === 'suspended') {
        await state.mic.ctx.resume();
      }

      state.mic.sampleRate = state.mic.ctx.sampleRate || 48000;
      const source = state.mic.ctx.createMediaStreamSource(stream);
      const processor = state.mic.ctx.createScriptProcessor(2048, 1, 1);
      const zeroGain = state.mic.ctx.createGain();
      zeroGain.gain.value = 0;

      processor.onaudioprocess = handleMicAudioProcess;

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(state.mic.ctx.destination);

      state.mic.sourceNode = source;
      state.mic.processorNode = processor;
      state.mic.zeroGainNode = zeroGain;

      const activeTrack = stream.getAudioTracks()[0];
      const label = (activeTrack && activeTrack.label) ? activeTrack.label : 'Varsayılan Mikrofon';
      if (dom.micLiveDb) dom.micLiveDb.textContent = 'AKTİF • DİNLİYOR';
      logEvent(`Mikrofon aktif: ${label}`);
      return true;
    } catch {
      if (dom.micLiveDb) dom.micLiveDb.textContent = 'SES MOTORU HATASI';
      return false;
    }
  }

  /**
   * Float32 mono ses tamponlarını 16.000 Hz 16-bit işaretli PCM standart RIFF WAVE (.wav) Blob'a dönüştürür.
   */
  function encodeMono16kWav(float32Chunks, inputSampleRate) {
    if (!Array.isArray(float32Chunks) || float32Chunks.length === 0) return null;

    let totalLen = 0;
    for (let i = 0; i < float32Chunks.length; i++) {
      totalLen += float32Chunks[i].length;
    }
    if (totalLen === 0) return null;

    const merged = new Float32Array(totalLen);
    let writePos = 0;
    for (let i = 0; i < float32Chunks.length; i++) {
      merged.set(float32Chunks[i], writePos);
      writePos += float32Chunks[i].length;
    }

    const srcRate = inputSampleRate || 48000;
    let resampled;

    if (srcRate === TARGET_WAV_SAMPLE_RATE) {
      resampled = merged;
    } else {
      const ratio = srcRate / TARGET_WAV_SAMPLE_RATE;
      const outLength = Math.max(1, Math.round(merged.length / ratio));
      resampled = new Float32Array(outLength);
      let offsetResult = 0;
      let offsetBuffer = 0;
      while (offsetResult < outLength) {
        const nextOffsetBuffer = Math.min(merged.length, Math.round((offsetResult + 1) * ratio));
        let sum = 0;
        let count = 0;
        for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
          sum += merged[i];
          count++;
        }
        resampled[offsetResult] = count > 0 ? sum / count : (merged[offsetBuffer] || 0);
        offsetResult++;
        offsetBuffer = nextOffsetBuffer;
      }
    }

    // Düşük kazançlı Windows mikrofonları için otomatik tepe normalizasyonu
    let maxAbs = 0;
    for (let i = 0; i < resampled.length; i++) {
      const a = resampled[i] < 0 ? -resampled[i] : resampled[i];
      if (a > maxAbs) maxAbs = a;
    }
    let gain = 1.0;
    if (maxAbs >= 0.008 && maxAbs < 0.48) {
      gain = Math.min(6.0, 0.76 / maxAbs);
    }

    const pcmByteLength = resampled.length * 2;
    const buffer = new ArrayBuffer(44 + pcmByteLength);
    const view = new DataView(buffer);

    const writeAscii = (offset, text) => {
      for (let i = 0; i < text.length; i++) {
        view.setUint8(offset + i, text.charCodeAt(i));
      }
    };

    // 44-bayt RIFF WAVE PCM başlığı
    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + pcmByteLength, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // Linear PCM
    view.setUint16(22, 1, true); // Mono (1 kanal)
    view.setUint32(24, TARGET_WAV_SAMPLE_RATE, true);
    view.setUint32(28, TARGET_WAV_SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(36, 'data');
    view.setUint32(40, pcmByteLength, true);

    let offset = 44;
    for (let i = 0; i < resampled.length; i++) {
      const s = Math.max(-1, Math.min(1, resampled[i] * gain));
      const val = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
      view.setInt16(offset, val, true);
      offset += 2;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  }

  async function transcribeWavViaBackend(wavBlob, modeLabel = 'ptt') {
    if (!wavBlob || wavBlob.size <= 1600) return false;
    if (state.stt.backendSttBusy) return false;

    state.stt.backendSttBusy = true;
    if (dom.sttStatusTag) dom.sttStatusTag.textContent = 'SES ÇÖZÜMLENİYOR...';
    if (dom.transcriptIntent) dom.transcriptIntent.textContent = 'SES ÇÖZÜMLENİYOR...';
    if (modeLabel === 'ptt' && dom.transcriptText) {
      dom.transcriptText.textContent = 'SES ÇÖZÜMLENİYOR...';
    }

    try {
      const formData = new FormData();
      formData.append('audio', wavBlob, 'jarvis_cmd.wav');

      const res = await fetch('/api/stt?execute=false', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data && data.ok && data.text && String(data.text).trim()) {
        const recognized = String(data.text).trim();
        processFinalSpeechTranscript(recognized);
        return true;
      }

      if (modeLabel === 'ptt') {
        const errDetail = (data && data.error) ? data.error : 'Ses net anlaşılamadı';
        if (dom.transcriptText) {
          dom.transcriptText.textContent = `${errDetail}. Lütfen mikrofona yakın ve net konuşun.`;
        }
        if (dom.transcriptIntent) {
          dom.transcriptIntent.textContent = 'ANLAŞILAMADI';
        }
      }
      return false;
    } catch {
      if (modeLabel === 'ptt' && dom.transcriptText) {
        dom.transcriptText.textContent = 'Sunucu STT servisine ulaşılamadı; metin kutusunu kullanabilirsiniz.';
      }
      return false;
    } finally {
      state.stt.backendSttBusy = false;
      if (dom.sttStatusTag) {
        if (state.stt.pttActive) {
          dom.sttStatusTag.textContent = 'DİNLENİYOR';
        } else if (state.stt.continuousMode) {
          dom.sttStatusTag.textContent = 'SÜREKLİ AKTİF';
        } else {
          dom.sttStatusTag.textContent = 'HAZIR';
        }
      }
    }
  }

  function handleMicAudioProcess(event) {
    const input = event.inputBuffer.getChannelData(0);
    if (!input || input.length === 0) return;

    const frame = new Float32Array(input.length);
    frame.set(input);

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < frame.length; i++) {
      const s = frame[i];
      sumSq += s * s;
      const abs = s < 0 ? -s : s;
      if (abs > peak) peak = abs;
    }

    const rms = Math.sqrt(sumSq / frame.length);
    state.mic.liveRms = rms;
    const now = performance.now();
    const frameDurationMs = (frame.length / (state.mic.sampleRate || 48000)) * 1000;

    // Sessizlik anlarında ortam gürültü tabanını yavaşça adapte et
    if (!state.mic.vadSpeaking && !state.stt.pttSpeechDetected && rms < state.mic.noiseFloor * 1.8) {
      state.mic.noiseFloor = Math.max(0.0025, Math.min(0.02, state.mic.noiseFloor * 0.96 + rms * 0.04));
    }

    const voiceThreshold = Math.max(0.009, state.mic.noiseFloor * 2.35);
    const isSpeakingFrame = rms >= voiceThreshold || peak >= Math.max(0.036, voiceThreshold * 3.1);

    const ttsActive = isJarvisSpeaking();
    if (isSpeakingFrame && !ttsActive) {
      state.mic.voiceHoldUntil = now + 280;
    }

    // Canlı Mikrofon VU Metre Güncellemesi (~25 FPS)
    const dbVal = Math.max(-60, Math.min(0, 20 * Math.log10(Math.max(rms, 0.001))));
    const rawPct = Math.max(0, Math.min(100, ((dbVal + 56) / 46) * 100));
    state.mic.smoothedLevel =
      rawPct > state.mic.smoothedLevel
        ? rawPct * 0.68 + state.mic.smoothedLevel * 0.32
        : state.mic.smoothedLevel * 0.82 + rawPct * 0.18;

    if (now - state.mic.lastUiUpdateAt >= 40) {
      state.mic.lastUiUpdateAt = now;
      const voiceVisible = now < state.mic.voiceHoldUntil && !ttsActive;

      if (dom.micLiveMeterFill) {
        dom.micLiveMeterFill.style.width = `${Math.round(state.mic.smoothedLevel)}%`;
      }
      if (dom.micLiveVuRow) {
        dom.micLiveVuRow.classList.toggle('is-speaking', voiceVisible);
      }
      if (ttsActive) {
        if (dom.micLiveState) dom.micLiveState.textContent = 'JARVIS KONUŞUYOR';
        if (dom.micLiveDb) dom.micLiveDb.textContent = 'YANKI KORUMASI';
      } else if (voiceVisible) {
        if (dom.micLiveState) dom.micLiveState.textContent = '● SES ALGILANIYOR';
        if (dom.micLiveDb) dom.micLiveDb.textContent = `SES ALGILANIYOR (${Math.round(dbVal)} dB)`;
      } else {
        if (dom.micLiveState) dom.micLiveState.textContent = 'CANLI MİKROFON SEVİYESİ';
        if (dom.micLiveDb) dom.micLiveDb.textContent = `${Math.round(dbVal)} dB`;
      }
    }

    // JARVIS TTS konuşurken kendi sesini kaydetme (Yankı / Self-Echo Koruması)
    if (ttsActive) {
      state.stt.ttsCooldownUntil = now + 360;
      resetContinuousVad();
      if (!state.stt.pttActive) {
        return;
      }
    }

    // 1. BAS-KONUŞ (PTT) WAV KAYDI VE OTOMATİK SESSİZLİK BİTİŞİ (VAD)
    if (state.stt.pttActive) {
      state.stt.pttChunks.push(frame);
      if (peak > state.stt.pttPeak) state.stt.pttPeak = peak;

      if (isSpeakingFrame) {
        state.stt.pttConsecutiveVoiceFrames += 1;
        state.stt.pttLastVoiceAt = now;
        if (state.stt.pttConsecutiveVoiceFrames >= 2) {
          state.stt.pttSpeechDetected = true;
        }
      } else if (rms >= voiceThreshold * 0.78 && state.stt.pttSpeechDetected) {
        state.stt.pttLastVoiceAt = now;
      } else {
        state.stt.pttConsecutiveVoiceFrames = 0;
      }

      const elapsedMs = now - state.stt.pttStartedAt;
      if (state.stt.pttSpeechDetected && now - state.stt.pttLastVoiceAt >= 1100) {
        finishPttSession('silence');
      } else if (elapsedMs >= 9000) {
        finishPttSession('max-duration');
      } else if (!state.stt.pttSpeechDetected && elapsedMs >= 6500) {
        finishPttSession('no-speech-timeout');
      }
      return;
    }

    // 2. SÜREKLİ DİNLEME (CONTINUOUS LISTENING) VAD BÖLÜTLEME -> /api/stt FALLBACK
    if (!state.stt.continuousMode || now < state.stt.ttsCooldownUntil) {
      return;
    }

    if (!state.mic.vadSpeaking) {
      state.mic.preRollFrames.push(frame);
      while (state.mic.preRollFrames.length > 7) {
        state.mic.preRollFrames.shift();
      }

      if (isSpeakingFrame) {
        state.mic.vadVoiceMs += frameDurationMs;
        state.mic.vadLastVoiceAt = now;
        if (peak > state.mic.vadPeak) state.mic.vadPeak = peak;

        // >= 180ms gerçek konuşma enerjisi algılandığında cümle kaydını başlat
        if (state.mic.vadVoiceMs >= 180) {
          state.mic.vadSpeaking = true;
          state.mic.vadStartedAt = now - state.mic.vadVoiceMs;
          state.mic.vadChunks = state.mic.preRollFrames.slice();
          state.mic.preRollFrames = [];
          if (!shouldUseWebSpeech() && dom.transcriptIntent && !state.stt.backendSttBusy) {
            dom.transcriptIntent.textContent = 'SES ALGILANIYOR';
          }
        }
      } else {
        state.mic.vadVoiceMs = Math.max(0, state.mic.vadVoiceMs - frameDurationMs * 1.5);
        if (state.mic.vadVoiceMs === 0) {
          state.mic.vadPeak = 0;
        }
      }
    } else {
      state.mic.vadChunks.push(frame);
      if (peak > state.mic.vadPeak) state.mic.vadPeak = peak;
      if (isSpeakingFrame || rms >= voiceThreshold * 0.8) {
        state.mic.vadLastVoiceAt = now;
      }

      const silenceMs = now - state.mic.vadLastVoiceAt;
      const utterDurationMs = now - state.mic.vadStartedAt;

      // ~1.0sn sessizlik veya maksimum 9.0sn cümle uzunluğunda cümleyi sonlandır
      if (silenceMs >= 1000 || utterDurationMs >= 9000) {
        const capturedChunks = state.mic.vadChunks;
        const utterStartedAt = state.mic.vadStartedAt;
        const capturedRate = state.mic.sampleRate;
        resetContinuousVad();

        // Web Speech API aktifse 350ms bekle; sonuç üretmediyse WAV -> /api/stt devreye girer
        const graceMs = shouldUseWebSpeech() && state.stt.listening ? 350 : 0;
        setTimeout(() => {
          if (state.stt.lastWebSpeechResultAt >= utterStartedAt - 150) {
            return;
          }
          if (isJarvisSpeaking()) {
            return;
          }
          const wavBlob = encodeMono16kWav(capturedChunks, capturedRate);
          if (wavBlob) {
            transcribeWavViaBackend(wavBlob, 'continuous');
          }
        }, graceMs);
      }
    }
  }

  function dispatchVoiceOrTextCommand(rawText) {
    const cleaned = (rawText || '').trim();
    if (!cleaned) return;

    if (dom.transcriptText) {
      dom.transcriptText.textContent = `"${cleaned}"`;
    }
    if (dom.transcriptIntent) {
      dom.transcriptIntent.textContent = 'GÖNDERİLDİ';
    }

    sendWS('VOICE_COMMAND', { text: cleaned });
    logEvent(`Komut iletildi: "${cleaned}"`);
  }

  function processFinalSpeechTranscript(rawTranscript) {
    const text = (rawTranscript || '').trim();
    if (!text) return;

    const norm = normalizeTurkish(text);
    const now = Date.now();

    // Paralel Web Speech + Backend WAV STT çakışmasına karşı tekilleştirme koruması
    if (norm && norm === state.stt.lastProcessedText && now - state.stt.lastProcessedAt < 2300) {
      return;
    }
    state.stt.lastProcessedText = norm;
    state.stt.lastProcessedAt = now;

    const wakeFilterOn = Boolean(dom.toggleWakeWord && dom.toggleWakeWord.checked);
    if (!wakeFilterOn) {
      dispatchVoiceOrTextCommand(text);
      return;
    }

    const hasWakeWord = norm.includes('jarvis') || norm.includes('uyan');

    if (hasWakeWord) {
      state.stt.wakeWindowUntil = now + 12000;
      dispatchVoiceOrTextCommand(text);
    } else if (now < state.stt.wakeWindowUntil) {
      dispatchVoiceOrTextCommand(text);
    } else {
      if (dom.transcriptText) {
        dom.transcriptText.textContent = `[Tetikleyici Bekleniyor: "Jarvis..."] Algılanan: "${text}"`;
      }
      if (dom.transcriptIntent) {
        dom.transcriptIntent.textContent = 'FİLTRELENDİ';
      }
    }
  }

  function initSpeechRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      state.stt.supported = false;
      if (dom.sttStatusTag && window.isSecureContext) {
        dom.sttStatusTag.textContent = 'HİBRİT WAV STT';
      }
      logEvent('Tarayıcı Web Speech API içermiyor; sunucu tabanlı Türkçe WAV STT motoru aktif.');
      return;
    }

    state.stt.supported = true;
    const rec = new SpeechRec();
    rec.lang = 'tr-TR';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    let sessionHasFinal = false;
    let lastInterimTranscript = '';

    rec.onstart = () => {
      state.stt.listening = true;
      sessionHasFinal = false;
      lastInterimTranscript = '';
      state.stt.suppressNextInterimFlush = false;

      if (state.stt.pttActive) {
        if (dom.btnPttMic) dom.btnPttMic.classList.add('is-listening');
        if (dom.pttMicLabel) dom.pttMicLabel.textContent = 'DİNLİYOR...';
        if (dom.sttStatusTag) dom.sttStatusTag.textContent = 'DİNLENİYOR';
      } else if (state.stt.continuousMode && dom.sttStatusTag && !state.stt.backendSttBusy) {
        dom.sttStatusTag.textContent = 'SÜREKLİ AKTİF';
      }
    };

    rec.onresult = (event) => {
      if (isJarvisSpeaking() && !state.stt.pttActive) {
        lastInterimTranscript = '';
        return;
      }

      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }

      if (interim.trim()) {
        lastInterimTranscript = interim.trim();
        if (dom.transcriptText) {
          dom.transcriptText.textContent = `${lastInterimTranscript}...`;
        }
        if (dom.transcriptIntent) {
          dom.transcriptIntent.textContent = 'ÇÖZÜMLENİYOR';
        }
      }

      if (finalChunk.trim()) {
        sessionHasFinal = true;
        lastInterimTranscript = '';
        state.stt.lastWebSpeechResultAt = performance.now();
        state.stt.pttWebSpeechDelivered = true;
        resetContinuousVad();
        processFinalSpeechTranscript(finalChunk.trim());
      }
    };

    rec.onerror = (ev) => {
      const code = ev && ev.error ? ev.error : '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        state.stt.webSpeechBlocked = true;
        logEvent('Web Speech kısıtlı; Türkçe WAV -> /api/stt hibrit motoruna geçildi.');
      } else if (code === 'network' || code === 'audio-capture') {
        state.stt.webSpeechBlocked = true;
        logEvent(`Web Speech (${code}) hatası; sunucu tabanlı WAV STT motoru devrede.`);
      }
    };

    rec.onend = () => {
      state.stt.listening = false;

      // Kısa komutların ("uyan", "kapat", "videoyu aç") isFinal gelmeden düşmesini önle
      if (
        !sessionHasFinal &&
        !state.stt.suppressNextInterimFlush &&
        lastInterimTranscript.trim() &&
        (!isJarvisSpeaking() || state.stt.pttActive)
      ) {
        const flushed = lastInterimTranscript.trim();
        lastInterimTranscript = '';
        sessionHasFinal = true;
        state.stt.lastWebSpeechResultAt = performance.now();
        state.stt.pttWebSpeechDelivered = true;
        resetContinuousVad();
        processFinalSpeechTranscript(flushed);
      }
      state.stt.suppressNextInterimFlush = false;

      if (!state.stt.pttActive) {
        if (dom.btnPttMic) dom.btnPttMic.classList.remove('is-listening');
        if (dom.pttMicLabel) dom.pttMicLabel.textContent = 'BAS KONUŞ';
      }

      if (
        state.stt.continuousMode &&
        !state.stt.pttActive &&
        !state.stt.pausedForTts &&
        !isJarvisSpeaking() &&
        shouldUseWebSpeech()
      ) {
        if (dom.sttStatusTag && !state.stt.backendSttBusy) {
          dom.sttStatusTag.textContent = 'SÜREKLİ AKTİF';
        }
        setTimeout(() => {
          if (
            state.stt.continuousMode &&
            !state.stt.pttActive &&
            !state.stt.listening &&
            !state.stt.pausedForTts &&
            !isJarvisSpeaking() &&
            shouldUseWebSpeech()
          ) {
            try {
              rec.start();
            } catch {
              // Zaten çalışıyorsa yoksay
            }
          }
        }, 240);
      } else if (
        !state.stt.pttActive &&
        !state.stt.continuousMode &&
        !state.stt.backendSttBusy &&
        dom.sttStatusTag &&
        !state.mic.permissionDenied &&
        window.isSecureContext
      ) {
        dom.sttStatusTag.textContent = 'HAZIR';
      }
    };

    state.stt.recognition = rec;
  }

  function updateContinuousMicUI() {
    if (dom.btnContinuousMic) {
      dom.btnContinuousMic.setAttribute('aria-pressed', state.stt.continuousMode ? 'true' : 'false');
    }
    if (dom.continuousMicLed) {
      dom.continuousMicLed.classList.toggle('is-on', state.stt.continuousMode);
    }
  }

  async function startPttSession() {
    unlockAudioEngine();

    if (!window.isSecureContext) {
      dom.insecureOriginBanner?.classList.remove('hidden');
      dom.btnOpenLocalhost?.focus();
      logEvent('Mikrofon için ekranı http://localhost:8000/hud adresinde açın.');
      return;
    }

    const micReady = await ensureMicStream();
    if (!micReady && !shouldUseWebSpeech()) {
      dom.quickCommandInput?.focus();
      return;
    }

    // Sürekli dinlemedeki açık Web Speech oturumu varsa temiz şekilde yeni PTT oturumuna geçir
    if (state.stt.pttFinalizeTimer) {
      clearTimeout(state.stt.pttFinalizeTimer);
      state.stt.pttFinalizeTimer = null;
    }
    resetContinuousVad();

    state.stt.pttActive = true;
    state.stt.pttStartedAt = performance.now();
    state.stt.pttSpeechDetected = false;
    state.stt.pttConsecutiveVoiceFrames = 0;
    state.stt.pttLastVoiceAt = state.stt.pttStartedAt;
    state.stt.pttPeak = 0;
    state.stt.pttChunks = [];
    state.stt.pttWebSpeechDelivered = false;

    if (dom.btnPttMic) dom.btnPttMic.classList.add('is-listening');
    if (dom.pttMicLabel) dom.pttMicLabel.textContent = 'DİNLİYOR...';
    if (dom.sttStatusTag) dom.sttStatusTag.textContent = 'DİNLENİYOR';
    if (dom.transcriptIntent) dom.transcriptIntent.textContent = 'DİNLENİYOR';
    if (dom.transcriptText) {
      dom.transcriptText.textContent = 'Konuşun... (Cümle bitince otomatik çözümlenir veya tekrar basın)';
    }

    if (shouldUseWebSpeech() && !state.stt.listening) {
      try {
        state.stt.recognition.start();
      } catch {
        // Zaten çalışıyorsa devam et
      }
    }
  }

  function finishPttSession(reason = 'manual') {
    if (!state.stt.pttActive) return;

    state.stt.pttActive = false;
    const capturedChunks = state.stt.pttChunks.slice();
    const hadSpeechEnergy = state.stt.pttSpeechDetected || state.stt.pttPeak >= 0.012;
    const capturedRate = state.mic.sampleRate;

    state.stt.pttChunks = [];
    if (dom.btnPttMic) dom.btnPttMic.classList.remove('is-listening');
    if (dom.pttMicLabel) dom.pttMicLabel.textContent = 'BAS KONUŞ';

    const usedWebSpeech = shouldUseWebSpeech() && state.stt.listening;
    if (state.stt.listening && state.stt.recognition) {
      try {
        state.stt.recognition.stop();
      } catch {
        // Yoksay
      }
    }

    if (reason === 'no-speech-timeout' && !state.stt.pttWebSpeechDelivered && !hadSpeechEnergy) {
      if (dom.transcriptText) {
        dom.transcriptText.textContent = 'Ses algılanmadı. Yukarıdan doğru mikrofon cihazının seçili olduğundan emin olun.';
      }
      if (dom.transcriptIntent) dom.transcriptIntent.textContent = 'SESSİZ';
      if (dom.sttStatusTag) {
        dom.sttStatusTag.textContent = state.stt.continuousMode ? 'SÜREKLİ AKTİF' : 'HAZIR';
      }
      return;
    }

    const waitMs = usedWebSpeech ? 300 : 0;
    state.stt.pttFinalizeTimer = setTimeout(() => {
      state.stt.pttFinalizeTimer = null;
      if (state.stt.pttWebSpeechDelivered) {
        return;
      }

      if (capturedChunks.length > 0 && (hadSpeechEnergy || reason === 'manual')) {
        const wavBlob = encodeMono16kWav(capturedChunks, capturedRate);
        if (wavBlob) {
          transcribeWavViaBackend(wavBlob, 'ptt');
          return;
        }
      }

      if (dom.sttStatusTag) {
        dom.sttStatusTag.textContent = state.stt.continuousMode ? 'SÜREKLİ AKTİF' : 'HAZIR';
      }
    }, waitMs);
  }

  function togglePushToTalk() {
    if (state.stt.pttActive) {
      finishPttSession('manual');
    } else {
      startPttSession();
    }
  }

  async function setContinuousListening(enable) {
    unlockAudioEngine();

    if (!enable) {
      state.stt.continuousMode = false;
      state.stt.pausedForTts = false;
      resetContinuousVad();
      updateContinuousMicUI();
      if (state.stt.listening && state.stt.recognition && !state.stt.pttActive) {
        state.stt.suppressNextInterimFlush = true;
        try {
          state.stt.recognition.stop();
        } catch {
          // Yoksay
        }
      }
      if (dom.sttStatusTag && !state.stt.backendSttBusy) {
        dom.sttStatusTag.textContent = 'HAZIR';
      }
      logEvent('Sürekli sesli dinleme durduruldu.');
      return false;
    }

    if (!window.isSecureContext) {
      dom.insecureOriginBanner?.classList.remove('hidden');
      dom.btnOpenLocalhost?.focus();
      logEvent('Sürekli dinleme için http://localhost:8000/hud adresini kullanın.');
      return false;
    }

    const micOk = await ensureMicStream();
    if (!micOk && !shouldUseWebSpeech()) {
      state.stt.continuousMode = false;
      updateContinuousMicUI();
      dom.quickCommandInput?.focus();
      return false;
    }

    state.stt.continuousMode = true;
    updateContinuousMicUI();
    if (dom.sttStatusTag && !state.stt.backendSttBusy) {
      dom.sttStatusTag.textContent = 'SÜREKLİ AKTİF';
    }

    if (shouldUseWebSpeech() && !state.stt.listening && !isJarvisSpeaking()) {
      try {
        state.stt.recognition.start();
      } catch {
        // Başlatma çakışmasını yoksay
      }
    } else if (isJarvisSpeaking()) {
      state.stt.pausedForTts = true;
    }

    const modeDesc = isCustomMicSelected() || !shouldUseWebSpeech()
      ? 'Seçili mikrofon + Türkçe WAV/VAD motoru'
      : 'Hibrit Türkçe STT + VAD motoru';
    logEvent(`Sürekli dinleme aktif (${modeDesc}).`);
    return true;
  }

  function toggleContinuousListening() {
    setContinuousListening(!state.stt.continuousMode);
  }

  // =========================================================================
  // KAMERA EL HAREKETİ KONTROLÜ (@mediapipe/hands CDN + SWIPE ALGILAMA)
  // =========================================================================
  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  function loadExternalScript(src) {
    return new Promise((resolve, reject) => {
      if (window.Hands) {
        resolve();
        return;
      }
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('Script yüklenemedi')));
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`CDN erişilemedi: ${src}`));
      document.head.appendChild(s);
    });
  }

  function updateVelocityMeter(normVelocity) {
    if (!dom.gestureVelocityBar) return;
    const clamped = Math.max(-1, Math.min(1, normVelocity));
    const widthPct = Math.round(Math.abs(clamped) * 50);
    dom.gestureVelocityBar.style.width = `${widthPct}%`;
    if (clamped < 0) {
      dom.gestureVelocityBar.style.left = `${50 - widthPct}%`;
    } else {
      dom.gestureVelocityBar.style.left = '50%';
    }
  }

  function triggerSwipeNavigation(direction, sourceLabel = 'EL HAREKETİ') {
    const label = direction === 'left' ? '◀ SOLA KAYDIRMA' : 'SAĞA KAYDIRMA ▶';
    flashGestureFeedback(label);
    sendWS('NAVIGATE_CARD', { direction });
    logEvent(`${sourceLabel}: ${direction === 'left' ? 'Önceki kart' : 'Sonraki kart'}`);
  }

  function onMediaPipeHandsResults(results) {
    const canvas = dom.gestureCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const landmarksList = results && results.multiHandLandmarks;
    if (!landmarksList || landmarksList.length === 0) {
      if (state.gesture.active && dom.gestureStatusPill) {
        dom.gestureStatusPill.textContent = 'EL ARANIYOR';
      }
      state.gesture.history = [];
      updateVelocityMeter(0);
      return;
    }

    const lm = landmarksList[0];
    if (dom.gestureStatusPill) {
      dom.gestureStatusPill.textContent = 'EL KİLİTLENDİ';
    }

    // İskelet Bağlantılarını Çiz (Canvas CSS ile scaleX(-1) aynalanmıştır)
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.82)';
    ctx.lineWidth = 2;
    for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
      const a = lm[aIdx];
      const b = lm[bIdx];
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.stroke();
    }

    // Eklem Noktalarını Çiz
    for (let i = 0; i < lm.length; i++) {
      const pt = lm[i];
      const px = pt.x * w;
      const py = pt.y * h;
      ctx.fillStyle = i === 8 ? '#ffffff' : '#00e5ff';
      ctx.beginPath();
      ctx.arc(px, py, i === 8 ? 4.5 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Aynalanmış ekran koordinatında avuç/işaret parmağı X merkezi (0: Sol, 1: Sağ)
    const rawCenterX = (lm[0].x + lm[5].x + lm[8].x) / 3;
    const screenX = 1 - rawCenterX;
    const now = performance.now();

    state.gesture.history.push({ x: screenX, t: now });
    // Son 320ms penceresini tut
    const windowMs = 320;
    while (state.gesture.history.length > 0 && now - state.gesture.history[0].t > windowMs) {
      state.gesture.history.shift();
    }

    if (state.gesture.history.length >= 3) {
      const oldest = state.gesture.history[0];
      const newest = state.gesture.history[state.gesture.history.length - 1];
      const dtSec = (newest.t - oldest.t) / 1000;
      const dx = newest.x - oldest.x;

      if (dtSec >= 0.06) {
        const vx = dx / dtSec;
        updateVelocityMeter(vx / 1.4);

        if (
          now - state.gesture.lastSwipeAt > state.gesture.cooldownMs &&
          Math.abs(dx) > 0.21 &&
          Math.abs(vx) > 0.72
        ) {
          state.gesture.lastSwipeAt = now;
          state.gesture.history = [];
          const dir = dx < 0 ? 'left' : 'right';
          triggerSwipeNavigation(dir, 'KAMERA SWIPE');
        }
      }
    }
  }

  async function startGestureCamera() {
    if (state.gesture.active || state.gesture.loading) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (dom.gesturePlaceholder) dom.gesturePlaceholder.classList.remove('hidden');
      if (dom.gestureNoticeText) {
        const insecureHint = !window.isSecureContext
          ? 'Güvensiz HTTP LAN kaynağında kamera tarayıcı tarafından kısıtlandı (localhost üzerinde tam çalışır). '
          : 'Kamera API erişimi bulunamadı. ';
        dom.gestureNoticeText.textContent = `${insecureHint}Klavye Sol/Sağ ok tuşlarını veya alttaki kaydırma butonlarını kullanabilirsiniz.`;
      }
      if (dom.gestureStatusPill) dom.gestureStatusPill.textContent = 'DESTEKLENMİYOR';
      logEvent('Kamera erişimi kısıtlı; klavye ok kısayolları aktif.');
      return;
    }

    state.gesture.loading = true;
    if (dom.gestureStatusPill) dom.gestureStatusPill.textContent = 'YÜKLENİYOR...';
    if (dom.gestureBtnText) dom.gestureBtnText.textContent = 'BAŞLATILIYOR...';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 200 }, facingMode: 'user' },
        audio: false,
      });
      state.gesture.stream = stream;

      if (dom.gestureVideo) {
        dom.gestureVideo.srcObject = stream;
        await dom.gestureVideo.play();
      }

      await loadExternalScript('https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js');

      if (!state.gesture.hands && window.Hands) {
        const hands = new window.Hands({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
        });
        hands.setOptions({
          maxNumHands: 1,
          modelComplexity: 0,
          minDetectionConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
        hands.onResults(onMediaPipeHandsResults);
        state.gesture.hands = hands;
      }

      state.gesture.active = true;
      state.gesture.loading = false;

      if (dom.gesturePlaceholder) dom.gesturePlaceholder.classList.add('hidden');
      if (dom.gestureLed) dom.gestureLed.classList.add('is-on');
      if (dom.btnToggleGesture) dom.btnToggleGesture.setAttribute('aria-pressed', 'true');
      if (dom.gestureBtnText) dom.gestureBtnText.textContent = 'KAMERAYI DURDUR';
      if (dom.gestureStatusPill) {
        dom.gestureStatusPill.textContent = 'TARANIYOR';
        dom.gestureStatusPill.classList.add('is-active');
      }
      logEvent('MediaPipe el hareketi sensörü devreye alındı.');

      const processFrame = async () => {
        if (!state.gesture.active) return;
        if (
          state.gesture.hands &&
          dom.gestureVideo &&
          dom.gestureVideo.readyState >= 2 &&
          !state.gesture.sendingFrame
        ) {
          state.gesture.sendingFrame = true;
          try {
            await state.gesture.hands.send({ image: dom.gestureVideo });
          } catch {
            // Tekil kare hatasını yut
          } finally {
            state.gesture.sendingFrame = false;
          }
        }
        state.gesture.rafId = requestAnimationFrame(processFrame);
      };
      state.gesture.rafId = requestAnimationFrame(processFrame);
    } catch (err) {
      stopGestureCamera();
      state.gesture.loading = false;
      if (dom.gesturePlaceholder) dom.gesturePlaceholder.classList.remove('hidden');
      const reason =
        err && err.name === 'NotAllowedError'
          ? 'Kamera izni reddedildi.'
          : err && err.name === 'NotFoundError'
            ? 'Bağlı web kamerası bulunamadı.'
            : 'Kamera veya MediaPipe CDN bağlantısı kurulamadı.';
      if (dom.gestureNoticeText) {
        dom.gestureNoticeText.textContent = `${reason} Klavye ← / → ok tuşları ve kaydırma butonları ile kesintisiz kontrol sağlayabilirsiniz.`;
      }
      if (dom.gestureStatusPill) dom.gestureStatusPill.textContent = 'DEVRE DIŞI';
      logEvent(`El hareketi kamerası açılamadı: ${reason}`);
    }
  }

  function stopGestureCamera() {
    state.gesture.active = false;
    state.gesture.loading = false;
    state.gesture.history = [];
    updateVelocityMeter(0);

    if (state.gesture.rafId) {
      cancelAnimationFrame(state.gesture.rafId);
      state.gesture.rafId = null;
    }
    if (state.gesture.stream) {
      state.gesture.stream.getTracks().forEach((t) => t.stop());
      state.gesture.stream = null;
    }
    if (dom.gestureVideo) {
      dom.gestureVideo.srcObject = null;
    }
    if (dom.gestureCanvas) {
      const ctx = dom.gestureCanvas.getContext('2d');
      ctx.clearRect(0, 0, dom.gestureCanvas.width, dom.gestureCanvas.height);
    }
    if (dom.gesturePlaceholder) dom.gesturePlaceholder.classList.remove('hidden');
    if (dom.gestureLed) dom.gestureLed.classList.remove('is-on');
    if (dom.btnToggleGesture) dom.btnToggleGesture.setAttribute('aria-pressed', 'false');
    if (dom.gestureBtnText) dom.gestureBtnText.textContent = 'KAMERAYI BAŞLAT';
    if (dom.gestureStatusPill) {
      dom.gestureStatusPill.textContent = 'KAPALI';
      dom.gestureStatusPill.classList.remove('is-active');
    }
  }

  // =========================================================================
  // KULLANICI ETKİLEŞİM BAĞLANTILARI & KLAVYE KISAYOLLARI
  // =========================================================================
  function bindUIEvents() {
    // İlk tıklamada Web Audio kilidini aç
    const oneTimeUnlock = () => {
      unlockAudioEngine();
    };
    document.addEventListener('pointerdown', oneTimeUnlock, { once: true });
    document.addEventListener('keydown', oneTimeUnlock, { once: true });

    // JARVIS Sistemini Başlat / Uyandır (Mikrofon + Sürekli Dinlemeyi Otomatik Aç)
    dom.btnBoot?.addEventListener('click', async () => {
      unlockAudioEngine();
      setAwakeState(true, true);
      state.stt.ttsCooldownUntil = performance.now() + 1800;
      sendWS('WAKE_UP', {});

      const micReady = await ensureMicStream();
      if (micReady || state.stt.supported) {
        await setContinuousListening(true);
      }
    });

    // Mobil Kumanda URL Kopyalama
    dom.btnCopyRemote?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(state.remoteUrl);
        if (dom.copyRemoteStatus) dom.copyRemoteStatus.textContent = 'KOPYALANDI';
      } catch {
        if (dom.copyRemoteStatus) dom.copyRemoteStatus.textContent = 'HAZIR';
      }
      setTimeout(() => {
        if (dom.copyRemoteStatus) dom.copyRemoteStatus.textContent = 'KOPYALA';
      }, 1800);
    });

    // Sesli Komut & Mikrofon Cihaz Seçici Kontrolleri
    dom.btnPttMic?.addEventListener('click', togglePushToTalk);
    dom.btnContinuousMic?.addEventListener('click', toggleContinuousListening);

    dom.btnMicInit?.addEventListener('click', async () => {
      unlockAudioEngine();
      if (!window.isSecureContext) {
        dom.insecureOriginBanner?.classList.remove('hidden');
        dom.btnOpenLocalhost?.focus();
        return;
      }
      const ok = await ensureMicStream({ forceRestart: true });
      if (ok && dom.transcriptText) {
        dom.transcriptText.textContent =
          'Mikrofon aktif! Konuştuğunuzda yukarıdaki yeşil ses çubuğunda "SES ALGILANIYOR" göreceksiniz.';
        if (dom.transcriptIntent) dom.transcriptIntent.textContent = 'TEST AKTİF';
      }
    });

    dom.micDeviceSelect?.addEventListener('change', async () => {
      unlockAudioEngine();
      const chosenId = dom.micDeviceSelect.value || '';
      savePersistedMicDevice(chosenId);

      if (isCustomMicSelected() && state.stt.listening && state.stt.recognition) {
        state.stt.suppressNextInterimFlush = true;
        try {
          state.stt.recognition.stop();
        } catch {
          // Yoksay
        }
      }

      const ok = await ensureMicStream({ forceRestart: true });
      if (
        ok &&
        state.stt.continuousMode &&
        shouldUseWebSpeech() &&
        !state.stt.listening &&
        !isJarvisSpeaking()
      ) {
        try {
          state.stt.recognition.start();
        } catch {
          // Yoksay
        }
      }
    });

    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        refreshMicDeviceList();
      });
    }

    // Hızlı Metin Komutu Formu
    dom.quickCommandForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      unlockAudioEngine();
      const val = dom.quickCommandInput?.value || '';
      if (!val.trim()) return;
      dispatchVoiceOrTextCommand(val);
      dom.quickCommandInput.value = '';
    });

    // Hazır Komut Çipleri
    document.querySelectorAll('.hud-chip[data-cmd]').forEach((chip) => {
      chip.addEventListener('click', () => {
        unlockAudioEngine();
        const cmd = chip.getAttribute('data-cmd');
        if (cmd) dispatchVoiceOrTextCommand(cmd);
      });
    });

    // Kamera El Hareketi Aç/Kapat & Manuel Test Swipe Butonları
    dom.btnToggleGesture?.addEventListener('click', () => {
      unlockAudioEngine();
      if (state.gesture.active) {
        stopGestureCamera();
        logEvent('El hareketi kamerası kapatıldı.');
      } else {
        startGestureCamera();
      }
    });

    dom.btnSimSwipeLeft?.addEventListener('click', () => {
      triggerSwipeNavigation('left', 'TAKTİK PANEL');
    });
    dom.btnSimSwipeRight?.addEventListener('click', () => {
      triggerSwipeNavigation('right', 'TAKTİK PANEL');
    });

    // Sağ Kanat Seçili Kart Aksiyonları
    dom.btnInspectorSpotlight?.addEventListener('click', () => {
      const item = getActiveNewsItem();
      if (!item) return;
      sendWS('SHOW_ON_HUD', { item_type: 'news', index: state.activeIndex, item });
      openSpotlightModal(item, state.activeIndex);
    });

    dom.btnInspectorResearch?.addEventListener('click', () => {
      const item = getActiveNewsItem();
      if (!item) return;
      sendWS('RESEARCH_DETAIL', { index: state.activeIndex, item });
    });

    // Alt Karusel İleri / Geri Okları
    dom.btnNewsPrev?.addEventListener('click', () => {
      sendWS('NAVIGATE_CARD', { direction: 'left' });
    });
    dom.btnNewsNext?.addEventListener('click', () => {
      sendWS('NAVIGATE_CARD', { direction: 'right' });
    });

    // Misafir Uyarısı Kapatma
    dom.btnDismissGuest?.addEventListener('click', () => {
      dom.guestBanner?.classList.add('hidden');
    });

    // Spotlight Modal Aksiyonları
    const dismissOverlayAction = () => {
      closeAllOverlays();
      sendWS('CLOSE_OVERLAY', {});
    };

    dom.btnCloseSpotlight?.addEventListener('click', dismissOverlayAction);
    dom.btnSpotlightDismiss?.addEventListener('click', dismissOverlayAction);
    dom.spotlightModal?.addEventListener('click', (e) => {
      if (e.target === dom.spotlightModal) dismissOverlayAction();
    });
    dom.btnSpotlightResearch?.addEventListener('click', () => {
      const item = getActiveNewsItem();
      sendWS('RESEARCH_DETAIL', { index: state.activeIndex, item });
    });

    // Research Modal Aksiyonları
    dom.btnCloseResearch?.addEventListener('click', dismissOverlayAction);
    dom.btnResearchDone?.addEventListener('click', dismissOverlayAction);
    dom.researchModal?.addEventListener('click', (e) => {
      if (e.target === dom.researchModal) dismissOverlayAction();
    });
    dom.btnResearchSpeak?.addEventListener('click', () => {
      unlockAudioEngine();
      const text = state.audio.lastResearchAnalysis || dom.researchAnalysisText?.textContent || '';
      if (!text) return;
      fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, broadcast: true }),
      }).catch(() => {
        speakWithBrowserSynthesis(text);
      });
    });

    // Video Oynatıcı Kontrolleri
    dom.btnVideoUnmute?.addEventListener('click', () => {
      if (dom.html5Video) {
        dom.html5Video.muted = false;
        dom.html5Video.play().catch(() => {});
      }
      dom.btnVideoUnmute.classList.add('hidden');
    });

    dom.btnVideoTogglePip?.addEventListener('click', () => {
      if (state.video.minimized) {
        restoreVideoFullscreen();
      } else {
        minimizeVideoPlayer();
        sendWS('MINIMIZE_VIDEO', {});
      }
    });

    dom.btnVideoClose?.addEventListener('click', dismissOverlayAction);

    // Klavye Kısayolları (Boşluk ile Bas-Konuş, Sol/Sağ Ok ile Kart Geçişi, ESC ile Kapatma)
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        Boolean(e.target && e.target.isContentEditable);
      if (isEditable) return;

      if (e.code === 'Space' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (tag === 'button' || tag === 'select' || tag === 'a') return;
        e.preventDefault();
        togglePushToTalk();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerSwipeNavigation('left', 'KLAVYE OK');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerSwipeNavigation('right', 'KLAVYE OK');
      } else if (e.key === 'Escape') {
        if (state.overlayMode || state.video.open) {
          e.preventDefault();
          dismissOverlayAction();
        }
      }
    });
  }

  // =========================================================================
  // BAŞLATMA (BOOTSTRAP)
  // =========================================================================
  function bootstrap() {
    startClock();
    setupInsecureOriginBanner();
    loadPersistedMicDevice();
    refreshMicDeviceList();
    setupAudioElementListeners();
    init3DCore();
    startMainAnimationLoop();
    initSpeechRecognition();
    bindUIEvents();
    probeInitialHealth();
    connectWebSocket();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
