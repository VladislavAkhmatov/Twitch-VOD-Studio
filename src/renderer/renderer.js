/* global Hls */
(() => {
  const MAX_DOM_CHAT_MESSAGES = 200;

  const DEFAULT_NAME_COLORS = [
    '#ff4a6b', '#00e5ff', '#ad6eff', '#00e676', '#ff9100',
    '#40c4ff', '#ff6e40', '#69f0ae', '#ea80fc', '#ffd740',
    '#18ffff', '#ff80ab', '#8c9eff', '#b2ff59'
  ];

  const state = {
    lang: 'ru',
    vod: null,
    hls: null,
    duration: 0,
    currentQualityIndex: 0,
    downloadQualityIndex: 0,
    clipStart: 0,
    clipEnd: 60,
    isPreviewingClip: false,
    dragMode: null, // 'seek' | 'start' | 'end'
    idleTimer: null,
    downloads: new Map(),
    settings: {
      language: 'ru',
      authToken: '',
      recentVods: [],
      showChat: true,
      showChatTimestamps: true
    }
  };

  const chatState = {
    visible: true,
    showTimestamps: true,
    emotes: {},
    badges: {},
    emotesLoaded: false,
    lastCounts: null,
    placeholderMode: 'waiting', // 'waiting' | 'syncing' | 'empty' | 'firstAt'
    placeholderTime: 0,
    comments: [],
    seenIds: new Set(),
    renderedComments: [],
    renderCursor: 0,
    bufferedUntil: 0,
    isFetching: false,
    reachingEnd: false,
    autoScroll: true,
    lastSyncedTime: -1,
    sessionToken: 0,
    seekDebounceTimer: null,
    syncInterval: null
  };

  // ==================== DOM ЭЛЕМЕНТЫ ====================
  const el = {
    brandHomeBtn: document.getElementById('brandHomeBtn'),
    topVodBar: document.getElementById('topVodBar'),
    backToHomeBtn: document.getElementById('backToHomeBtn'),
    quickUrlInput: document.getElementById('quickUrlInput'),
    quickGoBtn: document.getElementById('quickGoBtn'),
    toggleChatTopBtn: document.getElementById('toggleChatTopBtn'),
    quickLangSwitchBtn: document.getElementById('quickLangSwitchBtn'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),

    homeScreen: document.getElementById('homeScreen'),
    homeVodForm: document.getElementById('homeVodForm'),
    homeUrlInput: document.getElementById('homeUrlInput'),
    pasteClipboardBtn: document.getElementById('pasteClipboardBtn'),
    homeGoBtn: document.getElementById('homeGoBtn'),
    homeLoadingSpinner: document.getElementById('homeLoadingSpinner'),
    homeErrorBanner: document.getElementById('homeErrorBanner'),
    recentSection: document.getElementById('recentSection'),
    recentGrid: document.getElementById('recentGrid'),
    clearRecentBtn: document.getElementById('clearRecentBtn'),

    playerScreen: document.getElementById('playerScreen'),
    workspaceGrid: document.querySelector('.workspace-grid'),
    playerContainer: document.getElementById('playerContainer'),
    vodVideo: document.getElementById('vodVideo'),
    audioOnlyOverlay: document.getElementById('audioOnlyOverlay'),
    playerBuffering: document.getElementById('playerBuffering'),
    previewClipBadge: document.getElementById('previewClipBadge'),
    stopPreviewBadgeBtn: document.getElementById('stopPreviewBadgeBtn'),
    playerControls: document.getElementById('playerControls'),

    timelineTooltip: document.getElementById('timelineTooltip'),
    storyboardFrame: document.getElementById('storyboardFrame'),
    tooltipTime: document.getElementById('tooltipTime'),
    tooltipLabel: document.getElementById('tooltipLabel'),

    timelineWrapper: document.getElementById('timelineWrapper'),
    timelineTrack: document.getElementById('timelineTrack'),
    timelineBuffered: document.getElementById('timelineBuffered'),
    timelinePlayed: document.getElementById('timelinePlayed'),
    timelineClipRange: document.getElementById('timelineClipRange'),
    timelinePlayhead: document.getElementById('timelinePlayhead'),
    timelineHandleStart: document.getElementById('timelineHandleStart'),
    timelineHandleEnd: document.getElementById('timelineHandleEnd'),

    playPauseBtn: document.getElementById('playPauseBtn'),
    playPauseIcon: document.getElementById('playPauseIcon'),
    seekBackBtn: document.getElementById('seekBackBtn'),
    seekFwdBtn: document.getElementById('seekFwdBtn'),
    muteBtn: document.getElementById('muteBtn'),
    volumeSlider: document.getElementById('volumeSlider'),
    currentTimeLabel: document.getElementById('currentTimeLabel'),
    totalDurationLabel: document.getElementById('totalDurationLabel'),
    markStartFromPlayerBtn: document.getElementById('markStartFromPlayerBtn'),
    markEndFromPlayerBtn: document.getElementById('markEndFromPlayerBtn'),
    playbackSpeedSelect: document.getElementById('playbackSpeedSelect'),
    playerQualitySelect: document.getElementById('playerQualitySelect'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),

    channelAvatar: document.getElementById('channelAvatar'),
    vodTitle: document.getElementById('vodTitle'),
    channelName: document.getElementById('channelName'),
    gameDot: document.getElementById('gameDot'),
    gameName: document.getElementById('gameName'),
    vodDate: document.getElementById('vodDate'),
    vodViews: document.getElementById('vodViews'),

    downloadQualitySelect: document.getElementById('downloadQualitySelect'),
    downloadBitrateBadge: document.getElementById('downloadBitrateBadge'),
    clipDurationBadge: document.getElementById('clipDurationBadge'),
    dualRangeFill: document.getElementById('dualRangeFill'),
    clipStartRange: document.getElementById('clipStartRange'),
    clipEndRange: document.getElementById('clipEndRange'),
    clipStartInput: document.getElementById('clipStartInput'),
    clipEndInput: document.getElementById('clipEndInput'),
    setStartNowBtn: document.getElementById('setStartNowBtn'),
    jumpToStartBtn: document.getElementById('jumpToStartBtn'),
    setEndNowBtn: document.getElementById('setEndNowBtn'),
    jumpToEndBtn: document.getElementById('jumpToEndBtn'),
    previewClipBtn: document.getElementById('previewClipBtn'),
    aroundCurrentBtn: document.getElementById('aroundCurrentBtn'),
    downloadClipBtn: document.getElementById('downloadClipBtn'),
    clipEstSizeLabel: document.getElementById('clipEstSizeLabel'),
    fullVodEstSizeLabel: document.getElementById('fullVodEstSizeLabel'),
    downloadFullVodBtn: document.getElementById('downloadFullVodBtn'),

    chatExportFormatSelect: document.getElementById('chatExportFormatSelect'),
    downloadClipChatBtn: document.getElementById('downloadClipChatBtn'),
    downloadFullChatBtn: document.getElementById('downloadFullChatBtn'),
    quickDownloadChatHeaderBtn: document.getElementById('quickDownloadChatHeaderBtn'),

    downloadsCountBadge: document.getElementById('downloadsCountBadge'),
    downloadsList: document.getElementById('downloadsList'),
    downloadsEmpty: document.getElementById('downloadsEmpty'),

    chatColumn: document.getElementById('chatColumn'),
    emoteProvidersBar: document.getElementById('emoteProvidersBar'),
    toggleChatTimestampsBtn: document.getElementById('toggleChatTimestampsBtn'),
    closeChatColumnBtn: document.getElementById('closeChatColumnBtn'),
    chatMessagesList: document.getElementById('chatMessagesList'),
    chatPlaceholder: document.getElementById('chatPlaceholder'),
    chatScrollResumeBtn: document.getElementById('chatScrollResumeBtn'),

    emoteHoverCard: document.getElementById('emoteHoverCard'),
    emoteHoverImg: document.getElementById('emoteHoverImg'),
    emoteHoverCode: document.getElementById('emoteHoverCode'),
    emoteHoverProvider: document.getElementById('emoteHoverProvider'),

    settingsModal: document.getElementById('settingsModal'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    settingsLanguageSelect: document.getElementById('settingsLanguageSelect'),
    authTokenInput: document.getElementById('authTokenInput'),

    toastContainer: document.getElementById('toastContainer')
  };

  // ==================== ЛОКАЛИЗАЦИЯ (RU / EN) ====================
  function t(key, vars = {}) {
    const dict = window.I18N?.[state.lang] || window.I18N?.ru || {};
    let str = dict[key] ?? window.I18N?.ru?.[key] ?? key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
    return str;
  }

  function getLocaleTag() {
    return state.lang === 'en' ? 'en-US' : 'ru-RU';
  }

  function formatQualityLabel(q) {
    if (!q) return '';
    if (q.isAudioOnly) {
      return t('qualityAudioOnly');
    }
    if (q.height > 0) {
      const fpsSuffix = q.frameRate >= 50 ? `${q.frameRate}` : '';
      return `${q.height}p${fpsSuffix}${q.isSource ? ` (${t('qualitySourceSuffix')})` : ''}`;
    }
    return q.isSource ? `${q.rawName} (${t('qualitySourceSuffix')})` : q.rawName;
  }

  function applyLanguage(lang, persist = false) {
    state.lang = lang === 'en' ? 'en' : 'ru';
    state.settings.language = state.lang;
    document.documentElement.lang = state.lang;

    el.quickLangSwitchBtn.textContent = `🌐 ${state.lang.toUpperCase()}`;
    el.settingsLanguageSelect.value = state.lang;

    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (key) node.textContent = t(key);
    });

    document.querySelectorAll('[data-i18n-html]').forEach((node) => {
      const key = node.getAttribute('data-i18n-html');
      if (key) node.innerHTML = t(key);
    });

    document.querySelectorAll('[data-i18n-title]').forEach((node) => {
      const key = node.getAttribute('data-i18n-title');
      if (key) node.title = t(key);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
      const key = node.getAttribute('data-i18n-placeholder');
      if (key) node.placeholder = t(key);
    });

    // Обновляем динамические элементы открытого VOD и загрузок
    if (state.vod) {
      refreshVodMetaLocale();
      refreshQualityDropdownLabels();
      updateQualityEstimates();
      setEmotePillsLoaded(chatState.emotesLoaded, chatState.lastCounts);
      updateChatPlaceholderText();
    }

    renderDownloadsList();

    if (persist) {
      window.vodApi.saveSettings({ language: state.lang });
    }
  }

  // ==================== УТИЛИТЫ ФОРМАТИРОВАНИЯ ====================
  function formatHMS(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function formatShortTime(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function formatHMSForFile(seconds) {
    return formatHMS(seconds).replace(/:/g, '-');
  }

  function parseHMS(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const str = raw.trim().toLowerCase();
    if (!str) return null;

    const twitchMatch = str.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?$/);
    if (twitchMatch && (twitchMatch[1] || twitchMatch[2] || twitchMatch[3])) {
      const h = parseInt(twitchMatch[1] || '0', 10);
      const m = parseInt(twitchMatch[2] || '0', 10);
      const s = parseFloat(twitchMatch[3] || '0');
      return h * 3600 + m * 60 + s;
    }

    const parts = str.split(':').map((p) => p.trim());
    if (parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;

    if (parts.length === 3) {
      return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseFloat(parts[2]);
    }
    if (parts.length === 2) {
      return parseInt(parts[0], 10) * 60 + parseFloat(parts[1]);
    }
    if (parts.length === 1) {
      return parseFloat(parts[0]);
    }
    return null;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return `0 ${t('mbUnit')}`;
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(2)} ${t('gbUnit')}`;
    }
    return `${mb.toFixed(1)} ${t('mbUnit')}`;
  }

  function estimateBytes(bandwidthBps, durationSec) {
    if (!bandwidthBps || !durationSec || durationSec <= 0) return 0;
    return (bandwidthBps / 8) * durationSec;
  }

  function showToast(message, type = 'info') {
    const div = document.createElement('div');
    div.className = `toast ${type}`;
    div.textContent = message;
    el.toastContainer.appendChild(div);
    setTimeout(() => {
      div.remove();
    }, 3800);
  }

  function getReadableAuthorColor(hexColor, authorName) {
    if (hexColor && /^#[0-9a-f]{6}$/i.test(hexColor)) {
      const r = parseInt(hexColor.slice(1, 3), 16);
      const g = parseInt(hexColor.slice(3, 5), 16);
      const b = parseInt(hexColor.slice(5, 7), 16);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum >= 85) {
        return hexColor;
      }
      const boost = (c) => Math.min(255, Math.round(c + (255 - c) * 0.48));
      return `rgb(${boost(r)}, ${boost(g)}, ${boost(b)})`;
    }

    let hash = 0;
    const str = String(authorName || 'user');
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return DEFAULT_NAME_COLORS[hash % DEFAULT_NAME_COLORS.length];
  }

  // ==================== НАВИГАЦИЯ И ИСТОРИЯ ====================
  function showHomeScreen() {
    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }
    stopChatSyncTimer();
    chatState.sessionToken++;

    el.vodVideo.pause();
    el.vodVideo.removeAttribute('src');
    state.isPreviewingClip = false;
    el.previewClipBadge.classList.add('hidden');
    el.emoteHoverCard.classList.add('hidden');

    el.playerScreen.classList.add('hidden');
    el.topVodBar.classList.add('hidden');
    el.toggleChatTopBtn.classList.add('hidden');
    el.homeScreen.classList.remove('hidden');
    renderRecentVods();
  }

  function showPlayerScreen() {
    el.homeScreen.classList.add('hidden');
    el.playerScreen.classList.remove('hidden');
    el.topVodBar.classList.remove('hidden');
    el.toggleChatTopBtn.classList.remove('hidden');
  }

  function renderRecentVods() {
    const list = Array.isArray(state.settings.recentVods) ? state.settings.recentVods : [];
    if (list.length === 0) {
      el.recentSection.classList.add('hidden');
      return;
    }

    el.recentSection.classList.remove('hidden');
    el.recentGrid.innerHTML = '';

    for (const item of list) {
      const card = document.createElement('div');
      card.className = 'recent-card';

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'recent-thumb-wrap';

      if (item.thumbnailUrl) {
        const img = document.createElement('img');
        img.className = 'recent-thumb';
        img.src = item.thumbnailUrl;
        img.alt = item.title || '';
        img.loading = 'lazy';
        thumbWrap.appendChild(img);
      }

      const durBadge = document.createElement('span');
      durBadge.className = 'recent-duration';
      durBadge.textContent = formatHMS(item.lengthSeconds || 0);
      thumbWrap.appendChild(durBadge);

      const body = document.createElement('div');
      body.className = 'recent-body';

      const titleEl = document.createElement('div');
      titleEl.className = 'recent-title';
      titleEl.textContent = item.title || `VOD #${item.id}`;

      const chEl = document.createElement('div');
      chEl.className = 'recent-channel';
      chEl.textContent = item.channelName || 'Twitch';

      body.appendChild(titleEl);
      body.appendChild(chEl);

      card.appendChild(thumbWrap);
      card.appendChild(body);

      card.addEventListener('click', () => {
        el.homeUrlInput.value = item.url || `https://www.twitch.tv/videos/${item.id}`;
        openVodByUrl(el.homeUrlInput.value);
      });

      el.recentGrid.appendChild(card);
    }
  }

  // ==================== ОТКРЫТИЕ VOD И ПЛЕЕР HLS ====================
  async function openVodByUrl(rawUrl, fromQuickBar = false) {
    const url = (rawUrl || '').trim();
    if (!url) {
      if (!fromQuickBar) {
        el.homeErrorBanner.textContent = t('emptyUrlError');
        el.homeErrorBanner.classList.remove('hidden');
      } else {
        showToast(t('emptyUrlToast'), 'error');
      }
      return;
    }

    el.homeErrorBanner.classList.add('hidden');
    el.homeGoBtn.disabled = true;
    el.quickGoBtn.disabled = true;
    el.homeLoadingSpinner.classList.remove('hidden');

    try {
      const info = await window.vodApi.fetchVodInfo(url);
      const updatedSettings = await window.vodApi.getSettings();
      state.settings = { ...state.settings, ...updatedSettings };

      setupVodWorkspace(info);
      showPlayerScreen();
    } catch (err) {
      const msg =
        err?.message?.replace(/^Error invoking remote method '[^']+': Error:\s*/i, '') ||
        t('loadVodError');
      if (fromQuickBar && !el.playerScreen.classList.contains('hidden')) {
        showToast(msg, 'error');
      } else {
        el.homeErrorBanner.textContent = msg;
        el.homeErrorBanner.classList.remove('hidden');
      }
    } finally {
      el.homeGoBtn.disabled = false;
      el.quickGoBtn.disabled = false;
      el.homeLoadingSpinner.classList.add('hidden');
    }
  }

  function refreshVodMetaLocale() {
    if (!state.vod) return;
    el.vodDate.textContent = state.vod.createdAt
      ? new Date(state.vod.createdAt).toLocaleDateString(getLocaleTag(), {
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        })
      : '';
    el.vodViews.textContent = `${Number(state.vod.viewCount || 0).toLocaleString(getLocaleTag())} ${t('viewsWord')}`;
  }

  function refreshQualityDropdownLabels() {
    if (!state.vod) return;
    const prevPlayerVal = String(state.currentQualityIndex);
    const prevDlVal = String(state.downloadQualityIndex);

    el.playerQualitySelect.innerHTML = '';
    el.downloadQualitySelect.innerHTML = '';

    state.vod.qualities.forEach((q, idx) => {
      const lbl = formatQualityLabel(q);
      const pOpt = document.createElement('option');
      pOpt.value = String(idx);
      pOpt.textContent = lbl;
      el.playerQualitySelect.appendChild(pOpt);

      const dOpt = document.createElement('option');
      dOpt.value = String(idx);
      const resSuffix = q.resolution ? ` (${q.resolution})` : '';
      dOpt.textContent = `${lbl}${resSuffix}`;
      el.downloadQualitySelect.appendChild(dOpt);
    });

    el.playerQualitySelect.value = prevPlayerVal;
    el.downloadQualitySelect.value = prevDlVal;
  }

  function setupVodWorkspace(info) {
    state.vod = info;
    state.duration = Math.max(1, Number(info.lengthSeconds) || 1);
    state.isPreviewingClip = false;
    el.previewClipBadge.classList.add('hidden');
    el.quickUrlInput.value = '';

    el.vodTitle.textContent = info.title;
    el.vodTitle.title = info.title;
    el.channelName.textContent = info.channel.displayName;

    if (info.channel.avatarUrl) {
      el.channelAvatar.src = info.channel.avatarUrl;
      el.channelAvatar.classList.remove('hidden');
    } else {
      el.channelAvatar.classList.add('hidden');
    }

    if (info.gameName) {
      el.gameName.textContent = info.gameName;
      el.gameName.classList.remove('hidden');
      el.gameDot.classList.remove('hidden');
    } else {
      el.gameName.classList.add('hidden');
      el.gameDot.classList.add('hidden');
    }

    refreshVodMetaLocale();
    el.totalDurationLabel.textContent = formatHMS(state.duration);
    el.currentTimeLabel.textContent = formatHMS(info.initialTimeSeconds || 0);

    state.currentQualityIndex = 0;
    state.downloadQualityIndex = 0;
    refreshQualityDropdownLabels();

    el.clipStartRange.max = String(Math.floor(state.duration));
    el.clipEndRange.max = String(Math.floor(state.duration));

    const startInit =
      info.initialTimeSeconds > 0 && info.initialTimeSeconds < state.duration - 2
        ? info.initialTimeSeconds
        : 0;
    const endInit = Math.min(state.duration, startInit + Math.min(60, state.duration));

    setClipBounds(startInit, endInit, true);
    updateQualityEstimates();

    initChatForVod(info, info.initialTimeSeconds || 0);
    loadStreamQuality(0, info.initialTimeSeconds || 0, true);
  }

  function loadStreamQuality(qualityIndex, startAtSeconds = 0, autoPlay = true) {
    if (!state.vod || !state.vod.qualities[qualityIndex]) return;

    const quality = state.vod.qualities[qualityIndex];
    state.currentQualityIndex = qualityIndex;
    el.playerQualitySelect.value = String(qualityIndex);

    if (quality.isAudioOnly) {
      el.audioOnlyOverlay.classList.remove('hidden');
    } else {
      el.audioOnlyOverlay.classList.add('hidden');
    }

    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }

    el.playerBuffering.classList.remove('hidden');

    if (typeof Hls !== 'undefined' && Hls.isSupported()) {
      const hls = new Hls({
        startPosition: startAtSeconds > 0 ? startAtSeconds : 0,
        maxBufferLength: 45,
        maxMaxBufferLength: 180,
        enableWorker: true
      });

      state.hls = hls;
      hls.loadSource(quality.url);
      hls.attachMedia(el.vodVideo);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        el.playerBuffering.classList.add('hidden');
        el.vodVideo.playbackRate = parseFloat(el.playbackSpeedSelect.value) || 1;
        if (startAtSeconds > 0 && Math.abs(el.vodVideo.currentTime - startAtSeconds) > 1.5) {
          el.vodVideo.currentTime = startAtSeconds;
        }
        if (autoPlay) {
          el.vodVideo.play().catch(() => {});
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          el.playerBuffering.classList.add('hidden');
          showToast(t('toastStreamError'), 'error');
        }
      });
    } else {
      el.vodVideo.src = quality.url;
      el.vodVideo.currentTime = startAtSeconds;
      if (autoPlay) {
        el.vodVideo.play().catch(() => {});
      }
    }
  }

  // ==================== ЧАТ ЗАПИСИ И СМАЙЛИКИ (TWITCH + BTTV + FFZ + 7TV) ====================
  function applyChatVisibility(visible, save = false) {
    chatState.visible = Boolean(visible);
    if (chatState.visible) {
      el.chatColumn.classList.remove('hidden');
      el.workspaceGrid.classList.remove('chat-hidden');
      el.toggleChatTopBtn.classList.add('active');
      if (state.vod) {
        syncChatToTime(el.vodVideo.currentTime || 0);
        scrollChatToBottom(true);
      }
    } else {
      el.chatColumn.classList.add('hidden');
      el.workspaceGrid.classList.add('chat-hidden');
      el.toggleChatTopBtn.classList.remove('active');
      el.emoteHoverCard.classList.add('hidden');
    }

    if (save) {
      window.vodApi.saveSettings({ showChat: chatState.visible });
    }
  }

  function applyChatTimestampsSetting(showTs, save = false) {
    chatState.showTimestamps = Boolean(showTs);
    el.chatMessagesList.classList.toggle('hide-timestamps', !chatState.showTimestamps);
    el.toggleChatTimestampsBtn.classList.toggle('active-chip', chatState.showTimestamps);
    if (save) {
      window.vodApi.saveSettings({ showChatTimestamps: chatState.showTimestamps });
    }
  }

  function setEmotePillsLoaded(loaded, counts = null) {
    chatState.lastCounts = counts;
    const pills = el.emoteProvidersBar.querySelectorAll('.provider-pill');
    pills.forEach((p) => p.classList.toggle('loaded', loaded));

    if (loaded && counts) {
      el.emoteProvidersBar.title = t('emotesActiveTitle', {
        total: counts.total,
        seventv: counts.seventv,
        bttv: counts.bttv,
        ffz: counts.ffz
      });
    } else {
      el.emoteProvidersBar.title = t('emotesLoadingTitle');
    }
  }

  function updateChatPlaceholderText() {
    if (el.chatPlaceholder.parentNode !== el.chatMessagesList) return;
    if (chatState.placeholderMode === 'syncing') {
      el.chatPlaceholder.textContent = t('chatSyncing');
    } else if (chatState.placeholderMode === 'empty') {
      el.chatPlaceholder.textContent = t('chatEmpty');
    } else if (chatState.placeholderMode === 'firstAt') {
      el.chatPlaceholder.textContent = t('chatFirstMsgAt', {
        time: formatShortTime(chatState.placeholderTime)
      });
    } else {
      el.chatPlaceholder.textContent = t('chatWaiting');
    }
  }

  function clearChatDom(mode = 'waiting', timeVal = 0) {
    el.chatMessagesList.innerHTML = '';
    chatState.renderedComments = [];
    chatState.placeholderMode = mode;
    chatState.placeholderTime = timeVal;
    el.chatPlaceholder.classList.remove('hidden');
    el.chatMessagesList.appendChild(el.chatPlaceholder);
    updateChatPlaceholderText();
  }

  async function initChatForVod(vodInfo, initialSeconds = 0) {
    const token = ++chatState.sessionToken;
    chatState.emotes = {};
    chatState.badges = {};
    chatState.emotesLoaded = false;
    setEmotePillsLoaded(false, null);

    startChatSyncTimer();

    const emotesPromise = window.vodApi
      .loadChatEmotes(vodInfo.channel.id, vodInfo.channel.login)
      .then((res) => {
        if (token !== chatState.sessionToken) return;
        chatState.emotes = res?.emotes || {};
        chatState.badges = res?.badges || {};
        chatState.emotesLoaded = true;
        setEmotePillsLoaded(true, res?.counts);

        if (chatState.renderedComments.length > 0) {
          rerenderVisibleChatMessages();
        }
      })
      .catch(() => {
        if (token !== chatState.sessionToken) return;
        chatState.emotesLoaded = true;
      });

    await resetAndLoadChatAt(initialSeconds, token);
    await emotesPromise;
  }

  async function resetAndLoadChatAt(targetSeconds, forcedToken = null) {
    if (!state.vod) return;
    const token = forcedToken !== null ? forcedToken : ++chatState.sessionToken;

    chatState.comments = [];
    chatState.seenIds.clear();
    chatState.renderCursor = 0;
    chatState.bufferedUntil = Math.max(0, Math.floor(targetSeconds));
    chatState.isFetching = false;
    chatState.reachingEnd = false;
    chatState.autoScroll = true;
    chatState.lastSyncedTime = targetSeconds;
    el.chatScrollResumeBtn.classList.add('hidden');

    clearChatDom('syncing');

    const fetchStart = Math.max(0, Math.floor(targetSeconds - 6));
    await fetchAndAppendChatBatch(fetchStart, token);

    if (token !== chatState.sessionToken) return;

    if (chatState.comments.length === 0) {
      clearChatDom('empty');
      return;
    }

    syncChatToTime(el.vodVideo.currentTime || targetSeconds, true);
  }

  async function fetchAndAppendChatBatch(offsetSeconds, token) {
    if (!state.vod || chatState.isFetching || chatState.reachingEnd) return;
    chatState.isFetching = true;

    try {
      const res = await window.vodApi.fetchChatComments(state.vod.id, offsetSeconds);
      if (token !== chatState.sessionToken) return;

      const list = Array.isArray(res?.comments) ? res.comments : [];
      if (list.length === 0) {
        chatState.reachingEnd = true;
        return;
      }

      for (const c of list) {
        if (!chatState.seenIds.has(c.id)) {
          chatState.seenIds.add(c.id);
          chatState.comments.push(c);
        }
      }

      chatState.comments.sort((a, b) => a.offset - b.offset);

      const lastOff = list[list.length - 1].offset;
      chatState.bufferedUntil = Math.max(offsetSeconds + 1, lastOff);

      if (!res.hasNextPage) {
        chatState.reachingEnd = true;
      }
    } catch {
      // ignore transient error
    } finally {
      if (token === chatState.sessionToken) {
        chatState.isFetching = false;
      }
    }
  }

  function showEmoteHover(targetEl, emo) {
    const rect = targetEl.getBoundingClientRect();
    el.emoteHoverImg.src = emo.url2x || emo.url1x;
    el.emoteHoverCode.textContent = emo.code;
    el.emoteHoverProvider.textContent = emo.provider;
    el.emoteHoverCard.classList.remove('hidden');

    const cardWidth = el.emoteHoverCard.offsetWidth || 120;
    const x = Math.max(
      cardWidth / 2 + 8,
      Math.min(window.innerWidth - cardWidth / 2 - 8, rect.left + rect.width / 2)
    );
    const y = Math.max(85, rect.top - 8);
    el.emoteHoverCard.style.left = `${x}px`;
    el.emoteHoverCard.style.top = `${y}px`;
  }

  function hideEmoteHover() {
    el.emoteHoverCard.classList.add('hidden');
  }

  function createEmoteImg(emo, isZeroWidth = false) {
    const img = document.createElement('img');
    img.className = isZeroWidth ? 'chat-emote zero-width-emote' : 'chat-emote';
    img.src = emo.url1x;
    if (emo.url2x && emo.url2x !== emo.url1x) {
      img.srcset = `${emo.url1x} 1x, ${emo.url2x} 2x`;
    }
    img.alt = emo.code;

    if (!isZeroWidth) {
      img.addEventListener('mouseenter', () => showEmoteHover(img, emo));
      img.addEventListener('mouseleave', hideEmoteHover);
    }
    return img;
  }

  function buildMessageBodyDom(fragments) {
    const tokens = [];

    for (const frag of fragments || []) {
      if (frag.emoteId) {
        tokens.push({
          type: 'emote',
          code: frag.text || 'emote',
          provider: 'Twitch',
          url1x: `https://static-cdn.jtvnw.net/emoticons/v2/${frag.emoteId}/default/dark/1.0`,
          url2x: `https://static-cdn.jtvnw.net/emoticons/v2/${frag.emoteId}/default/dark/2.0`,
          zeroWidth: false
        });
        continue;
      }

      const rawText = frag.text || '';
      if (!rawText) continue;

      const parts = rawText.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          tokens.push({ type: 'space', value: part });
        } else {
          const cleanWord = part.replace(/[\u{E0000}-\u{E007F}\u034f\u200b-\u200d\ufeff]/gu, '');
          if (cleanWord && Object.prototype.hasOwnProperty.call(chatState.emotes, cleanWord)) {
            tokens.push({
              type: 'emote',
              ...chatState.emotes[cleanWord]
            });
          } else {
            tokens.push({ type: 'text', value: part });
          }
        }
      }
    }

    const container = document.createElement('span');
    container.className = 'chat-body';

    let lastEmoteBox = null;
    let pendingSpace = '';

    const flushPendingSpace = () => {
      if (pendingSpace) {
        container.appendChild(document.createTextNode(pendingSpace));
        pendingSpace = '';
      }
    };

    for (const tok of tokens) {
      if (tok.type === 'space') {
        if (lastEmoteBox) {
          pendingSpace += tok.value;
        } else {
          container.appendChild(document.createTextNode(tok.value));
        }
      } else if (tok.type === 'emote') {
        if (tok.zeroWidth && lastEmoteBox) {
          pendingSpace = '';
          lastEmoteBox.appendChild(createEmoteImg(tok, true));
        } else {
          flushPendingSpace();
          const box = document.createElement('span');
          box.className = 'emote-box';
          box.appendChild(createEmoteImg(tok, false));
          container.appendChild(box);
          lastEmoteBox = box;
        }
      } else {
        flushPendingSpace();
        lastEmoteBox = null;
        container.appendChild(document.createTextNode(tok.value));
      }
    }

    flushPendingSpace();
    return container;
  }

  function createChatMessageElement(comment) {
    const row = document.createElement('div');
    row.className = 'chat-msg';
    row.dataset.msgId = comment.id;

    const tsBtn = document.createElement('button');
    tsBtn.type = 'button';
    tsBtn.className = 'chat-ts';
    tsBtn.textContent = formatShortTime(comment.offset);
    tsBtn.title = t('jumpToTimeTitle', { time: formatHMS(comment.offset) });
    tsBtn.addEventListener('click', () => {
      el.vodVideo.currentTime = comment.offset;
    });
    row.appendChild(tsBtn);

    if (comment.badges && comment.badges.length > 0) {
      const badgeWrap = document.createElement('span');
      badgeWrap.className = 'chat-badges';
      for (const bKey of comment.badges) {
        if (Object.prototype.hasOwnProperty.call(chatState.badges, bKey)) {
          const b = chatState.badges[bKey];
          const bImg = document.createElement('img');
          bImg.className = 'chat-badge-img';
          bImg.src = b.image1x;
          if (b.image2x && b.image2x !== b.image1x) {
            bImg.srcset = `${b.image1x} 1x, ${b.image2x} 2x`;
          }
          bImg.alt = b.title;
          bImg.title = b.title;
          badgeWrap.appendChild(bImg);
        }
      }
      if (badgeWrap.childNodes.length > 0) {
        row.appendChild(badgeWrap);
      }
    }

    const authorSpan = document.createElement('span');
    authorSpan.className = 'chat-author';
    authorSpan.style.color = getReadableAuthorColor(comment.color, comment.login || comment.author);
    authorSpan.textContent = comment.author;
    row.appendChild(authorSpan);

    const colon = document.createElement('span');
    colon.className = 'chat-colon';
    colon.textContent = ':';
    row.appendChild(colon);

    row.appendChild(buildMessageBodyDom(comment.fragments));

    return row;
  }

  function rerenderVisibleChatMessages() {
    if (chatState.renderedComments.length === 0) return;
    const wasAuto = chatState.autoScroll;
    const frag = document.createDocumentFragment();
    for (const c of chatState.renderedComments) {
      frag.appendChild(createChatMessageElement(c));
    }
    el.chatMessagesList.innerHTML = '';
    el.chatMessagesList.appendChild(frag);
    if (wasAuto) {
      scrollChatToBottom(true);
    }
  }

  function scrollChatToBottom(force = false) {
    if (!force && !chatState.autoScroll) return;
    el.chatMessagesList.scrollTop = el.chatMessagesList.scrollHeight;
  }

  function syncChatToTime(currentTime, isInitial = false) {
    if (!state.vod) return;
    chatState.lastSyncedTime = currentTime;

    if (
      !chatState.isFetching &&
      !chatState.reachingEnd &&
      currentTime >= chatState.bufferedUntil - 14
    ) {
      fetchAndAppendChatBatch(chatState.bufferedUntil, chatState.sessionToken);
    }

    if (chatState.comments.length === 0) return;

    const newlyDue = [];
    while (
      chatState.renderCursor < chatState.comments.length &&
      chatState.comments[chatState.renderCursor].offset <= currentTime + 0.25
    ) {
      newlyDue.push(chatState.comments[chatState.renderCursor]);
      chatState.renderCursor++;
    }

    if (newlyDue.length === 0) {
      if (isInitial && chatState.renderedComments.length === 0) {
        const nextOff = chatState.comments[0]?.offset;
        if (nextOff !== undefined) {
          clearChatDom('firstAt', nextOff);
        } else {
          clearChatDom('waiting');
        }
      }
      return;
    }

    if (el.chatPlaceholder.parentNode === el.chatMessagesList) {
      el.chatPlaceholder.remove();
    }

    const sliceToRender = newlyDue.slice(-MAX_DOM_CHAT_MESSAGES);
    const frag = document.createDocumentFragment();

    for (const comment of sliceToRender) {
      chatState.renderedComments.push(comment);
      frag.appendChild(createChatMessageElement(comment));
    }

    el.chatMessagesList.appendChild(frag);

    while (chatState.renderedComments.length > MAX_DOM_CHAT_MESSAGES) {
      chatState.renderedComments.shift();
      if (el.chatMessagesList.firstElementChild) {
        el.chatMessagesList.firstElementChild.remove();
      }
    }

    scrollChatToBottom(false);
  }

  function scheduleChatResyncOnSeek(targetTime) {
    if (!state.vod) return;

    if (
      targetTime >= chatState.lastSyncedTime - 0.5 &&
      targetTime <= chatState.bufferedUntil + 2 &&
      chatState.comments.length > 0
    ) {
      syncChatToTime(targetTime);
      return;
    }

    clearTimeout(chatState.seekDebounceTimer);
    chatState.seekDebounceTimer = setTimeout(() => {
      resetAndLoadChatAt(targetTime);
    }, 220);
  }

  function startChatSyncTimer() {
    stopChatSyncTimer();
    chatState.syncInterval = setInterval(() => {
      if (state.vod && !el.vodVideo.paused && !state.dragMode) {
        syncChatToTime(el.vodVideo.currentTime || 0);
      }
    }, 250);
  }

  function stopChatSyncTimer() {
    if (chatState.syncInterval) {
      clearInterval(chatState.syncInterval);
      chatState.syncInterval = null;
    }
    clearTimeout(chatState.seekDebounceTimer);
  }

  // ==================== УПРАВЛЕНИЕ ФРАГМЕНТОМ И ТАЙМЛАЙНОМ ====================
  function setClipBounds(newStart, newEnd, syncTextInputs = true) {
    const maxDur = Math.max(1, state.duration);
    let s = Math.max(0, Math.min(maxDur - 1, Number(newStart) || 0));
    let e = Math.max(s + 1, Math.min(maxDur, Number(newEnd) || s + 1));

    if (e - s < 1 && maxDur >= 1) {
      if (e >= maxDur) {
        s = Math.max(0, maxDur - 1);
        e = maxDur;
      } else {
        e = Math.min(maxDur, s + 1);
      }
    }

    state.clipStart = Math.round(s * 10) / 10;
    state.clipEnd = Math.round(e * 10) / 10;

    const startPct = (state.clipStart / maxDur) * 100;
    const endPct = (state.clipEnd / maxDur) * 100;

    el.timelineClipRange.style.left = `${startPct}%`;
    el.timelineClipRange.style.width = `${Math.max(0, endPct - startPct)}%`;
    el.timelineHandleStart.style.left = `${startPct}%`;
    el.timelineHandleEnd.style.left = `${endPct}%`;

    el.clipStartRange.value = String(Math.floor(state.clipStart));
    el.clipEndRange.value = String(Math.ceil(state.clipEnd));
    el.dualRangeFill.style.left = `${startPct}%`;
    el.dualRangeFill.style.width = `${Math.max(0, endPct - startPct)}%`;

    el.clipStartRange.style.zIndex = startPct > 85 ? '5' : '3';
    el.clipEndRange.style.zIndex = '4';

    if (syncTextInputs) {
      el.clipStartInput.value = formatHMS(state.clipStart);
      el.clipEndInput.value = formatHMS(state.clipEnd);
    }

    const clipDur = Math.max(0, state.clipEnd - state.clipStart);
    el.clipDurationBadge.textContent = formatHMS(clipDur);
    updateQualityEstimates();
  }

  function updateQualityEstimates() {
    if (!state.vod) return;
    const q = state.vod.qualities[state.downloadQualityIndex];
    if (!q) return;

    const qLabel = formatQualityLabel(q);
    if (q.bandwidth > 0) {
      const mbps = (q.bandwidth / 1_000_000).toFixed(1);
      el.downloadBitrateBadge.textContent = `~${mbps} ${t('mbpsUnit')}`;

      const clipDur = Math.max(1, state.clipEnd - state.clipStart);
      const clipBytes = estimateBytes(q.bandwidth, clipDur);
      const fullBytes = estimateBytes(q.bandwidth, state.duration);

      el.clipEstSizeLabel.textContent = `${t('estSizePrefix')} ~${formatBytes(clipBytes)} • ${qLabel}`;
      el.fullVodEstSizeLabel.textContent = `~${formatBytes(fullBytes)}`;
    } else {
      el.downloadBitrateBadge.textContent = '';
      el.clipEstSizeLabel.textContent = qLabel;
      el.fullVodEstSizeLabel.textContent = '';
    }
  }

  function updateTimelineProgress() {
    if (!state.vod || state.duration <= 0) return;

    if (Number.isFinite(el.vodVideo.duration) && el.vodVideo.duration > state.duration) {
      state.duration = el.vodVideo.duration;
      el.totalDurationLabel.textContent = formatHMS(state.duration);
      el.clipStartRange.max = String(Math.floor(state.duration));
      el.clipEndRange.max = String(Math.floor(state.duration));
    }

    const cur = el.vodVideo.currentTime || 0;
    const pct = Math.min(100, Math.max(0, (cur / state.duration) * 100));

    el.timelinePlayed.style.width = `${pct}%`;
    el.timelinePlayhead.style.left = `${pct}%`;
    el.currentTimeLabel.textContent = formatHMS(cur);

    const buf = el.vodVideo.buffered;
    if (buf && buf.length > 0) {
      let bufEnd = 0;
      for (let i = 0; i < buf.length; i++) {
        if (buf.start(i) <= cur + 1 && buf.end(i) > bufEnd) {
          bufEnd = buf.end(i);
        }
      }
      const bufPct = Math.min(100, Math.max(0, (bufEnd / state.duration) * 100));
      el.timelineBuffered.style.width = `${bufPct}%`;
    }

    if (state.isPreviewingClip && cur >= state.clipEnd) {
      el.vodVideo.pause();
      el.vodVideo.currentTime = state.clipEnd;
      state.isPreviewingClip = false;
      el.previewClipBadge.classList.add('hidden');
      showToast(t('toastPreviewDone'));
    }
  }

  function getSecondsFromPointerEvent(e) {
    const rect = el.timelineTrack.getBoundingClientRect();
    if (rect.width <= 0) return { seconds: 0, ratio: 0, relX: 0, width: 1 };
    const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const ratio = relX / rect.width;
    return {
      seconds: ratio * state.duration,
      ratio,
      relX,
      width: rect.width
    };
  }

  function showTimelinePreview(clientX, overrideSeconds = null, labelText = '') {
    if (!state.vod) return;
    const controlsRect = el.playerControls.getBoundingClientRect();
    const trackRect = el.timelineTrack.getBoundingClientRect();
    if (trackRect.width <= 0) return;

    const relTrackX = Math.max(0, Math.min(trackRect.width, clientX - trackRect.left));
    const sec = overrideSeconds !== null ? overrideSeconds : (relTrackX / trackRect.width) * state.duration;

    el.tooltipTime.textContent = formatHMS(sec);
    if (labelText) {
      el.tooltipLabel.textContent = labelText;
      el.tooltipLabel.classList.remove('hidden');
    } else {
      el.tooltipLabel.classList.add('hidden');
    }

    const sb = state.vod.storyboard;
    if (sb && sb.count > 0 && sb.images.length > 0) {
      const interval = sb.interval > 0 ? sb.interval : state.duration / sb.count;
      const idx = Math.min(sb.count - 1, Math.max(0, Math.floor(sec / interval)));
      const perSheet = sb.cols * sb.rows;
      const sheetIdx = Math.min(sb.images.length - 1, Math.floor(idx / perSheet));
      const localIdx = idx % perSheet;
      const row = Math.floor(localIdx / sb.cols);
      const col = localIdx % sb.cols;

      el.storyboardFrame.style.width = `${sb.width}px`;
      el.storyboardFrame.style.height = `${sb.height}px`;
      el.storyboardFrame.style.backgroundImage = `url("${sb.images[sheetIdx]}")`;
      el.storyboardFrame.style.backgroundPosition = `-${col * sb.width}px -${row * sb.height}px`;
      el.storyboardFrame.classList.remove('hidden');
    } else {
      el.storyboardFrame.classList.add('hidden');
    }

    el.timelineTooltip.classList.remove('hidden');

    const tooltipWidth = el.timelineTooltip.offsetWidth || 180;
    const half = tooltipWidth / 2 + 8;
    const xInControls = clientX - controlsRect.left;
    const clampedX = Math.max(half, Math.min(controlsRect.width - half, xInControls));
    el.timelineTooltip.style.left = `${clampedX}px`;
  }

  function hideTimelinePreview() {
    if (!state.dragMode) {
      el.timelineTooltip.classList.add('hidden');
    }
  }

  // ==================== СКАЧИВАНИЕ ФРАГМЕНТОВ, VOD И ЧАТА ====================
  async function triggerDownload(isFullVod) {
    if (!state.vod) return;
    const quality = state.vod.qualities[state.downloadQualityIndex];
    if (!quality) return;

    if (!isFullVod && state.clipEnd <= state.clipStart + 0.5) {
      showToast(t('toastEndBeforeStart'), 'error');
      return;
    }

    const qTag = quality.id === 'chunked' ? 'source' : quality.id;
    const channelPart = state.vod.channel.login || 'twitch';
    const defaultFileName = isFullVod
      ? `${channelPart}_VOD_${state.vod.id}_${qTag}.mp4`
      : `${channelPart}_VOD_${state.vod.id}_${formatHMSForFile(state.clipStart)}_${formatHMSForFile(state.clipEnd)}_${qTag}.mp4`;

    const outputPath = await window.vodApi.chooseSavePath(defaultFileName, 'mp4');
    if (!outputPath) return;

    const downloadId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const fileBaseName = outputPath.split(/[\\/]/).pop();

    const item = {
      id: downloadId,
      fileName: fileBaseName,
      outputPath,
      isChat: false,
      isFullVod,
      rangeStr: `${formatHMS(state.clipStart)}–${formatHMS(state.clipEnd)}`,
      qualityObj: quality,
      stage: 'preparing',
      percent: 0,
      statusText: t('dlPreparing')
    };

    state.downloads.set(downloadId, item);
    renderDownloadsList();

    showToast(t('toastDlStarted', { file: fileBaseName }));

    window.vodApi.startDownload({
      downloadId,
      playlistUrl: quality.url,
      outputPath,
      startSec: state.clipStart,
      endSec: state.clipEnd,
      isFullVod,
      isAudioOnly: quality.isAudioOnly
    });
  }

  async function triggerChatDownload(isFullVod) {
    if (!state.vod) return;

    if (!isFullVod && state.clipEnd <= state.clipStart + 0.5) {
      showToast(t('toastEndBeforeStart'), 'error');
      return;
    }

    const format = (el.chatExportFormatSelect.value || 'html').toLowerCase();
    const channelPart = state.vod.channel.login || 'twitch';
    const defaultFileName = isFullVod
      ? `${channelPart}_VOD_${state.vod.id}_CHAT.${format}`
      : `${channelPart}_VOD_${state.vod.id}_CHAT_${formatHMSForFile(state.clipStart)}_${formatHMSForFile(state.clipEnd)}.${format}`;

    const outputPath = await window.vodApi.chooseSavePath(defaultFileName, format);
    if (!outputPath) return;

    const downloadId = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const fileBaseName = outputPath.split(/[\\/]/).pop();

    const item = {
      id: downloadId,
      fileName: fileBaseName,
      outputPath,
      isChat: true,
      isFullVod,
      rangeStr: `${formatHMS(state.clipStart)}–${formatHMS(state.clipEnd)}`,
      formatUpper: format.toUpperCase(),
      stage: 'preparing',
      percent: 0,
      statusText: t('dlPreparingChat')
    };

    state.downloads.set(downloadId, item);
    renderDownloadsList();

    showToast(t('toastChatDlStarted', { file: fileBaseName }));

    window.vodApi.startChatDownload({
      downloadId,
      vodInfo: {
        id: state.vod.id,
        title: state.vod.title,
        lengthSeconds: state.duration,
        channelId: state.vod.channel.id,
        channelLogin: state.vod.channel.login,
        channelName: state.vod.channel.displayName
      },
      outputPath,
      format,
      startSec: state.clipStart,
      endSec: state.clipEnd,
      isFullVod
    });
  }

  function formatDownloadTypeLabel(item) {
    if (item.isChat) {
      return item.isFullVod
        ? `${t('dlTypeFullChat')} • ${item.formatUpper}`
        : `${t('dlTypeClipChat')} ${item.rangeStr} • ${item.formatUpper}`;
    }
    const qLbl = item.qualityObj ? formatQualityLabel(item.qualityObj) : '';
    return item.isFullVod
      ? `${t('dlTypeFullVod')} • ${qLbl}`
      : `${t('dlTypeClip')} ${item.rangeStr} • ${qLbl}`;
  }

  function renderDownloadsList() {
    const items = Array.from(state.downloads.values()).reverse();
    el.downloadsCountBadge.textContent = String(items.length);

    if (items.length === 0) {
      el.downloadsList.innerHTML = '';
      el.downloadsList.appendChild(el.downloadsEmpty);
      el.downloadsEmpty.textContent = t('downloadsEmpty');
      el.downloadsEmpty.classList.remove('hidden');
      return;
    }

    el.downloadsEmpty.classList.add('hidden');
    el.downloadsList.innerHTML = '';

    for (const item of items) {
      const card = document.createElement('div');
      card.className = `dl-item ${item.stage}`;
      card.dataset.dlId = item.id;

      const top = document.createElement('div');
      top.className = 'dl-top';

      const nameEl = document.createElement('div');
      nameEl.className = 'dl-name';
      nameEl.textContent = item.fileName;

      const tagEl = document.createElement('div');
      tagEl.className = 'dl-tag';
      tagEl.textContent = `${item.percent || 0}%`;

      top.appendChild(nameEl);
      top.appendChild(tagEl);

      const subInfo = document.createElement('div');
      subInfo.className = 'dl-meta-row';
      subInfo.textContent = formatDownloadTypeLabel(item);

      const bar = document.createElement('div');
      bar.className = 'dl-progress-bar';
      const fill = document.createElement('div');
      fill.className = 'dl-progress-fill';
      fill.style.width = `${item.percent || 0}%`;
      bar.appendChild(fill);

      const bottom = document.createElement('div');
      bottom.className = 'dl-meta-row';

      const statusSpan = document.createElement('span');
      statusSpan.textContent = item.statusText;

      const actions = document.createElement('div');
      actions.className = 'dl-actions';

      if (item.stage === 'preparing' || item.stage === 'downloading' || item.stage === 'merging') {
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn btn-ghost btn-xs';
        cancelBtn.textContent = t('dlCancelBtn');
        cancelBtn.addEventListener('click', () => {
          window.vodApi.cancelDownload(item.id);
        });
        actions.appendChild(cancelBtn);
      } else if (item.stage === 'completed') {
        const openBtn = document.createElement('button');
        openBtn.className = 'btn btn-secondary btn-xs';
        openBtn.textContent = t('dlOpenBtn');
        openBtn.addEventListener('click', () => {
          window.vodApi.openFile(item.outputPath);
        });

        const folderBtn = document.createElement('button');
        folderBtn.className = 'btn btn-ghost btn-xs';
        folderBtn.textContent = t('dlFolderBtn');
        folderBtn.addEventListener('click', () => {
          window.vodApi.showInFolder(item.outputPath);
        });

        actions.appendChild(openBtn);
        actions.appendChild(folderBtn);
      }

      bottom.appendChild(statusSpan);
      bottom.appendChild(actions);

      card.appendChild(top);
      card.appendChild(subInfo);
      card.appendChild(bar);
      card.appendChild(bottom);

      el.downloadsList.appendChild(card);
    }
  }

  function handleDownloadProgress(payload) {
    const item = state.downloads.get(payload.downloadId);
    if (!item) return;

    item.stage = payload.stage || item.stage;
    if (typeof payload.percent === 'number') {
      item.percent = payload.percent;
    }

    if (payload.isChatDownload || item.isChat) {
      if (payload.stage === 'completed') {
        item.percent = 100;
        const sizeStr = formatBytes(payload.downloadedBytes || 0);
        item.statusText = payload.message ? `${payload.message} (${sizeStr})` : `${t('dlDone')} (${sizeStr})`;
        showToast(t('toastChatSaved', { file: item.fileName }), 'success');
      } else if (payload.stage === 'canceled') {
        item.statusText = t('dlCanceled');
      } else if (payload.stage === 'error') {
        item.statusText = payload.message || t('dlError');
        showToast(item.statusText, 'error');
      } else {
        item.statusText = payload.message || t('dlPreparingChat');
      }
      renderDownloadsList();
      return;
    }

    if (payload.stage === 'downloading') {
      const speedMb = payload.speedBps
        ? `${(payload.speedBps / (1024 * 1024)).toFixed(1)} ${t('mbsSpeedUnit')}`
        : '';
      const sizeStr = formatBytes(payload.downloadedBytes || 0);
      const segStr = `${payload.completedSegments}/${payload.totalSegments} ${t('segShort')}`;
      const etaStr = payload.etaSeconds ? ` • ~${payload.etaSeconds}${t('secShort')}` : '';
      item.statusText = `${segStr} • ${sizeStr}${speedMb ? ' • ' + speedMb : ''}${etaStr}`;
    } else if (payload.stage === 'merging') {
      item.statusText = t('dlMerging');
    } else if (payload.stage === 'completed') {
      item.percent = 100;
      item.statusText = `${t('dlDone')} (${formatBytes(payload.downloadedBytes || 0)})`;
      showToast(t('toastFileSaved', { file: item.fileName }), 'success');
    } else if (payload.stage === 'canceled') {
      item.statusText = t('dlCanceled');
    } else if (payload.stage === 'error') {
      item.statusText = payload.message || t('dlError');
      showToast(item.statusText, 'error');
    } else {
      item.statusText = t('dlPreparing');
    }

    renderDownloadsList();
  }

  function bumpPlayerActivity() {
    el.playerContainer.classList.remove('controls-idle');
    clearTimeout(state.idleTimer);
    if (document.fullscreenElement === el.playerContainer && !el.vodVideo.paused && !state.dragMode) {
      state.idleTimer = setTimeout(() => {
        el.playerContainer.classList.add('controls-idle');
      }, 2600);
    }
  }

  // ==================== ОБРАБОТЧИКИ СОБЫТИЙ ====================
  function bindEvents() {
    el.homeVodForm.addEventListener('submit', (e) => {
      e.preventDefault();
      openVodByUrl(el.homeUrlInput.value, false);
    });

    el.pasteClipboardBtn.addEventListener('click', async () => {
      const text = await window.vodApi.readClipboard();
      if (text) {
        el.homeUrlInput.value = text.trim();
        el.homeUrlInput.focus();
      }
    });

    el.brandHomeBtn.addEventListener('click', showHomeScreen);
    el.backToHomeBtn.addEventListener('click', showHomeScreen);

    el.quickGoBtn.addEventListener('click', () => {
      openVodByUrl(el.quickUrlInput.value, true);
    });
    el.quickUrlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        openVodByUrl(el.quickUrlInput.value, true);
      }
    });

    el.clearRecentBtn.addEventListener('click', async () => {
      state.settings = await window.vodApi.saveSettings({ recentVods: [] });
      renderRecentVods();
    });

    // Быстрое переключение языка RU <-> EN в шапке
    el.quickLangSwitchBtn.addEventListener('click', () => {
      const nextLang = state.lang === 'ru' ? 'en' : 'ru';
      applyLanguage(nextLang, true);
    });

    // Переключение колонки чата и таймкодов
    el.toggleChatTopBtn.addEventListener('click', () => {
      applyChatVisibility(!chatState.visible, true);
    });

    el.closeChatColumnBtn.addEventListener('click', () => {
      applyChatVisibility(false, true);
    });

    el.toggleChatTimestampsBtn.addEventListener('click', () => {
      applyChatTimestampsSetting(!chatState.showTimestamps, true);
    });

    el.chatMessagesList.addEventListener('scroll', () => {
      hideEmoteHover();
      const distFromBottom =
        el.chatMessagesList.scrollHeight -
        el.chatMessagesList.scrollTop -
        el.chatMessagesList.clientHeight;

      if (distFromBottom > 60) {
        chatState.autoScroll = false;
        el.chatScrollResumeBtn.classList.remove('hidden');
      } else {
        chatState.autoScroll = true;
        el.chatScrollResumeBtn.classList.add('hidden');
      }
    });

    el.chatScrollResumeBtn.addEventListener('click', () => {
      chatState.autoScroll = true;
      el.chatScrollResumeBtn.classList.add('hidden');
      scrollChatToBottom(true);
    });

    // Видеоплеер
    el.vodVideo.addEventListener('click', () => {
      if (el.vodVideo.paused) {
        el.vodVideo.play().catch(() => {});
      } else {
        el.vodVideo.pause();
      }
    });

    el.vodVideo.addEventListener('dblclick', toggleFullscreen);

    el.vodVideo.addEventListener('play', () => {
      el.playPauseIcon.textContent = '⏸';
      bumpPlayerActivity();
    });

    el.vodVideo.addEventListener('pause', () => {
      el.playPauseIcon.textContent = '▶';
      el.playerContainer.classList.remove('controls-idle');
    });

    el.vodVideo.addEventListener('waiting', () => {
      el.playerBuffering.classList.remove('hidden');
    });

    el.vodVideo.addEventListener('playing', () => {
      el.playerBuffering.classList.add('hidden');
    });

    el.vodVideo.addEventListener('canplay', () => {
      el.playerBuffering.classList.add('hidden');
    });

    el.vodVideo.addEventListener('timeupdate', updateTimelineProgress);
    el.vodVideo.addEventListener('progress', updateTimelineProgress);

    el.vodVideo.addEventListener('seeked', () => {
      scheduleChatResyncOnSeek(el.vodVideo.currentTime || 0);
    });

    el.playPauseBtn.addEventListener('click', () => {
      if (el.vodVideo.paused) el.vodVideo.play().catch(() => {});
      else el.vodVideo.pause();
    });

    el.seekBackBtn.addEventListener('click', () => {
      el.vodVideo.currentTime = Math.max(0, (el.vodVideo.currentTime || 0) - 10);
    });

    el.seekFwdBtn.addEventListener('click', () => {
      el.vodVideo.currentTime = Math.min(state.duration, (el.vodVideo.currentTime || 0) + 10);
    });

    el.muteBtn.addEventListener('click', () => {
      el.vodVideo.muted = !el.vodVideo.muted;
      el.muteBtn.textContent = el.vodVideo.muted || el.vodVideo.volume === 0 ? '🔇' : '🔊';
    });

    el.volumeSlider.addEventListener('input', () => {
      const v = parseFloat(el.volumeSlider.value);
      el.vodVideo.volume = v;
      el.vodVideo.muted = v === 0;
      el.muteBtn.textContent = v === 0 ? '🔇' : '🔊';
    });

    el.playbackSpeedSelect.addEventListener('change', () => {
      el.vodVideo.playbackRate = parseFloat(el.playbackSpeedSelect.value) || 1;
    });

    el.playerQualitySelect.addEventListener('change', () => {
      const idx = parseInt(el.playerQualitySelect.value, 10);
      const curTime = el.vodVideo.currentTime || 0;
      const wasPlaying = !el.vodVideo.paused;

      state.downloadQualityIndex = idx;
      el.downloadQualitySelect.value = String(idx);
      updateQualityEstimates();

      loadStreamQuality(idx, curTime, wasPlaying);
      showToast(t('toastPlayerQuality', { quality: formatQualityLabel(state.vod.qualities[idx]) }));
    });

    el.downloadQualitySelect.addEventListener('change', () => {
      state.downloadQualityIndex = parseInt(el.downloadQualitySelect.value, 10) || 0;
      updateQualityEstimates();
    });

    el.fullscreenBtn.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', bumpPlayerActivity);
    el.playerContainer.addEventListener('mousemove', bumpPlayerActivity);

    const setStartToCurrent = () => {
      const cur = el.vodVideo.currentTime || 0;
      const nextEnd = state.clipEnd <= cur + 1 ? Math.min(state.duration, cur + 30) : state.clipEnd;
      setClipBounds(cur, nextEnd, true);
      showToast(t('toastClipStartSet', { time: formatHMS(state.clipStart) }));
    };

    const setEndToCurrent = () => {
      const cur = Math.max(1, el.vodVideo.currentTime || 0);
      const nextStart = state.clipStart >= cur - 1 ? Math.max(0, cur - 30) : state.clipStart;
      setClipBounds(nextStart, cur, true);
      showToast(t('toastClipEndSet', { time: formatHMS(state.clipEnd) }));
    };

    el.markStartFromPlayerBtn.addEventListener('click', setStartToCurrent);
    el.markEndFromPlayerBtn.addEventListener('click', setEndToCurrent);
    el.setStartNowBtn.addEventListener('click', setStartToCurrent);
    el.setEndNowBtn.addEventListener('click', setEndToCurrent);

    el.jumpToStartBtn.addEventListener('click', () => {
      el.vodVideo.currentTime = state.clipStart;
    });

    el.jumpToEndBtn.addEventListener('click', () => {
      el.vodVideo.currentTime = state.clipEnd;
    });

    el.timelineWrapper.addEventListener('mousemove', (e) => {
      if (!state.dragMode) {
        showTimelinePreview(e.clientX);
      }
    });

    el.timelineWrapper.addEventListener('mouseleave', hideTimelinePreview);

    el.timelineHandleStart.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.dragMode = 'start';
      el.timelineHandleStart.classList.add('dragging');
      showTimelinePreview(e.clientX, state.clipStart, t('clipStartTooltip'));
    });

    el.timelineHandleEnd.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.dragMode = 'end';
      el.timelineHandleEnd.classList.add('dragging');
      showTimelinePreview(e.clientX, state.clipEnd, t('clipEndTooltip'));
    });

    el.timelineWrapper.addEventListener('pointerdown', (e) => {
      if (e.target === el.timelineHandleStart || e.target === el.timelineHandleEnd) return;
      e.preventDefault();
      state.dragMode = 'seek';
      const { seconds } = getSecondsFromPointerEvent(e);
      el.vodVideo.currentTime = seconds;
      updateTimelineProgress();
      showTimelinePreview(e.clientX, seconds);
    });

    window.addEventListener('pointermove', (e) => {
      if (!state.dragMode || !state.vod) return;
      const { seconds } = getSecondsFromPointerEvent(e);

      if (state.dragMode === 'start') {
        const clamped = Math.min(seconds, state.clipEnd - 1);
        setClipBounds(clamped, state.clipEnd, true);
        showTimelinePreview(e.clientX, state.clipStart, t('clipStartTooltip'));
      } else if (state.dragMode === 'end') {
        const clamped = Math.max(seconds, state.clipStart + 1);
        setClipBounds(state.clipStart, clamped, true);
        showTimelinePreview(e.clientX, state.clipEnd, t('clipEndTooltip'));
      } else if (state.dragMode === 'seek') {
        el.vodVideo.currentTime = seconds;
        updateTimelineProgress();
        showTimelinePreview(e.clientX, seconds);
      }
    });

    window.addEventListener('pointerup', () => {
      if (!state.dragMode) return;
      const prevMode = state.dragMode;
      el.timelineHandleStart.classList.remove('dragging');
      el.timelineHandleEnd.classList.remove('dragging');
      state.dragMode = null;
      el.timelineTooltip.classList.add('hidden');

      if (prevMode === 'seek') {
        scheduleChatResyncOnSeek(el.vodVideo.currentTime || 0);
      }
    });

    el.clipStartRange.addEventListener('input', () => {
      const val = parseFloat(el.clipStartRange.value);
      setClipBounds(Math.min(val, state.clipEnd - 1), state.clipEnd, true);
    });

    el.clipEndRange.addEventListener('input', () => {
      const val = parseFloat(el.clipEndRange.value);
      setClipBounds(state.clipStart, Math.max(val, state.clipStart + 1), true);
    });

    const commitStartInput = () => {
      const parsed = parseHMS(el.clipStartInput.value);
      if (parsed === null) {
        el.clipStartInput.value = formatHMS(state.clipStart);
        return;
      }
      const nextEnd = parsed >= state.clipEnd ? Math.min(state.duration, parsed + 30) : state.clipEnd;
      setClipBounds(parsed, nextEnd, true);
    };

    const commitEndInput = () => {
      const parsed = parseHMS(el.clipEndInput.value);
      if (parsed === null) {
        el.clipEndInput.value = formatHMS(state.clipEnd);
        return;
      }
      const nextStart = parsed <= state.clipStart ? Math.max(0, parsed - 30) : state.clipStart;
      setClipBounds(nextStart, parsed, true);
    };

    el.clipStartInput.addEventListener('change', commitStartInput);
    el.clipStartInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitStartInput();
        el.clipStartInput.blur();
      }
    });

    el.clipEndInput.addEventListener('change', commitEndInput);
    el.clipEndInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitEndInput();
        el.clipEndInput.blur();
      }
    });

    el.previewClipBtn.addEventListener('click', () => {
      state.isPreviewingClip = true;
      el.previewClipBadge.classList.remove('hidden');
      el.vodVideo.currentTime = state.clipStart;
      el.vodVideo.play().catch(() => {});
    });

    el.stopPreviewBadgeBtn.addEventListener('click', () => {
      state.isPreviewingClip = false;
      el.previewClipBadge.classList.add('hidden');
    });

    el.aroundCurrentBtn.addEventListener('click', () => {
      const cur = el.vodVideo.currentTime || 0;
      const s = Math.max(0, cur - 30);
      const e = Math.min(state.duration, cur + 30);
      setClipBounds(s, e, true);
    });

    el.downloadClipBtn.addEventListener('click', () => triggerDownload(false));
    el.downloadFullVodBtn.addEventListener('click', () => triggerDownload(true));
    el.downloadClipChatBtn.addEventListener('click', () => triggerChatDownload(false));
    el.downloadFullChatBtn.addEventListener('click', () => triggerChatDownload(true));
    el.quickDownloadChatHeaderBtn.addEventListener('click', () => triggerChatDownload(true));

    // Настройки (Язык и OAuth токен)
    const closeSettings = () => el.settingsModal.classList.add('hidden');
    el.openSettingsBtn.addEventListener('click', () => {
      el.settingsLanguageSelect.value = state.lang;
      el.authTokenInput.value = state.settings.authToken || '';
      el.settingsModal.classList.remove('hidden');
    });
    el.closeSettingsBtn.addEventListener('click', closeSettings);
    el.cancelSettingsBtn.addEventListener('click', closeSettings);
    el.saveSettingsBtn.addEventListener('click', async () => {
      const chosenLang = el.settingsLanguageSelect.value === 'en' ? 'en' : 'ru';
      state.settings = await window.vodApi.saveSettings({
        language: chosenLang,
        authToken: el.authTokenInput.value.trim()
      });
      applyLanguage(chosenLang, false);
      closeSettings();
      showToast(t('toastSettingsSaved'), 'success');
    });

    // Горячие клавиши
    window.addEventListener('keydown', (e) => {
      if (el.playerScreen.classList.contains('hidden')) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (el.vodVideo.paused) el.vodVideo.play().catch(() => {});
        else el.vodVideo.pause();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        el.vodVideo.currentTime = Math.max(0, (el.vodVideo.currentTime || 0) - 10);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        el.vodVideo.currentTime = Math.min(state.duration, (el.vodVideo.currentTime || 0) + 10);
      } else if (e.code === 'KeyI' || e.key === '[') {
        e.preventDefault();
        setStartToCurrent();
      } else if (e.code === 'KeyO' || e.key === ']') {
        e.preventDefault();
        setEndToCurrent();
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        el.muteBtn.click();
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        toggleFullscreen();
      }
    });

    window.vodApi.onDownloadProgress(handleDownloadProgress);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.playerContainer.requestFullscreen().catch(() => {});
    }
  }

  async function init() {
    const saved = await window.vodApi.getSettings();
    state.settings = { ...state.settings, ...saved };

    applyLanguage(state.settings.language || 'ru', false);
    applyChatVisibility(state.settings.showChat !== false, false);
    applyChatTimestampsSetting(state.settings.showChatTimestamps !== false, false);

    renderRecentVods();
    bindEvents();
  }

  init();
})();
