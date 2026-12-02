const fsp = require('fs/promises');
const fs = require('fs');
const path = require('path');
const { getChannelChatResources, fetchVodComments } = require('./chatService');

const DEFAULT_NAME_COLORS = [
  '#ff4a6b', '#00e5ff', '#ad6eff', '#00e676', '#ff9100',
  '#40c4ff', '#ff6e40', '#69f0ae', '#ea80fc', '#ffd740',
  '#18ffff', '#ff80ab', '#8c9eff', '#b2ff59'
];

function formatHMS(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

function formatTwitchUrlTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}h${String(mins).padStart(2, '0')}m${String(secs).padStart(2, '0')}s`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getReadableAuthorColor(hexColor, authorName) {
  if (hexColor && /^#[0-9a-f]{6}$/i.test(hexColor)) {
    const r = parseInt(hexColor.slice(1, 3), 16);
    const g = parseInt(hexColor.slice(3, 5), 16);
    const b = parseInt(hexColor.slice(5, 7), 16);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum >= 85) return hexColor;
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

/**
 * Разбирает сообщение на токены с учётом нативных смайлов Twitch и 7TV/BTTV/FFZ
 */
function tokenizeCommentFragments(fragments, emotesMap) {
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
        if (cleanWord && Object.prototype.hasOwnProperty.call(emotesMap, cleanWord)) {
          tokens.push({
            type: 'emote',
            ...emotesMap[cleanWord]
          });
        } else {
          tokens.push({ type: 'text', value: part });
        }
      }
    }
  }
  return tokens;
}

/**
 * Генерирует самодостаточный HTML-файл чата с поддержкой BTTV/FFZ/7TV и поиском
 */
function buildHtmlExport({ vodInfo, comments, emotesMap, badgesMap, rangeStart, rangeEnd, isFullVod, lang = 'ru' }) {
  const isEn = lang === 'en';
  const rangeLabel = isFullVod
    ? isEn
      ? `Full VOD (00:00:00 – ${formatHMS(rangeEnd)})`
      : `Весь VOD (00:00:00 – ${formatHMS(rangeEnd)})`
    : isEn
      ? `Clip ${formatHMS(rangeStart)} – ${formatHMS(rangeEnd)}`
      : `Фрагмент ${formatHMS(rangeStart)} – ${formatHMS(rangeEnd)}`;

  const messageRowsHtml = comments.map((c) => {
    const timeStr = formatHMS(c.offset);
    const vodJumpUrl = `https://www.twitch.tv/videos/${encodeURIComponent(vodInfo.id)}?t=${formatTwitchUrlTime(c.offset)}`;
    const color = getReadableAuthorColor(c.color, c.login || c.author);

    let badgesHtml = '';
    for (const bKey of c.badges || []) {
      if (Object.prototype.hasOwnProperty.call(badgesMap, bKey)) {
        const b = badgesMap[bKey];
        badgesHtml += `<img class="badge" src="${escapeHtml(b.image1x)}" alt="${escapeHtml(b.title)}" title="${escapeHtml(b.title)}" />`;
      }
    }

    const tokens = tokenizeCommentFragments(c.fragments, emotesMap);
    const htmlParts = [];
    let openEmoteBox = null;
    let pendingSpace = '';

    const closeBoxIfOpen = () => {
      if (openEmoteBox) {
        htmlParts.push(`<span class="emote-box">${openEmoteBox.join('')}</span>`);
        openEmoteBox = null;
      }
    };

    const flushSpace = () => {
      if (pendingSpace) {
        htmlParts.push(escapeHtml(pendingSpace));
        pendingSpace = '';
      }
    };

    for (const tok of tokens) {
      if (tok.type === 'space') {
        if (openEmoteBox) {
          pendingSpace += tok.value;
        } else {
          htmlParts.push(escapeHtml(tok.value));
        }
      } else if (tok.type === 'emote') {
        const titleAttr = `${tok.code} (${tok.provider})`;
        const srcsetAttr =
          tok.url2x && tok.url2x !== tok.url1x
            ? ` srcset="${escapeHtml(tok.url1x)} 1x, ${escapeHtml(tok.url2x)} 2x"`
            : '';
        if (tok.zeroWidth && openEmoteBox) {
          pendingSpace = '';
          openEmoteBox.push(
            `<img class="emote zw" src="${escapeHtml(tok.url1x)}"${srcsetAttr} alt="${escapeHtml(tok.code)}" title="${escapeHtml(titleAttr)}" />`
          );
        } else {
          closeBoxIfOpen();
          flushSpace();
          openEmoteBox = [
            `<img class="emote" src="${escapeHtml(tok.url1x)}"${srcsetAttr} alt="${escapeHtml(tok.code)}" title="${escapeHtml(titleAttr)}" />`
          ];
        }
      } else {
        closeBoxIfOpen();
        flushSpace();
        htmlParts.push(escapeHtml(tok.value));
      }
    }
    closeBoxIfOpen();
    flushSpace();

    return `<div class="msg"><a class="ts" href="${vodJumpUrl}" target="_blank" rel="noopener">[${timeStr}]</a>${badgesHtml}<span class="author" style="color:${escapeHtml(color)}">${escapeHtml(c.author)}</span><span class="colon">:</span> <span class="body">${htmlParts.join('')}</span></div>`;
  });

  return `<!DOCTYPE html>
<html lang="${isEn ? 'en' : 'ru'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${isEn ? 'VOD Chat' : 'Чат VOD'} — ${escapeHtml(vodInfo.title)}</title>
  <style>
    :root {
      color-scheme: dark;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #0e0e10;
      color: #efeff1;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      font-size: 14px;
      line-height: 1.5;
    }
    .header {
      position: sticky;
      top: 0;
      z-index: 10;
      background: rgba(24, 24, 27, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid #2d2d35;
      padding: 14px 22px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .meta h1 {
      margin: 0 0 4px;
      font-size: 17px;
    }
    .sub {
      color: #adadb8;
      font-size: 12.5px;
    }
    .sub a {
      color: #bf94ff;
      text-decoration: none;
    }
    .search-input {
      width: 300px;
      max-width: 100%;
      height: 36px;
      padding: 0 12px;
      border-radius: 8px;
      border: 1px solid #35353f;
      background: #121215;
      color: #efeff1;
      outline: none;
    }
    .search-input:focus {
      border-color: #9147ff;
    }
    .chat-wrap {
      max-width: 960px;
      margin: 0 auto;
      padding: 14px 20px 40px;
    }
    .msg {
      padding: 4px 8px;
      border-radius: 5px;
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }
    .msg:hover {
      background: rgba(255, 255, 255, 0.04);
    }
    .ts {
      color: #7a7a85;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      text-decoration: none;
      margin-right: 6px;
    }
    .ts:hover {
      color: #00e5ff;
      text-decoration: underline;
    }
    .badge {
      width: 18px;
      height: 18px;
      vertical-align: middle;
      margin-right: 3px;
      margin-top: -2px;
    }
    .author {
      font-weight: 700;
    }
    .colon {
      color: #adadb8;
      margin-right: 4px;
    }
    .emote-box {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      vertical-align: middle;
      margin: -3px 1px;
    }
    .emote {
      height: 28px;
      width: auto;
      max-width: 110px;
      vertical-align: middle;
    }
    .emote.zw {
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="meta">
      <h1>${escapeHtml(vodInfo.title)}</h1>
      <div class="sub">
        ${isEn ? 'Channel' : 'Канал'}: <strong>${escapeHtml(vodInfo.channelName)}</strong> •
        ${escapeHtml(rangeLabel)} •
        ${isEn ? 'Messages' : 'Сообщений'}: <strong id="msgCount">${comments.length}</strong> •
        <a href="https://www.twitch.tv/videos/${encodeURIComponent(vodInfo.id)}" target="_blank" rel="noopener">${isEn ? 'Open VOD on Twitch' : 'Открыть VOD на Twitch'}</a>
      </div>
    </div>
    <input type="search" id="searchBox" class="search-input" placeholder="${isEn ? 'Search by username or message...' : 'Поиск по нику или тексту...'}" />
  </header>
  <main class="chat-wrap" id="chatContainer">
${messageRowsHtml.join('\n')}
  </main>
  <script>
    const box = document.getElementById('searchBox');
    const rows = Array.from(document.querySelectorAll('#chatContainer .msg'));
    const countEl = document.getElementById('msgCount');
    box.addEventListener('input', () => {
      const q = box.value.trim().toLowerCase();
      let visible = 0;
      for (const r of rows) {
        const show = !q || r.textContent.toLowerCase().includes(q);
        r.style.display = show ? '' : 'none';
        if (show) visible++;
      }
      countEl.textContent = String(visible);
    });
  </script>
</body>
</html>`;
}

