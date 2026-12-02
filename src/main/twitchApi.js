const CLIENT_IDS = [
  'kimne78kx3ncx6brgo4mv6wki5h1ko',
  'ue6666qo983tsx6so1t0vnawi233wa'
];

/**
 * Парсит таймкод из параметра ?t=01h23m45s или просто секунд
 */
function parseTwitchTimestamp(raw) {
  if (!raw) return 0;
  const str = String(raw).trim().toLowerCase();
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10);
  }
  const match = str.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) return 0;
  const h = parseInt(match[1] || '0', 10);
  const m = parseInt(match[2] || '0', 10);
  const s = parseInt(match[3] || '0', 10);
  return h * 3600 + m * 60 + s;
}

/**
 * Извлекает ID VOD и стартовый таймкод из ссылки или строки ID
 */
function parseVodInput(input, lang = 'ru') {
  const isEn = lang === 'en';
  if (!input || typeof input !== 'string') {
    throw new Error(isEn ? 'Please enter a Twitch VOD link.' : 'Введите ссылку на Twitch VOD.');
  }

  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error(isEn ? 'Please enter a Twitch VOD link.' : 'Введите ссылку на Twitch VOD.');
  }

  // Просто числовой ID
  if (/^\d{7,15}$/.test(trimmed)) {
    return { vodId: trimmed, initialTimeSeconds: 0 };
  }

  // Добавляем протокол, если пользователь вставил twitch.tv/videos/...
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let urlObj;
  try {
    urlObj = new URL(normalized);
  } catch {
    throw new Error(
      isEn
        ? 'Invalid URL format. Example: https://www.twitch.tv/videos/2931942986'
        : 'Некорректный формат ссылки. Пример: https://www.twitch.tv/videos/2931942986'
    );
  }

  const host = urlObj.hostname.toLowerCase();
  if (!host.endsWith('twitch.tv')) {
    throw new Error(
      isEn ? 'Only links from twitch.tv are supported.' : 'Поддерживаются только ссылки с сайта twitch.tv.'
    );
  }

  if (host === 'clips.twitch.tv' || /\/clip\//i.test(urlObj.pathname)) {
    throw new Error(
      isEn
        ? 'This is a Twitch Clip link, not a VOD. Paste a link like https://www.twitch.tv/videos/...'
        : 'Это ссылка на клип, а не на VOD. Вставьте ссылку вида https://www.twitch.tv/videos/...'
    );
  }

  const patterns = [
    /^\/videos\/(\d+)/i,
    /^\/[^/]+\/v\/(\d+)/i,
    /^\/[^/]+\/video\/(\d+)/i
  ];

  for (const regex of patterns) {
    const m = urlObj.pathname.match(regex);
    if (m && m[1]) {
      const initialTimeSeconds = parseTwitchTimestamp(urlObj.searchParams.get('t'));
      return { vodId: m[1], initialTimeSeconds };
    }
  }

  throw new Error(
    isEn
      ? 'Could not extract VOD ID from URL. Use a link like https://www.twitch.tv/videos/123456789'
      : 'Не удалось найти ID записи в ссылке. Используйте ссылку вида https://www.twitch.tv/videos/123456789'
  );
}

/**
 * Выполняет запрос к Twitch GraphQL с перебором резервных Client-ID
 */
