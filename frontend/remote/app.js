/* ==========================================================================
   J.A.R.V.I.S. // STARKPAD MOBİL TAKTİK KUMANDA (/remote/app.js)
   Pure Vanilla JS — WebSocket Sync, 60fps Swipe-Up Launchpad, LAN-Safe Voice
   ========================================================================== */

(function () {
  'use strict';

  const SWIPE_UP_THRESHOLD_PX = 80;
  const SWIPE_X_THRESHOLD_PX = 68;

  const state = {
    ws: null,
    wsConnected: false,
    reconnectDelay: 1000,
    reconnectTimer: null,

    awake: false,
    query: 'Yapay Zeka',
    news: [],
    activeIndex: 0,
    projectedIndex: null,
    overlayMode: null, // null | 'news' | 'research' | 'video'
    videoMinimized: false,
    customVideoUrl: '/assets/demo.mp4',
    customVideoTitle: 'JARVIS Taktik Veri Akışı',

    clients: { hud: 0, remote: 1, watcher: 0 },
    localIp: location.hostname || '127.0.0.1',
    remoteUrl: location.origin + '/remote',

    recognition: null,
    isListening: false,
    wavSession: null,
    webSpeechFailed: false,
    guestTimer: null
  };

  // DOM References
  const dom = {
    shell: document.getElementById('starkpad-shell'),
    hostReadout: document.getElementById('host-readout'),
    btnWakeUp: document.getElementById('btn-wake-up'),
    wakeBtnLabel: document.getElementById('wake-btn-label'),
    wsStatusPill: document.getElementById('ws-status-pill'),
    wsStatusText: document.getElementById('ws-status-text'),
    hudStatusPill: document.getElementById('hud-status-pill'),
    hudStatusText: document.getElementById('hud-status-text'),
    hudModeTag: document.getElementById('hud-mode-tag'),

    guestBanner: document.getElementById('guest-alert-banner'),
    guestIcon: document.getElementById('guest-alert-icon'),
    guestTitle: document.getElementById('guest-alert-title'),
    guestMsg: document.getElementById('guest-alert-msg'),
    btnGuestDismiss: document.getElementById('btn-guest-dismiss'),

    topicSearchForm: document.getElementById('topic-search-form'),
    topicInput: document.getElementById('topic-input'),
    topicChips: document.getElementById('topic-chips'),

    btnVoicePtt: document.getElementById('btn-voice-ptt'),
    voiceBtnLabel: document.getElementById('voice-btn-label'),
    inlineCmdForm: document.getElementById('inline-cmd-form'),
    inlineCmdInput: document.getElementById('inline-cmd-input'),
    transcriptReadout: document.getElementById('transcript-readout'),
    transcriptText: document.getElementById('transcript-text'),
    transcriptIntent: document.getElementById('transcript-intent'),

    deckCounter: document.getElementById('deck-counter'),
    launchpadBay: document.getElementById('launchpad-bay'),
    trajectoryText: document.getElementById('trajectory-text'),
    launchpadCard: document.getElementById('launchpad-card'),
    lpSource: document.getElementById('lp-source'),
    lpPublished: document.getElementById('lp-published'),
    lpTitle: document.getElementById('lp-title'),
    lpSummary: document.getElementById('lp-summary'),
    btnLaunchpadThrow: document.getElementById('btn-launchpad-throw'),
    btnLaunchpadResearch: document.getElementById('btn-launchpad-research'),
    btnLaunchpadLink: document.getElementById('btn-launchpad-link'),

    researchPanel: document.getElementById('research-panel'),
    researchLlmBadge: document.getElementById('research-llm-badge'),
    researchTitle: document.getElementById('research-title'),
    researchAnalysis: document.getElementById('research-analysis'),
    btnResearchHide: document.getElementById('btn-research-hide'),

    deckTopicTitle: document.getElementById('deck-topic-title'),
    newsDeckList: document.getElementById('news-deck-list'),

    btnPrevCard: document.getElementById('btn-prev-card'),
    btnResearch: document.getElementById('btn-research'),
    btnNextCard: document.getElementById('btn-next-card'),
    btnVideoToggle: document.getElementById('btn-video-toggle'),
    videoBtnText: document.getElementById('video-btn-text'),
    btnVideoSheetOpen: document.getElementById('btn-video-sheet-open'),
    btnCloseOverlay: document.getElementById('btn-close-overlay'),

    videoSheetBackdrop: document.getElementById('video-sheet-backdrop'),
    btnVideoSheetClose: document.getElementById('btn-video-sheet-close'),
    customVideoUrl: document.getElementById('custom-video-url'),
    customVideoTitle: document.getElementById('custom-video-title'),
    videoSwipePad: document.getElementById('video-swipe-pad'),
    btnSendCustomVideo: document.getElementById('btn-send-custom-video'),
    btnSheetMinimizeVideo: document.getElementById('btn-sheet-minimize-video'),
    btnResetDemoVideo: document.getElementById('btn-reset-demo-video'),

    voiceSheetBackdrop: document.getElementById('voice-sheet-backdrop'),
    btnVoiceSheetClose: document.getElementById('btn-voice-sheet-close'),
    voiceLanNotice: document.getElementById('voice-lan-notice'),
    sheetCmdForm: document.getElementById('sheet-cmd-form'),
    sheetCmdInput: document.getElementById('sheet-cmd-input'),
    quickCmdGrid: document.getElementById('quick-cmd-grid'),
    originFlagValue: document.getElementById('origin-flag-value'),
    btnCopyOrigin: document.getElementById('btn-copy-origin'),

    toastContainer: document.getElementById('toast-container')
  };

  /* ========================================================================
     UTILITIES: HAPTICS, TOASTS, SAFE HTML ESCAPE
     ======================================================================== */
  function vibrate(pattern) {
    try {
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (_) {
      // Ignore on browsers that disallow vibration before interaction
    }
  }

  function showToast(message, icon) {
    if (!dom.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = 'stark-toast';
    const badge = document.createElement('span');
    badge.textContent = icon || '▲';
    badge.style.color = '#00e5ff';
    const textNode = document.createElement('span');
    textNode.textContent = message;
    toast.appendChild(badge);
    toast.appendChild(textNode);

    dom.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 220);
    }, 2100);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clampIndex(idx, len) {
    if (!len || len <= 0) return 0;
    return ((idx % len) + len) % len;
  }

  /* ========================================================================
     WEBSOCKET CONNECTION & PROTOCOL HANDLERS
     ======================================================================== */
  function getWsUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws/remote`;
  }

  function connectWebSocket() {
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }

    updateConnectionUI('connecting');

    let ws;
    try {
      ws = new WebSocket(getWsUrl());
    } catch (err) {
      scheduleReconnect();
      return;
    }

    state.ws = ws;

    ws.addEventListener('open', () => {
      state.wsConnected = true;
      state.reconnectDelay = 1000;
      updateConnectionUI('online');
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch (_) {
        return;
      }
      handleServerMessage(msg);
    });

    ws.addEventListener('close', () => {
      state.wsConnected = false;
      updateConnectionUI('connecting');
      scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      try {
        ws.close();
      } catch (_) {
        // Ignore close errors
      }
    });
  }

  function scheduleReconnect() {
    if (state.reconnectTimer) return;
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      state.reconnectDelay = Math.min(3500, Math.round(state.reconnectDelay * 1.4));
      connectWebSocket();
    }, state.reconnectDelay);
  }

  function sendWS(type, payload) {
    const envelope = {
      type: type,
      payload: payload || {}
    };

    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify(envelope));
      return true;
    }

    // Fallback via HTTP REST when socket is momentarily reconnecting
    if (type === 'VOICE_COMMAND' && payload && payload.text) {
      fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: payload.text })
      }).catch(() => {});
      return false;
    }
    if (type === 'FETCH_NEWS' && payload && payload.query) {
      fetch(`/api/news?q=${encodeURIComponent(payload.query)}&broadcast=true`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.items)) {
            applyNewsUpdate(data.query || payload.query, data.items, data.active_index ?? 0);
          }
        })
        .catch(() => {});
      return false;
    }

    showToast('Sunucuya yeniden bağlanılıyor...', '⚡');
    return false;
  }

  function handleServerMessage(msg) {
    if (!msg || !msg.type) return;
    const p = msg.payload || msg;

    switch (msg.type) {
      case 'STATE_SYNC': {
        if (typeof p.awake === 'boolean') {
          state.awake = p.awake;
        }
        if (p.local_ip) {
          state.localIp = p.local_ip;
        }
        if (p.remote_url) {
          state.remoteUrl = p.remote_url;
        }
        if (p.clients) {
          state.clients = p.clients;
        }
        if (overlayModeDefined(p)) {
          state.overlayMode = p.overlay_mode;
        }
        if (p.video_state && typeof p.video_state === 'object') {
          state.videoMinimized = Boolean(p.video_state.minimized);
        }

        const incomingNews = Array.isArray(p.news)
          ? p.news
          : Array.isArray(p.items)
            ? p.items
            : null;

        if (incomingNews) {
          state.news = normalizeNewsItems(incomingNews);
        }
        if (p.query) {
          state.query = p.query;
        }
        if (typeof p.active_index === 'number') {
          state.activeIndex = clampIndex(p.active_index, state.news.length);
        }

        renderHeaderStatus();
        syncTopicChips(state.query);
        renderLaunchpad();
        renderNewsDeck();
        renderVideoDockState();
        break;
      }

      case 'CLIENT_STATUS': {
        if (p.clients) {
          state.clients = p.clients;
        }
        if (p.local_ip) {
          state.localIp = p.local_ip;
        }
        if (p.remote_url) {
          state.remoteUrl = p.remote_url;
        }
        renderHeaderStatus();
        break;
      }

      case 'WAKE_UP': {
        state.awake = true;
        triggerEnergizeEffect();
        renderHeaderStatus();
        showToast('JARVIS Sistemleri Aktif', '⚡');
        break;
      }

      case 'NEWS_RESULTS': {
        const items = Array.isArray(p.items)
          ? p.items
          : Array.isArray(p.news)
            ? p.news
            : [];
        const query = p.query || state.query;
        const idx = typeof p.active_index === 'number' ? p.active_index : 0;
        applyNewsUpdate(query, items, idx);
        showToast(`${query}: ${items.length} haber senkronize edildi`, '📡');
        break;
      }

      case 'NAVIGATE_CARD': {
        const nextIdx = typeof p.active_index === 'number'
          ? p.active_index
          : typeof p.index === 'number'
            ? p.index
            : state.activeIndex;
        state.activeIndex = clampIndex(nextIdx, state.news.length);
        renderLaunchpad();
        renderNewsDeck({ scrollActiveIntoView: msg.sender !== 'remote' });
        break;
      }

      case 'SHOW_ON_HUD': {
        const itemType = p.item_type || 'news';
        state.overlayMode = itemType === 'video' ? 'video' : 'news';
        if (typeof p.index === 'number' && state.news.length > 0) {
          state.activeIndex = clampIndex(p.index, state.news.length);
          state.projectedIndex = state.activeIndex;
        }
        renderHeaderStatus();
        renderLaunchpad();
        renderNewsDeck();
        renderVideoDockState();
        break;
      }

      case 'RESEARCH_DETAIL': {
        state.overlayMode = 'research';
        if (typeof p.index === 'number' && state.news.length > 0) {
          state.activeIndex = clampIndex(p.index, state.news.length);
        }
        renderHeaderStatus();
        renderResearchDetail(p);
        renderLaunchpad();
        renderNewsDeck();
        break;
      }

      case 'PLAY_VIDEO': {
        state.overlayMode = 'video';
        state.videoMinimized = false;
        if (p.url) state.customVideoUrl = p.url;
        if (p.title) state.customVideoTitle = p.title;
        renderHeaderStatus();
        renderVideoDockState();
        break;
      }

      case 'MINIMIZE_VIDEO': {
        state.overlayMode = 'video';
        state.videoMinimized = typeof p.minimized === 'boolean' ? p.minimized : !state.videoMinimized;
        renderHeaderStatus();
        renderVideoDockState();
        break;
      }

      case 'CLOSE_OVERLAY': {
        state.overlayMode = null;
        state.videoMinimized = false;
        state.projectedIndex = null;
        dom.researchPanel.hidden = true;
        renderHeaderStatus();
        renderNewsDeck();
        renderVideoDockState();
        break;
      }

      case 'GUEST_DETECTED': {
        showGuestAlert(p);
        break;
      }

      case 'TRANSCRIPT': {
        if (p.text) {
          showTranscriptFeedback(p.text, p.intent);
        }
        break;
      }

      case 'SPEAK': {
        if (p.text && dom.transcriptReadout.hidden) {
          showTranscriptFeedback(p.text, 'JARVIS');
        }
        break;
      }

      default:
        break;
    }
  }

  function overlayModeDefined(p) {
    return Object.prototype.hasOwnProperty.call(p, 'overlay_mode');
  }

  function normalizeNewsItems(items) {
    return items.map((item, idx) => ({
      id: item.id || `news-${idx}`,
      index: typeof item.index === 'number' ? item.index : idx,
      title: item.title || 'Başlıksız Haber',
      source: item.source || 'Google Haberler',
      published: item.published || '',
      link: item.link || '#',
      summary: item.summary || item.title || ''
    }));
  }

  function applyNewsUpdate(query, items, activeIdx) {
    state.query = query;
    state.news = normalizeNewsItems(items);
    state.activeIndex = clampIndex(activeIdx, state.news.length);
    state.projectedIndex = null;
    syncTopicChips(query);
    renderLaunchpad();
    renderNewsDeck();
  }

  /* ========================================================================
     UI RENDERERS
     ======================================================================== */
  function updateConnectionUI(status) {
    dom.wsStatusPill.classList.remove('is-online', 'is-connecting');
    if (status === 'online') {
      dom.wsStatusPill.classList.add('is-online');
      dom.wsStatusText.textContent = 'BAĞLI';
    } else {
      dom.wsStatusPill.classList.add('is-connecting');
      dom.wsStatusText.textContent = 'BAĞLANIYOR';
    }
    renderHeaderStatus();
  }

  function renderHeaderStatus() {
    // Host subtitle
    if (state.localIp) {
      dom.hostReadout.textContent = `WIFI LINK // ${state.localIp}:${location.port || '8000'}`;
    }

    // Wake button state
    dom.shell.classList.toggle('is-awake', state.awake);
    dom.btnWakeUp.classList.toggle('is-awake', state.awake);
    dom.wakeBtnLabel.textContent = state.awake ? 'SİSTEM AKTİF' : 'JARVIS UYANDIR';

    // Active PC HUD counter
    const hudCount = Number(state.clients && state.clients.hud) || 0;
    if (hudCount > 0) {
      dom.hudStatusPill.classList.add('is-hud-active');
      dom.hudStatusText.textContent = hudCount > 1 ? `PC HUD: AKTİF (${hudCount})` : 'PC HUD: AKTİF';
    } else {
      dom.hudStatusPill.classList.remove('is-hud-active');
      dom.hudStatusText.textContent = state.wsConnected ? 'PC HUD: AKTİF (BEKLEMEDE)' : 'PC HUD: BEKLENİYOR';
    }

    // Mode tag
    const modeMap = {
      news: 'MOD: HABER VİTRİNİ',
      research: 'MOD: DETAY ANALİZ',
      video: state.videoMinimized ? 'MOD: VİDEO (KÜÇÜK)' : 'MOD: VİDEO AÇIK'
    };
    dom.hudModeTag.textContent = modeMap[state.overlayMode] || 'MOD: BEKLEMEDE';
  }

  function triggerEnergizeEffect() {
    dom.shell.classList.remove('is-energizing');
    void dom.shell.offsetWidth;
    dom.shell.classList.add('is-energizing');
    vibrate([25, 35, 35]);
  }

  function syncTopicChips(query) {
    if (!query) return;
    const normalized = query.trim().toLocaleLowerCase('tr-TR');
    const chips = dom.topicChips.querySelectorAll('.topic-chip');
    chips.forEach((chip) => {
      const chipTopic = (chip.dataset.topic || '').trim().toLocaleLowerCase('tr-TR');
      chip.classList.toggle('is-active', chipTopic === normalized || normalized.includes(chipTopic));
    });
    dom.deckTopicTitle.textContent = `📡 HABER DESTESİ // ${query.toLocaleUpperCase('tr-TR')}`;
  }

  function getActiveCard() {
    if (!state.news.length) return null;
    const idx = clampIndex(state.activeIndex, state.news.length);
    return state.news[idx] || null;
  }

  function renderLaunchpad() {
    const card = getActiveCard();
    if (!card) {
      dom.deckCounter.textContent = '0 / 0';
      dom.lpSource.textContent = 'VERİ BEKLENİYOR';
      dom.lpPublished.textContent = '—';
      dom.lpTitle.textContent = 'Güncel haber akışı bekleniyor...';
      dom.lpSummary.textContent = 'Yukarıdan bir konu seçerek Google Haberler RSS akışını anında çağırabilirsiniz.';
      dom.btnLaunchpadLink.href = '#';
      return;
    }

    const total = state.news.length;
    const pos = clampIndex(state.activeIndex, total) + 1;
    dom.deckCounter.textContent = `KART ${String(pos).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    dom.lpSource.textContent = card.source || 'Google Haberler';
    dom.lpPublished.textContent = card.published || 'Güncel';
    dom.lpTitle.textContent = card.title;
    dom.lpSummary.textContent = card.summary || card.title;
    dom.btnLaunchpadLink.href = card.link || '#';
  }

  function renderNewsDeck(options) {
    const opts = options || {};
    if (!state.news.length) {
      dom.newsDeckList.innerHTML =
        '<div class="empty-deck-notice">Haber kartları yükleniyor... Konu çiplerine dokunarak yeni akış çekebilirsiniz.</div>';
      return;
    }

    const activeIdx = clampIndex(state.activeIndex, state.news.length);
    const fragment = document.createDocumentFragment();

    state.news.forEach((card, idx) => {
      const isActive = idx === activeIdx;
      const isProjected = idx === state.projectedIndex && state.overlayMode === 'news';

      const row = document.createElement('article');
      row.className = 'deck-card' + (isActive ? ' is-active' : '') + (isProjected ? ' is-projected' : '');
      row.dataset.index = String(idx);

      const badgeHtml = isProjected
        ? '<span class="deck-hud-indicator">▲ HUD EKRANINDA</span>'
        : isActive
          ? '<span class="deck-hud-indicator">● PC HUD SEÇİLİ</span>'
          : '';

      row.innerHTML = `
        <div class="deck-card-main" data-role="select-card">
          <div class="deck-card-header">
            <span class="deck-index-tag">#${String(idx + 1).padStart(2, '0')} // ${escapeHtml(card.source)}</span>
            ${badgeHtml}
          </div>
          <h3 class="deck-card-title">${escapeHtml(card.title)}</h3>
          <p class="deck-card-summary">${escapeHtml(card.summary)}</p>
          <div class="deck-card-footer">
            <span class="deck-source-meta">${escapeHtml(card.published || 'Güncel Akış')}</span>
            <button type="button" class="btn-card-throw" data-role="throw-card" data-index="${idx}">
              HUD'a Fırlat ▲
            </button>
          </div>
        </div>
        <div class="card-flick-rail" data-role="flick-rail" data-index="${idx}" title="Yukarı kaydırarak HUD'a fırlat">
          <strong>▲</strong>
          <span>FIRLAT</span>
        </div>
      `;

      // Select card into Launchpad + sync PC HUD carousel on tap
      const mainArea = row.querySelector('[data-role="select-card"]');
      mainArea.addEventListener('click', (e) => {
        if (e.target.closest('[data-role="throw-card"]')) return;
        selectCardByIndex(idx);
      });

      // Explicit "HUD'a Fırlat ▲" button on EVERY card
      const throwBtn = row.querySelector('[data-role="throw-card"]');
      throwBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.activeIndex = idx;
        launchCardToHud(card, { animateLaunchpad: true, rowEl: row });
      });

      // Dedicated swipe-up flick rail on each card (zero scroll conflict)
      const flickRail = row.querySelector('[data-role="flick-rail"]');
      bindVerticalFlickLaunch(flickRail, row, () => {
        state.activeIndex = idx;
        launchCardToHud(card, { animateLaunchpad: true, rowEl: row });
      });

      fragment.appendChild(row);
    });

    dom.newsDeckList.innerHTML = '';
    dom.newsDeckList.appendChild(fragment);

    if (opts.scrollActiveIntoView) {
      const activeEl = dom.newsDeckList.querySelector('.deck-card.is-active');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  function renderResearchDetail(p) {
    const item = p.item || getActiveCard() || {};
    const usedLlm = Boolean(p.used_llm);
    dom.researchLlmBadge.textContent = usedLlm ? 'OLLAMA YEREL LLM' : 'RSS HIZLI ÖZET';
    dom.researchLlmBadge.classList.toggle('is-ollama', usedLlm);
    dom.researchTitle.textContent = item.title || 'Haber İstihbarat Özeti';
    dom.researchAnalysis.textContent = p.analysis || item.summary || 'Özet hazırlandı.';
    dom.researchPanel.hidden = false;
    dom.researchPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderVideoDockState() {
    const isVideoOpen = state.overlayMode === 'video';
    dom.btnVideoToggle.classList.toggle('is-playing', isVideoOpen);
    if (!isVideoOpen) {
      dom.videoBtnText.textContent = '🎬 Video Aç';
    } else if (state.videoMinimized) {
      dom.videoBtnText.textContent = '🎬 Videoyu Büyüt';
    } else {
      dom.videoBtnText.textContent = '🗕 Video Küçült';
    }
  }

  function showGuestAlert(p) {
    const rawLabel = String(p.label || 'guest').toLowerCase();
    let labelTr = 'Misafir Algılandı';
    let icon = '🚨';
    if (rawLabel.includes('cat') || rawLabel.includes('kedi')) {
      labelTr = 'Kedi Algılandı';
      icon = '🐾';
    } else if (rawLabel.includes('person') || rawLabel.includes('kisi') || rawLabel.includes('insan')) {
      labelTr = 'Kişi Algılandı';
      icon = '👤';
    }

    let confSuffix = '';
    if (typeof p.confidence === 'number') {
      const pct = p.confidence <= 1 ? Math.round(p.confidence * 100) : Math.round(p.confidence);
      confSuffix = ` (%${pct})`;
    }

    dom.guestIcon.textContent = icon;
    dom.guestTitle.textContent = `UYARI: ${labelTr.toLocaleUpperCase('tr-TR')}${confSuffix}`;
    dom.guestMsg.textContent = p.message || 'Sanırım bir misafirimiz var.';
    dom.guestBanner.hidden = false;

    vibrate([50, 40, 60]);

    if (state.guestTimer) clearTimeout(state.guestTimer);
    state.guestTimer = setTimeout(() => {
      dom.guestBanner.hidden = true;
    }, 10000);
  }

  function showTranscriptFeedback(text, intent) {
    dom.transcriptReadout.hidden = false;
    dom.transcriptText.textContent = `“${text}”`;
    dom.transcriptIntent.textContent = intent ? `[${intent}]` : '';
  }

  /* ========================================================================
     TACTILE ACTIONS & 60FPS SWIPE-UP LAUNCH PHYSICS
     ======================================================================== */
  function selectCardByIndex(idx) {
    if (!state.news.length) return;
    state.activeIndex = clampIndex(idx, state.news.length);
    vibrate(15);
    renderLaunchpad();
    renderNewsDeck();
    sendWS('NAVIGATE_CARD', { index: state.activeIndex });
  }

  function navigateCard(direction) {
    if (state.news.length > 0) {
      const delta = direction === 'left' ? -1 : 1;
      state.activeIndex = clampIndex(state.activeIndex + delta, state.news.length);
      renderLaunchpad();
      renderNewsDeck();
    }
    vibrate(18);
    sendWS('NAVIGATE_CARD', { direction: direction });
  }

  function launchCardToHud(card, options) {
    const targetCard = card || getActiveCard();
    if (!targetCard) {
      showToast('Fırlatılacak aktif haber kartı yok', '⚠');
      return;
    }

    const opts = options || {};
    const cardIndex = typeof targetCard.index === 'number' ? targetCard.index : state.activeIndex;

    state.activeIndex = clampIndex(cardIndex, Math.max(1, state.news.length));
    state.projectedIndex = state.activeIndex;
    state.overlayMode = 'news';

    // Haptic launch impulse (35ms per spec)
    vibrate(35);

    // Send exact SHOW_ON_HUD WebSocket payload
    sendWS('SHOW_ON_HUD', {
      item_type: 'news',
      index: cardIndex,
      item: targetCard
    });

    // Crisp confirmation toast
    showToast('PC HUD Ekranına Gönderildi', '▲');

    // Animate upward launch off-screen
    if (opts.animateLaunchpad && dom.launchpadCard) {
      dom.launchpadCard.classList.remove('is-dragging');
      dom.launchpadCard.classList.add('is-launching');
      dom.launchpadBay.style.setProperty('--launch-progress', '1');

      setTimeout(() => {
        dom.launchpadCard.classList.remove('is-launching');
        dom.launchpadCard.style.transform = '';
        dom.launchpadBay.style.setProperty('--launch-progress', '0');
        dom.launchpadBay.classList.remove('is-armed');
        dom.trajectoryText.textContent = '▲ MONİTÖRE FIRLATMAK İÇİN YUKARI KAYDIR';
        renderHeaderStatus();
        renderLaunchpad();
        renderNewsDeck();
      }, 330);
    } else {
      renderHeaderStatus();
      renderLaunchpad();
      renderNewsDeck();
    }
  }

  /**
   * Binds 60fps Touch Events (touchstart/touchmove/touchend) AND Pointer/Mouse Events
   * to the Launchpad active card for upward throw (> 80px) + horizontal card cycling.
   */
  function initLaunchpadGesture() {
    const cardEl = dom.launchpadCard;
    const bayEl = dom.launchpadBay;
    if (!cardEl || !bayEl) return;

    const gesture = {
      active: false,
      source: null, // 'touch' | 'pointer' | 'mouse'
      startX: 0,
      startY: 0,
      dx: 0,
      dy: 0,
      armed: false,
      rafId: 0
    };

    function applyDragFrame() {
      gesture.rafId = 0;
      if (!gesture.active) return;

      const upwardPx = Math.max(0, -gesture.dy);
      const dampedY = gesture.dy < 0 ? gesture.dy : gesture.dy * 0.25;
      const dampedX = gesture.dx * 0.35;
      const scale = (1 + Math.min(0.055, upwardPx / 1400)).toFixed(4);
      const progress = Math.min(1, upwardPx / SWIPE_UP_THRESHOLD_PX);

      cardEl.style.transform = `translateY(${dampedY.toFixed(1)}px) translateX(${dampedX.toFixed(1)}px) scale(${scale})`;
      bayEl.style.setProperty('--launch-progress', progress.toFixed(3));

      const shouldArm = upwardPx > SWIPE_UP_THRESHOLD_PX;
      if (shouldArm !== gesture.armed) {
        gesture.armed = shouldArm;
        bayEl.classList.toggle('is-armed', shouldArm);
        dom.trajectoryText.textContent = shouldArm
          ? "▲ HEDEF KİLİTLENDİ — BIRAKINCA HUD'A FIRLAT!"
          : '▲ MONİTÖRE FIRLATMAK İÇİN YUKARI KAYDIR';
        if (shouldArm) vibrate(15);
      }
    }

    function beginDrag(source, clientX, clientY, target) {
      if (gesture.active) return false;
      if (target && target.closest('button, a, input')) return false;

      gesture.active = true;
      gesture.source = source;
      gesture.startX = clientX;
      gesture.startY = clientY;
      gesture.dx = 0;
      gesture.dy = 0;
      gesture.armed = false;

      cardEl.classList.remove('is-launching');
      cardEl.classList.add('is-dragging');
      return true;
    }

    function moveDrag(source, clientX, clientY) {
      if (!gesture.active || gesture.source !== source) return;
      gesture.dx = clientX - gesture.startX;
      gesture.dy = clientY - gesture.startY;
      if (!gesture.rafId) {
        gesture.rafId = requestAnimationFrame(applyDragFrame);
      }
    }

    function finishDrag(source, cancelled) {
      if (!gesture.active || gesture.source !== source) return;
      if (gesture.rafId) {
        cancelAnimationFrame(gesture.rafId);
        gesture.rafId = 0;
      }

      const finalDx = gesture.dx;
      const finalDy = gesture.dy;
      gesture.active = false;
      gesture.source = null;
      cardEl.classList.remove('is-dragging');

      const upwardPx = -finalDy;
      if (!cancelled && upwardPx > SWIPE_UP_THRESHOLD_PX) {
        launchCardToHud(getActiveCard(), { animateLaunchpad: true });
        return;
      }

      // Horizontal swipe left / right on Launchpad cycles cards
      if (!cancelled && Math.abs(finalDx) > SWIPE_X_THRESHOLD_PX && Math.abs(finalDx) > Math.abs(finalDy) * 1.25) {
        navigateCard(finalDx < 0 ? 'right' : 'left');
      }

      // Smooth spring snap-back
      cardEl.style.transform = '';
      bayEl.style.setProperty('--launch-progress', '0');
      bayEl.classList.remove('is-armed');
      dom.trajectoryText.textContent = '▲ MONİTÖRE FIRLATMAK İÇİN YUKARI KAYDIR';
    }

    // 1. Native Touch Events (Mobile Safari / Chrome + synthetic TouchEvent tests)
    cardEl.addEventListener(
      'touchstart',
      (e) => {
        if (!e.touches || !e.touches.length) return;
        const t = e.touches[0];
        beginDrag('touch', t.clientX, t.clientY, e.target);
      },
      { passive: true }
    );

    cardEl.addEventListener(
      'touchmove',
      (e) => {
        if (!gesture.active || gesture.source !== 'touch' || !e.touches.length) return;
        if (e.cancelable) e.preventDefault();
        const t = e.touches[0];
        moveDrag('touch', t.clientX, t.clientY);
      },
      { passive: false }
    );

    cardEl.addEventListener('touchend', () => finishDrag('touch', false));
    cardEl.addEventListener('touchcancel', () => finishDrag('touch', true));

    // 2. Pointer Events for Desktop Mouse / Stylus Drag Testing
    if (window.PointerEvent) {
      cardEl.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return; // Handled by Touch Events above
        if (e.button !== undefined && e.button !== 0) return;
        if (beginDrag('pointer', e.clientX, e.clientY, e.target)) {
          try {
            cardEl.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      });

      cardEl.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        moveDrag('pointer', e.clientX, e.clientY);
      });

      cardEl.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'touch') return;
        finishDrag('pointer', false);
      });

      cardEl.addEventListener('pointercancel', (e) => {
        if (e.pointerType === 'touch') return;
        finishDrag('pointer', true);
      });
    } else {
      // Fallback Mouse Events
      cardEl.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        beginDrag('mouse', e.clientX, e.clientY, e.target);
      });
      window.addEventListener('mousemove', (e) => moveDrag('mouse', e.clientX, e.clientY));
      window.addEventListener('mouseup', () => finishDrag('mouse', false));
    }
  }

  /**
   * Reusable upward flick helper for individual deck card rails & video launch pad
   */
  function bindVerticalFlickLaunch(handleEl, visualEl, onLaunch) {
    if (!handleEl || !visualEl) return;
    let startY = null;
    let currentDy = 0;
    let activeSource = null;

    function updateVisual(dy) {
      const clamped = Math.min(18, Math.max(-120, dy));
      visualEl.style.transform = `translateY(${clamped}px) scale(${(1 + Math.max(0, -clamped) / 1800).toFixed(3)})`;
    }

    function endVisual(source, cancelled) {
      if (activeSource !== source) return;
      const shouldFire = !cancelled && -currentDy > SWIPE_UP_THRESHOLD_PX;
      activeSource = null;
      startY = null;
      currentDy = 0;
      visualEl.style.transform = '';
      if (shouldFire) {
        onLaunch();
      }
    }

    handleEl.addEventListener(
      'touchstart',
      (e) => {
        if (!e.touches.length) return;
        activeSource = 'touch';
        startY = e.touches[0].clientY;
        currentDy = 0;
      },
      { passive: true }
    );

    handleEl.addEventListener(
      'touchmove',
      (e) => {
        if (activeSource !== 'touch' || startY === null || !e.touches.length) return;
        if (e.cancelable) e.preventDefault();
        currentDy = e.touches[0].clientY - startY;
        updateVisual(currentDy);
      },
      { passive: false }
    );

    handleEl.addEventListener('touchend', () => endVisual('touch', false));
    handleEl.addEventListener('touchcancel', () => endVisual('touch', true));

    if (window.PointerEvent) {
      handleEl.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return;
        activeSource = 'pointer';
        startY = e.clientY;
        currentDy = 0;
        try {
          handleEl.setPointerCapture(e.pointerId);
        } catch (_) {}
      });
      handleEl.addEventListener('pointermove', (e) => {
        if (activeSource !== 'pointer' || startY === null) return;
        currentDy = e.clientY - startY;
        updateVisual(currentDy);
      });
      handleEl.addEventListener('pointerup', () => endVisual('pointer', false));
      handleEl.addEventListener('pointercancel', () => endVisual('pointer', true));
    }
  }

  /* ========================================================================
     4. ERGONOMIC VOICE + TOUCH COMMAND SUPPORT (HTTP LAN SAFE + WAV FALLBACK)
     ======================================================================== */
  function isLocalOrSecureOrigin() {
    if (window.isSecureContext) return true;
    const h = location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  }

  function canCaptureUserMediaAudio() {
    return Boolean(
      isLocalOrSecureOrigin() &&
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function'
    );
  }

  function sendVoiceTextCommand(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    vibrate(20);
    sendWS('VOICE_COMMAND', { text: text });
    showTranscriptFeedback(text, 'GÖNDERİLDİ');
    showToast(`Komut gönderildi: “${text}”`, '🎤');
  }

  function openVoiceCommandSheet(reasonText) {
    if (reasonText) {
      dom.voiceLanNotice.innerHTML = reasonText;
    }
    dom.originFlagValue.textContent = location.origin;
    dom.voiceSheetBackdrop.hidden = false;
    setTimeout(() => {
      dom.sheetCmdInput.focus();
    }, 80);
  }

  function encodeRemoteMono16kWav(float32Chunks, inputSampleRate) {
    if (!Array.isArray(float32Chunks) || !float32Chunks.length) return null;
    let totalLen = 0;
    for (let i = 0; i < float32Chunks.length; i++) {
      totalLen += float32Chunks[i].length;
    }
    if (!totalLen) return null;

    const merged = new Float32Array(totalLen);
    let pos = 0;
    for (let i = 0; i < float32Chunks.length; i++) {
      merged.set(float32Chunks[i], pos);
      pos += float32Chunks[i].length;
    }

    const targetRate = 16000;
    const srcRate = inputSampleRate || 48000;
    let resampled;
    if (srcRate === targetRate) {
      resampled = merged;
    } else {
      const ratio = srcRate / targetRate;
      const outLen = Math.max(1, Math.round(merged.length / ratio));
      resampled = new Float32Array(outLen);
      let outIdx = 0;
      let inIdx = 0;
      while (outIdx < outLen) {
        const nextInIdx = Math.min(merged.length, Math.round((outIdx + 1) * ratio));
        let sum = 0;
        let count = 0;
        for (let i = inIdx; i < nextInIdx; i++) {
          sum += merged[i];
          count++;
        }
        resampled[outIdx] = count > 0 ? sum / count : (merged[inIdx] || 0);
        outIdx++;
        inIdx = nextInIdx;
      }
    }

    let maxAbs = 0;
    for (let i = 0; i < resampled.length; i++) {
      const a = Math.abs(resampled[i]);
      if (a > maxAbs) maxAbs = a;
    }
    const gain = maxAbs >= 0.008 && maxAbs < 0.48 ? Math.min(6.0, 0.76 / maxAbs) : 1.0;

    const pcmBytes = resampled.length * 2;
    const buffer = new ArrayBuffer(44 + pcmBytes);
    const view = new DataView(buffer);
    const writeAscii = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + pcmBytes, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(36, 'data');
    view.setUint32(40, pcmBytes, true);

    let offset = 44;
    for (let i = 0; i < resampled.length; i++) {
      const s = Math.max(-1, Math.min(1, resampled[i] * gain));
      view.setInt16(offset, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
      offset += 2;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  }

  async function finishRemoteWavRecording(reason) {
    const sess = state.wavSession;
    if (!sess || sess.finished) return;
    sess.finished = true;
    state.wavSession = null;
    state.isListening = false;

    if (sess.processor) {
      sess.processor.onaudioprocess = null;
      try {
        sess.processor.disconnect();
      } catch (_) {}
    }
    if (sess.source) {
      try {
        sess.source.disconnect();
      } catch (_) {}
    }
    if (sess.zeroGain) {
      try {
        sess.zeroGain.disconnect();
      } catch (_) {}
    }
    if (sess.stream) {
      sess.stream.getTracks().forEach((t) => t.stop());
    }
    if (sess.ctx && typeof sess.ctx.close === 'function') {
      sess.ctx.close().catch(() => {});
    }

    dom.btnVoicePtt.classList.remove('is-listening');
    dom.voiceBtnLabel.textContent = 'Sesli Komut';

    if (reason === 'no-speech' && !sess.speechDetected) {
      showToast('Ses algılanmadı, tekrar deneyin', '🎤');
      return;
    }

    const wavBlob = encodeRemoteMono16kWav(sess.chunks, sess.sampleRate);
    if (!wavBlob || wavBlob.size <= 1600) {
      showToast('Ses kaydı çok kısa, tekrar deneyin', '🎤');
      return;
    }

    dom.voiceBtnLabel.textContent = 'Çözümleniyor...';
    showTranscriptFeedback('Ses çözümleniyor...', 'STT');

    try {
      const formData = new FormData();
      formData.append('audio', wavBlob, 'remote_cmd.wav');
      const res = await fetch('/api/stt?execute=false', {
        method: 'POST',
        body: formData
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.ok && data.text && String(data.text).trim()) {
        sendVoiceTextCommand(String(data.text).trim());
      } else {
        showTranscriptFeedback(
          (data && data.error) ? data.error : 'Ses net anlaşılamadı',
          'TEKRAR DENEYİN'
        );
        showToast('Ses net anlaşılamadı, tekrar deneyin', '🎤');
      }
    } catch (_) {
      showToast('STT servisine ulaşılamadı, hızlı komut panelini kullanın', '🎤');
    } finally {
      dom.voiceBtnLabel.textContent = 'Sesli Komut';
    }
  }

  async function startRemoteWavRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const zeroGain = ctx.createGain();
      zeroGain.gain.value = 0;

      const startedAt = performance.now();
      const sess = {
        stream: stream,
        ctx: ctx,
        source: source,
        processor: processor,
        zeroGain: zeroGain,
        sampleRate: ctx.sampleRate || 48000,
        chunks: [],
        startedAt: startedAt,
        lastVoiceAt: startedAt,
        voiceFrames: 0,
        speechDetected: false,
        finished: false
      };

      processor.onaudioprocess = (ev) => {
        if (sess.finished) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        sess.chunks.push(copy);

        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < copy.length; i++) {
          const s = copy[i];
          sumSq += s * s;
          const abs = Math.abs(s);
          if (abs > peak) peak = abs;
        }
        const rms = Math.sqrt(sumSq / copy.length);
        const now = performance.now();

        if (rms >= 0.012 || peak >= 0.045) {
          sess.voiceFrames += 1;
          sess.lastVoiceAt = now;
          if (sess.voiceFrames >= 2) {
            sess.speechDetected = true;
          }
        } else {
          sess.voiceFrames = 0;
        }

        const elapsed = now - sess.startedAt;
        if (sess.speechDetected && now - sess.lastVoiceAt >= 1100) {
          finishRemoteWavRecording('silence');
        } else if (elapsed >= 8000) {
          finishRemoteWavRecording('max-duration');
        } else if (!sess.speechDetected && elapsed >= 5500) {
          finishRemoteWavRecording('no-speech');
        }
      };

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(ctx.destination);

      state.wavSession = sess;
      state.isListening = true;
      dom.btnVoicePtt.classList.add('is-listening');
      dom.voiceBtnLabel.textContent = 'Dinleniyor...';
      vibrate(25);
      showTranscriptFeedback('Dinleniyor (Türkçe konuşun, bitince dokunun)...', 'MİKROFON');
    } catch (err) {
      state.isListening = false;
      dom.btnVoicePtt.classList.remove('is-listening');
      dom.voiceBtnLabel.textContent = 'Sesli Komut';
      openVoiceCommandSheet(
        `<strong>Mikrofon Erişimi Kısıtlı (${escapeHtml((err && err.name) || 'izin yok')}):</strong> PC Ana Ekran (HUD) mikrofonu varsayılan olarak aktiftir. Telefon üzerinden anında hazır komut seçebilir veya metin komutu gönderebilirsiniz.`
      );
    }
  }

  function handleVoiceButtonTap() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

    // Toggle off if already recording (WAV or Web Speech)
    if (state.isListening) {
      if (state.wavSession) {
        finishRemoteWavRecording('manual');
        return;
      }
      if (state.recognition) {
        try {
          state.recognition.stop();
        } catch (_) {}
        return;
      }
    }

    // Check HTTP LAN insecure origin restriction
    if (!isLocalOrSecureOrigin()) {
      openVoiceCommandSheet(
        `<strong>HTTP Yerel Ağ Koruması:</strong> Mobil tarayıcılar güvenlik gereği <code>${escapeHtml(location.origin)}</code> bağlantısında mikrofon iznini kısıtlar. <strong>PC Ana Ekran (HUD) mikrofonu varsayılan olarak aktiftir!</strong> Aşağıdan tek dokunuşla veya yazarak komut gönderebilirsiniz.`
      );
      return;
    }

    // Browser without Web Speech API (Firefox / Brave / Safari) on secure/localhost origin -> 16kHz WAV -> /api/stt
    if (!SpeechRec || state.webSpeechFailed) {
      if (canCaptureUserMediaAudio()) {
        startRemoteWavRecording();
      } else {
        openVoiceCommandSheet();
      }
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'tr-TR';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      let latestTranscript = '';
      let finalSent = false;

      rec.onstart = () => {
        state.isListening = true;
        latestTranscript = '';
        finalSent = false;
        dom.btnVoicePtt.classList.add('is-listening');
        dom.voiceBtnLabel.textContent = 'Dinleniyor...';
        vibrate(25);
        showTranscriptFeedback('Dinleniyor (Türkçe konuşun)...', 'MİKROFON');
      };

      rec.onresult = (event) => {
        let interim = '';
        let finalStr = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalStr += piece;
          } else {
            interim += piece;
          }
        }
        latestTranscript = (finalStr || interim).trim();
        if (latestTranscript) {
          showTranscriptFeedback(latestTranscript, finalStr ? 'ALGILANDI' : 'DİNLENİYOR');
        }
        if (finalStr.trim()) {
          finalSent = true;
          sendVoiceTextCommand(finalStr.trim());
        }
      };

      rec.onerror = (err) => {
        state.isListening = false;
        dom.btnVoicePtt.classList.remove('is-listening');
        dom.voiceBtnLabel.textContent = 'Sesli Komut';
        const code = err && err.error ? err.error : '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          if (code === 'service-not-allowed' && canCaptureUserMediaAudio()) {
            state.webSpeechFailed = true;
            startRemoteWavRecording();
            return;
          }
          openVoiceCommandSheet(
            `<strong>Mikrofon Erişimi Kısıtlı (${escapeHtml(code)}):</strong> PC Ana Ekran (HUD) mikrofonu varsayılan olarak aktiftir. Telefon üzerinden anında hazır komut seçebilir veya metin komutu gönderebilirsiniz.`
          );
        } else if ((code === 'network' || code === 'audio-capture') && canCaptureUserMediaAudio()) {
          state.webSpeechFailed = true;
          startRemoteWavRecording();
        } else if (code !== 'aborted') {
          showToast('Ses algılanamadı, hızlı komut panelini kullanabilirsiniz', '🎤');
        }
      };

      rec.onend = () => {
        state.isListening = false;
        dom.btnVoicePtt.classList.remove('is-listening');
        dom.voiceBtnLabel.textContent = 'Sesli Komut';

        // Flush short interim command ("uyan", "kapat", "videoyu aç") if onend fired before isFinal
        if (!finalSent && latestTranscript.trim()) {
          finalSent = true;
          sendVoiceTextCommand(latestTranscript.trim());
        }
      };

      state.recognition = rec;
      rec.start();
    } catch (_) {
      if (canCaptureUserMediaAudio()) {
        state.webSpeechFailed = true;
        startRemoteWavRecording();
      } else {
        openVoiceCommandSheet();
      }
    }
  }

  /* ========================================================================
     EVENT WIRING
     ======================================================================== */
  function bindUIEvents() {
    // 1. Wake Up Power Button
    dom.btnWakeUp.addEventListener('click', () => {
      state.awake = true;
      triggerEnergizeEffect();
      renderHeaderStatus();
      sendWS('WAKE_UP', {});
      showToast('JARVIS Uyandırma Sinyali Gönderildi', '⚡');
    });

    // Guest Alert Dismiss
    dom.btnGuestDismiss.addEventListener('click', () => {
      dom.guestBanner.hidden = true;
    });

    // Topic Search Bar
    dom.topicSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const topic = dom.topicInput.value.trim();
      if (!topic) return;
      vibrate(20);
      syncTopicChips(topic);
      sendWS('FETCH_NEWS', { query: topic });
      showToast(`“${topic}” haberleri çağrılıyor...`, '📡');
      dom.topicInput.blur();
    });

    // Preset Turkish Topic Chips
    dom.topicChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.topic-chip');
      if (!chip) return;
      const topic = chip.dataset.topic;
      if (!topic) return;
      vibrate(18);
      dom.topicInput.value = '';
      syncTopicChips(topic);
      sendWS('FETCH_NEWS', { query: topic });
      showToast(`“${topic}” haberleri getiriliyor...`, '📡');
    });

    // Voice PTT & Inline Zero-Permission Text Command
    dom.btnVoicePtt.addEventListener('click', handleVoiceButtonTap);

    dom.inlineCmdForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = dom.inlineCmdInput.value.trim();
      if (!text) return;
      sendVoiceTextCommand(text);
      dom.inlineCmdInput.value = '';
      dom.inlineCmdInput.blur();
    });

    // Launchpad Explicit Buttons
    dom.btnLaunchpadThrow.addEventListener('click', () => {
      launchCardToHud(getActiveCard(), { animateLaunchpad: true });
    });

    dom.btnLaunchpadResearch.addEventListener('click', () => {
      triggerResearchForActiveCard();
    });

    // Research Panel Hide
    dom.btnResearchHide.addEventListener('click', () => {
      dom.researchPanel.hidden = true;
    });

    // Sticky Bottom Tactical Dock Controls
    dom.btnPrevCard.addEventListener('click', () => navigateCard('left'));
    dom.btnNextCard.addEventListener('click', () => navigateCard('right'));

    dom.btnResearch.addEventListener('click', () => {
      triggerResearchForActiveCard();
    });

    dom.btnVideoToggle.addEventListener('click', () => {
      vibrate(22);
      if (state.overlayMode === 'video' && !state.videoMinimized) {
        state.videoMinimized = true;
        sendWS('MINIMIZE_VIDEO', {});
        showToast('HUD Video Küçültüldü', '🗕');
      } else {
        state.overlayMode = 'video';
        state.videoMinimized = false;
        sendWS('PLAY_VIDEO', {
          url: state.customVideoUrl || '/assets/demo.mp4',
          title: state.customVideoTitle || 'JARVIS Taktik Veri Akışı'
        });
        showToast('Video PC HUD Ekranında Açıldı', '🎬');
      }
      renderHeaderStatus();
      renderVideoDockState();
    });

    dom.btnCloseOverlay.addEventListener('click', () => {
      vibrate([20, 25]);
      state.overlayMode = null;
      state.videoMinimized = false;
      state.projectedIndex = null;
      dom.researchPanel.hidden = true;
      sendWS('CLOSE_OVERLAY', {});
      renderHeaderStatus();
      renderNewsDeck();
      renderVideoDockState();
      showToast('PC HUD Ekranı Temizlendi', '↩');
    });

    // Custom Video URL Sheet Controls
    dom.btnVideoSheetOpen.addEventListener('click', () => {
      dom.customVideoUrl.value = state.customVideoUrl || '/assets/demo.mp4';
      dom.customVideoTitle.value = state.customVideoTitle || 'JARVIS Taktik Veri Akışı';
      dom.videoSheetBackdrop.hidden = false;
    });

    dom.btnVideoSheetClose.addEventListener('click', () => {
      dom.videoSheetBackdrop.hidden = true;
    });

    dom.videoSheetBackdrop.addEventListener('click', (e) => {
      if (e.target === dom.videoSheetBackdrop) {
        dom.videoSheetBackdrop.hidden = true;
      }
    });

    function launchCustomVideoFromSheet() {
      const url = dom.customVideoUrl.value.trim() || '/assets/demo.mp4';
      const title = dom.customVideoTitle.value.trim() || 'JARVIS Taktik Veri Akışı';
      state.customVideoUrl = url;
      state.customVideoTitle = title;
      state.overlayMode = 'video';
      state.videoMinimized = false;
      vibrate(35);
      sendWS('PLAY_VIDEO', { url: url, title: title });
      renderHeaderStatus();
      renderVideoDockState();
      dom.videoSheetBackdrop.hidden = true;
      showToast('PC HUD Ekranına Gönderildi', '🎬');
    }

    dom.btnSendCustomVideo.addEventListener('click', launchCustomVideoFromSheet);

    bindVerticalFlickLaunch(dom.videoSwipePad, dom.videoSwipePad, launchCustomVideoFromSheet);

    dom.btnSheetMinimizeVideo.addEventListener('click', () => {
      vibrate(20);
      state.overlayMode = 'video';
      state.videoMinimized = true;
      sendWS('MINIMIZE_VIDEO', {});
      renderHeaderStatus();
      renderVideoDockState();
      dom.videoSheetBackdrop.hidden = true;
      showToast('Video Köşeye Küçültüldü', '🗕');
    });

    dom.btnResetDemoVideo.addEventListener('click', () => {
      dom.customVideoUrl.value = '/assets/demo.mp4';
      dom.customVideoTitle.value = 'JARVIS Taktik Veri Akışı';
      state.customVideoUrl = '/assets/demo.mp4';
      state.customVideoTitle = 'JARVIS Taktik Veri Akışı';
    });

    // Voice / Quick Command Sheet Controls
    dom.btnVoiceSheetClose.addEventListener('click', () => {
      dom.voiceSheetBackdrop.hidden = true;
    });

    dom.voiceSheetBackdrop.addEventListener('click', (e) => {
      if (e.target === dom.voiceSheetBackdrop) {
        dom.voiceSheetBackdrop.hidden = true;
      }
    });

    dom.sheetCmdForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const cmd = dom.sheetCmdInput.value.trim();
      if (!cmd) return;
      sendVoiceTextCommand(cmd);
      dom.sheetCmdInput.value = '';
      dom.voiceSheetBackdrop.hidden = true;
    });

    dom.quickCmdGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-quick-cmd');
      if (!btn || !btn.dataset.cmd) return;
      sendVoiceTextCommand(btn.dataset.cmd);
      dom.voiceSheetBackdrop.hidden = true;
    });

    dom.btnCopyOrigin.addEventListener('click', () => {
      const originText = location.origin;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(originText)
          .then(() => showToast('Origin adresi panoya kopyalandı', '✓'))
          .catch(() => showToast(originText, 'ℹ'));
      } else {
        showToast(originText, 'ℹ');
      }
    });
  }

  function triggerResearchForActiveCard() {
    const card = getActiveCard();
    const targetIdx = card && typeof card.index === 'number' ? card.index : state.activeIndex;
    vibrate(25);
    dom.researchPanel.hidden = false;
    dom.researchLlmBadge.textContent = 'ANALİZ EDİLİYOR...';
    dom.researchLlmBadge.classList.remove('is-ollama');
    dom.researchTitle.textContent = card ? card.title : 'Haber Analizi';
    dom.researchAnalysis.textContent = 'JARVIS istihbarat modülü haberi özetliyor...';

    sendWS('RESEARCH_DETAIL', { index: targetIdx });
    showToast('Detaylı Araştırma Başlatıldı', '🔍');
  }

  /* ========================================================================
     BOOTSTRAP
     ======================================================================== */
  function bootstrap() {
    dom.originFlagValue.textContent = location.origin;
    initLaunchpadGesture();
    bindUIEvents();
    connectWebSocket();

    // Backup health & initial news sync if startup RSS preload finishes slightly after WS connect
    setTimeout(() => {
      if (!state.news.length) {
        fetch('/api/news?q=' + encodeURIComponent('Yapay Zeka'))
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data && Array.isArray(data.items) && !state.news.length) {
              applyNewsUpdate(data.query || 'Yapay Zeka', data.items, data.active_index ?? 0);
            }
          })
          .catch(() => {});
      }
    }, 1800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