/**
 * Генерирует чистый текстовый лог (.txt)
 */
function buildTxtExport({ vodInfo, comments, rangeStart, rangeEnd, isFullVod, lang = 'ru' }) {
  const isEn = lang === 'en';
  const header = [
    `VOD: ${vodInfo.title} (https://www.twitch.tv/videos/${vodInfo.id})`,
    `${isEn ? 'Channel' : 'Канал'}: ${vodInfo.channelName}`,
    `${isEn ? 'Range' : 'Диапазон'}: ${isFullVod ? `${isEn ? 'Full VOD' : 'Весь VOD'} (00:00:00 - ${formatHMS(rangeEnd)})` : `${formatHMS(rangeStart)} - ${formatHMS(rangeEnd)}`}`,
    `${isEn ? 'Total messages' : 'Всего сообщений'}: ${comments.length}`,
    '='.repeat(64),
    ''
  ];

  const lines = comments.map((c) => {
    const rawText = (c.fragments || []).map((f) => f.text || '').join('');
    const cleanText = rawText.replace(/[\u{E0000}-\u{E007F}\u034f\u200b-\u200d\ufeff]/gu, '').trim();
    return `[${formatHMS(c.offset)}] ${c.author}: ${cleanText}`;
  });

  return header.concat(lines).join('\r\n') + '\r\n';
}