async function gqlRequest(payload, authToken = '') {
  let lastError = null;
  const cleanToken = (authToken || '').trim().replace(/^(oauth|bearer)\s+/i, '');

  for (const clientId of CLIENT_IDS) {
    try {
      const headers = {
        'Client-ID': clientId,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      };
      if (cleanToken) {
        headers.Authorization = `OAuth ${cleanToken}`;
      }

      const res = await fetch('https://gql.twitch.tv/gql', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        lastError = new Error(`Ошибка ответа Twitch API (HTTP ${res.status})`);
        continue;
      }

      const json = await res.json();
      if (json.errors && json.errors.length > 0 && !json.data) {
        lastError = new Error(json.errors[0].message || 'Ошибка GraphQL Twitch');
        continue;
      }

      return json;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('Не удалось подключиться к серверам Twitch.');
}

/**
 * Разбирает строку атрибутов вида KEY="VALUE",FOO=BAR
 */
function parseM3U8Attributes(attrString) {
  const attrs = {};
  const regex = /([A-Z0-9-]+)=("([^"]*)"|([^,]*))/g;
  let match;
  while ((match = regex.exec(attrString)) !== null) {
    const key = match[1];
    const value = match[3] !== undefined ? match[3] : match[4];
    attrs[key] = value;
  }
  return attrs;
}

/**
 * Парсит мастер-плейлист Usher .m3u8 и возвращает отсортированный список качеств
 */
function parseMasterM3U8(m3u8Text) {
  const lines = m3u8Text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const mediaNames = {};
  for (const line of lines) {
    if (line.startsWith('#EXT-X-MEDIA:')) {
      const attrs = parseM3U8Attributes(line.slice('#EXT-X-MEDIA:'.length));
      if (attrs['GROUP-ID'] && attrs.NAME) {
        mediaNames[attrs['GROUP-ID']] = attrs.NAME;
      }
    }
  }

  const qualities = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const attrs = parseM3U8Attributes(line.slice('#EXT-X-STREAM-INF:'.length));
      let urlLine = '';
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].startsWith('#')) {
          urlLine = lines[j];
          i = j;
          break;
        }
      }
      if (!urlLine) continue;

      const groupId = attrs.VIDEO || 'unknown';
      const rawName = mediaNames[groupId] || groupId;
      const resolution = attrs.RESOLUTION || '';
      const bandwidth = parseInt(attrs.BANDWIDTH || '0', 10);
      const frameRate = attrs['FRAME-RATE'] ? Math.round(parseFloat(attrs['FRAME-RATE'])) : 0;

      let width = 0;
      let height = 0;
      if (resolution.includes('x')) {
        const [w, h] = resolution.split('x').map((n) => parseInt(n, 10));
        width = w || 0;
        height = h || 0;
      } else {
        const hm = rawName.match(/(\d{3,4})p/i);
        if (hm) height = parseInt(hm[1], 10);
      }

      const isAudioOnly = groupId === 'audio_only' || (!height && /audio/i.test(rawName));
      const isSource = groupId === 'chunked' || /source/i.test(rawName);

      let label;
      if (isAudioOnly) {
        label = 'Только аудио';
      } else if (height > 0) {
        const fpsSuffix = frameRate >= 50 ? `${frameRate}` : '';
        label = `${height}p${fpsSuffix}${isSource ? ' (Источник)' : ''}`;
      } else {
        label = isSource ? `${rawName} (Источник)` : rawName;
      }

      qualities.push({
        id: groupId,
        label,
        rawName,
        resolution,
        width,
        height,
        frameRate,
        bandwidth,
        codecs: attrs.CODECS || '',
        isSource,
        isAudioOnly,
        url: urlLine
      });
    }
  }

  qualities.sort((a, b) => {
    if (a.isAudioOnly !== b.isAudioOnly) return a.isAudioOnly ? 1 : -1;
    if (a.isSource !== b.isSource) return a.isSource ? -1 : 1;
    if (b.height !== a.height) return b.height - a.height;
    if (b.frameRate !== a.frameRate) return b.frameRate - a.frameRate;
    return b.bandwidth - a.bandwidth;
  });

  return qualities;
}

/**
 * Загружает данные storyboard для превью кадров на таймлайне
 */
async function fetchStoryboard(seekPreviewsURL) {
  if (!seekPreviewsURL) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(seekPreviewsURL, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;

    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return null;

    // Выбираем high или последний доступный вариант
    const chosen = list.find((item) => item.quality === 'high') || list[list.length - 1];
    if (!chosen || !Array.isArray(chosen.images) || chosen.images.length === 0) return null;

    const baseUrl = new URL('.', seekPreviewsURL).href;
    return {
      width: chosen.width,
      height: chosen.height,
      cols: chosen.cols,
      rows: chosen.rows,
      count: chosen.count,
      interval: chosen.interval,
      images: chosen.images.map((img) => new URL(img, baseUrl).href)
    };
  } catch {
    return null;
  }
}

/**
 * Получает полную информацию о Twitch VOD, список качеств и ссылку на поток
 */
async function getVodInfo(input, authToken = '', lang = 'ru') {
  const isEn = lang === 'en';
  const { vodId, initialTimeSeconds } = parseVodInput(input, lang);

  const [metaJson, tokenJson] = await Promise.all([
    gqlRequest(
      {
        query: `query($id: ID!) {
          video(id: $id) {
            id
            title
            lengthSeconds
            createdAt
            viewCount
            seekPreviewsURL
            previewThumbnailURL(width: 640, height: 360)
            game { name }
            owner {
              id
              login
              displayName
              profileImageURL(width: 70)
            }
          }
        }`,
        variables: { id: vodId }
      },
      authToken
    ),
    gqlRequest(
      {
        operationName: 'PlaybackAccessToken_Template',
        query:
          'query PlaybackAccessToken_Template($login: String!, $isLive: Boolean!, $vodID: ID!, $isVod: Boolean!, $playerType: String!, $platform: String!) { streamPlaybackAccessToken(channelName: $login, params: {platform: $platform, playerBackend: "mediaplayer", playerType: $playerType}) @include(if: $isLive) { value signature authorization { isForbidden forbiddenReasonCode } __typename } videoPlaybackAccessToken(id: $vodID, params: {platform: $platform, playerBackend: "mediaplayer", playerType: $playerType}) @include(if: $isVod) { value signature __typename } }',
        variables: {
          isLive: false,
          login: '',
          isVod: true,
          vodID: vodId,
          playerType: 'site',
          platform: 'web'
        }
      },
      authToken
    )
  ]);

  const video = metaJson?.data?.video;
  if (!video) {
    throw new Error(
      isEn
        ? `VOD with ID ${vodId} was not found or has been deleted.`
        : `VOD с ID ${vodId} не найден или был удалён.`
    );
  }

  const token = tokenJson?.data?.videoPlaybackAccessToken;
  if (!token?.value || !token?.signature) {
    throw new Error(
      isEn
        ? 'Failed to obtain Twitch playback access token.'
        : 'Не удалось получить токен воспроизведения Twitch.'
    );
  }

  let parsedTokenValue = null;
  try {
    parsedTokenValue = JSON.parse(token.value);
  } catch {
    // ignore
  }

  if (parsedTokenValue?.authorization?.forbidden) {
    const reason = parsedTokenValue.authorization.reason || 'RESTRICTED';
    throw new Error(
      isEn
        ? `Access to this VOD is restricted (${reason}). It may be subscriber-only. You can provide your Twitch OAuth token in Settings.`
        : `Доступ к записи ограничен (${reason}). Вероятно, VOD доступен только платным подписчикам канала. Вы можете указать OAuth-токен Twitch в настройках.`
    );
  }

  const usherParams = new URLSearchParams({
    nauth: token.value,
    nauthsig: token.signature,
    allow_source: 'true',
    allow_audio_only: 'true',
    player: 'twitchweb'
  });

  const masterPlaylistUrl = `https://usher.ttvnw.net/vod/${vodId}.m3u8?${usherParams.toString()}`;
  const m3u8Res = await fetch(masterPlaylistUrl);

  if (!m3u8Res.ok) {
    if (m3u8Res.status === 403) {
      throw new Error(
        isEn
          ? 'Twitch rejected stream access (HTTP 403). This VOD may be subscriber-only.'
          : 'Сервер Twitch отклонил доступ к потоку (403). Запись может быть доступна только для подписчиков.'
      );
    }
    throw new Error(
      isEn
        ? `Failed to load VOD playlist (HTTP ${m3u8Res.status}).`
        : `Не удалось загрузить плейлист VOD (HTTP ${m3u8Res.status}).`
    );
  }

  const masterM3U8 = await m3u8Res.text();
  const qualities = parseMasterM3U8(masterM3U8);

  if (qualities.length === 0) {
    throw new Error(
      isEn
        ? 'No quality variants found in VOD playlist.'
        : 'В плейлисте VOD не найдено доступных вариантов качества.'
    );
  }

  const storyboard = await fetchStoryboard(video.seekPreviewsURL);

  return {
    id: video.id,
    title: video.title || `Twitch VOD #${video.id}`,
    lengthSeconds: video.lengthSeconds || 0,
    createdAt: video.createdAt || null,
    viewCount: video.viewCount || 0,
    thumbnailUrl: video.previewThumbnailURL || '',
    gameName: video.game?.name || '',
    channel: {
      id: video.owner?.id || '',
      login: video.owner?.login || '',
      displayName: video.owner?.displayName || video.owner?.login || 'Twitch',
      avatarUrl: video.owner?.profileImageURL || ''
    },
    initialTimeSeconds,
    masterPlaylistUrl,
    qualities,
    storyboard
  };
}

module.exports = {
  parseVodInput,
  parseTwitchTimestamp,
  gqlRequest,
  getVodInfo
};