/**
 * Генерирует подробный JSON-файл (.json) с метаданными и распознанными смайлами
 */
function buildJsonExport({ vodInfo, comments, emotesMap, rangeStart, rangeEnd, isFullVod }) {
  const payload = {
    vod: {
      id: vodInfo.id,
      title: vodInfo.title,
      channelId: vodInfo.channelId || '',
      channelLogin: vodInfo.channelLogin || '',
      channelName: vodInfo.channelName || '',
      url: `https://www.twitch.tv/videos/${vodInfo.id}`,
      isFullVod,
      rangeStartSeconds: rangeStart,
      rangeEndSeconds: rangeEnd
    },
    exportedAt: new Date().toISOString(),
    totalMessages: comments.length,
    messages: comments.map((c) => ({
      id: c.id,
      offsetSeconds: c.offset,
      timestamp: formatHMS(c.offset),
      author: c.author,
      login: c.login,
      color: c.color,
      badges: c.badges,
      text: (c.fragments || []).map((f) => f.text || '').join(''),
      tokens: tokenizeCommentFragments(c.fragments, emotesMap)
    }))
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Скачивает чат записи (весь или выбранный фрагмент) и сохраняет в HTML / TXT / JSON
 */
async function downloadVodChat({
  downloadId,
  vodInfo, // { id, title, lengthSeconds, channelId, channelLogin, channelName }
  outputPath,
  format = 'html', // 'html' | 'txt' | 'json'
  startSec = 0,
  endSec = 0,
  isFullVod = false,
  authToken = '',
  lang = 'ru',
  signal,
  onProgress
}) {
  const isEn = lang === 'en';
  const emit = (data) => {
    if (typeof onProgress === 'function') {
      onProgress({ downloadId, ...data });
    }
  };

  const checkAborted = () => {
    if (signal?.aborted) {
      const err = new Error(isEn ? 'Chat download canceled by user.' : 'Загрузка чата отменена пользователем.');
      err.code = 'ABORTED';
      throw err;
    }
  };

  checkAborted();

  const totalVodDuration = Math.max(1, Number(vodInfo.lengthSeconds) || 1);
  const rangeStart = isFullVod ? 0 : Math.max(0, Number(startSec) || 0);
  const rangeEnd = isFullVod
    ? totalVodDuration
    : Math.min(totalVodDuration, Math.max(rangeStart + 1, Number(endSec) || totalVodDuration));

  emit({
    stage: 'preparing',
    percent: 2,
    message: isEn
      ? 'Loading 7TV / BTTV / FFZ emotes and channel badges...'
      : 'Загрузка смайликов 7TV / BTTV / FFZ и значков канала...'
  });

  // Загружаем смайлики и значки для рендера HTML / JSON
  const resources =
    format === 'txt'
      ? { emotes: {}, badges: {} }
      : await getChannelChatResources({
          channelId: vodInfo.channelId,
          channelLogin: vodInfo.channelLogin,
          authToken
        });

  checkAborted();

  const totalSpan = Math.max(1, rangeEnd - rangeStart);
  // Для длинных записей делим временную шкалу на параллельные секции (до 5 потоков)
  const workerCount = Math.min(5, Math.max(1, Math.ceil(totalSpan / 600)));
  const chunkSpan = totalSpan / workerCount;

  const collectedMap = new Map();
  const workerCovered = new Array(workerCount).fill(0);
  let lastEmitAt = 0;

  const reportChatProgress = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmitAt < 200) return;
    lastEmitAt = now;

    const coveredSum = workerCovered.reduce((acc, v) => acc + v, 0);
    const ratio = Math.min(1, coveredSum / totalSpan);
    const percent = Math.min(95, Math.max(4, Math.round(ratio * 95)));

    emit({
      stage: 'downloading',
      percent,
      downloadedMessages: collectedMap.size,
      message: isEn
        ? `Downloaded messages: ${collectedMap.size.toLocaleString('en-US')}`
        : `Скачано сообщений: ${collectedMap.size.toLocaleString('ru-RU')}`
    });
  };

  reportChatProgress(true);

  let fatalErr = null;

  const workers = Array.from({ length: workerCount }, async (_, idx) => {
    const cStart = rangeStart + idx * chunkSpan;
    const cEnd = idx === workerCount - 1 ? rangeEnd : rangeStart + (idx + 1) * chunkSpan;
    let curOffset = Math.max(0, Math.floor(cStart));

    while (curOffset <= cEnd && !fatalErr) {
      if (signal?.aborted) return;

      let res;
      try {
        res = await fetchVodComments({
          vodId: vodInfo.id,
          offsetSeconds: curOffset,
          authToken
        });
      } catch (err) {
        if (signal?.aborted) return;
        fatalErr = err;
        return;
      }

      const list = res?.comments || [];
      if (list.length === 0) {
        workerCovered[idx] = cEnd - cStart;
        reportChatProgress(false);
        break;
      }

      for (const comment of list) {
        if (comment.offset >= rangeStart && comment.offset <= rangeEnd + 0.999) {
          if (!collectedMap.has(comment.id)) {
            collectedMap.set(comment.id, comment);
          }
        }
      }

      const lastOff = list[list.length - 1].offset;
      if (!res.hasNextPage || lastOff > cEnd) {
        workerCovered[idx] = cEnd - cStart;
        reportChatProgress(false);
        break;
      }

      // Если на одной секунде было >58 сообщений, сдвигаемся на +1с; иначе на lastOff, чтобы не потерять хвост секунды
      if (lastOff <= curOffset) {
        curOffset += 1;
      } else {
        curOffset = lastOff;
      }

      workerCovered[idx] = Math.min(cEnd - cStart, Math.max(0, curOffset - cStart));
      reportChatProgress(false);
    }
  });

  await Promise.all(workers);

  checkAborted();
  if (fatalErr) {
    throw fatalErr;
  }

  // Сортируем все собранные сообщения строго по времени
  const sortedComments = Array.from(collectedMap.values()).sort((a, b) => a.offset - b.offset);

  emit({
    stage: 'merging',
    percent: 97,
    downloadedMessages: sortedComments.length,
    message: isEn
      ? `Writing file (${sortedComments.length.toLocaleString('en-US')} msgs)...`
      : `Формирование файла (${sortedComments.length.toLocaleString('ru-RU')} сообщ.)...`
  });

  let content = '';
  const fmt = String(format || 'html').toLowerCase();
  if (fmt === 'txt') {
    content = buildTxtExport({
      vodInfo,
      comments: sortedComments,
      rangeStart,
      rangeEnd,
      isFullVod,
      lang
    });
  } else if (fmt === 'json') {
    content = buildJsonExport({
      vodInfo,
      comments: sortedComments,
      emotesMap: resources.emotes || {},
      rangeStart,
      rangeEnd,
      isFullVod
    });
  } else {
    content = buildHtmlExport({
      vodInfo,
      comments: sortedComments,
      emotesMap: resources.emotes || {},
      badgesMap: resources.badges || {},
      rangeStart,
      rangeEnd,
      isFullVod,
      lang
    });
  }

  checkAborted();

  try {
    await fsp.mkdir(path.dirname(outputPath), { recursive: true });
    await fsp.writeFile(outputPath, content, 'utf8');
    const stat = await fsp.stat(outputPath);

    emit({
      stage: 'completed',
      percent: 100,
      downloadedBytes: stat.size,
      totalMessages: sortedComments.length,
      outputPath,
      message: isEn
        ? `Done • ${sortedComments.length.toLocaleString('en-US')} msgs`
        : `Готово • ${sortedComments.length.toLocaleString('ru-RU')} сообщ.`
    });

    return {
      outputPath,
      fileSize: stat.size,
      totalMessages: sortedComments.length
    };
  } catch (err) {
    try {
      if (fs.existsSync(outputPath)) {
        await fsp.unlink(outputPath);
      }
    } catch {
      // ignore
    }
    throw err;
  }
}

module.exports = {
  downloadVodChat
};
