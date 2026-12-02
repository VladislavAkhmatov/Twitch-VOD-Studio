const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const ffmpegStaticPath = require('ffmpeg-static');

/**
 * Корректирует путь к ffmpeg-static при упаковке в asar (на случай сборки .exe)
 */
function getFfmpegPath() {
  if (!ffmpegStaticPath) {
    throw new Error('Бинарный файл FFmpeg не найден.');
  }
  return ffmpegStaticPath.replace('app.asar', 'app.asar.unpacked');
}

/**
 * Разбирает атрибуты строки #EXT-X-MAP:URI="..."
 */
function extractMapUri(line) {
  const m = line.match(/URI="([^"]+)"/i);
  return m ? m[1] : null;
}

/**
 * Парсит медиа-плейлист конкретного качества (поддерживает fMP4 #EXT-X-MAP и классические .ts)
 */
function parseMediaM3U8(m3u8Text, playlistUrl) {
  const baseUrl = new URL('.', playlistUrl).href;
  const lines = m3u8Text.split(/\r?\n/).map((l) => l.trim());

  const segments = [];
  let elapsed = 0;
  let pendingDuration = null;
  let currentMapUri = null;
  let pendingDiscontinuity = false;
  let maxTargetDuration = 10;

  for (const line of lines) {
    if (!line) continue;

    if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      const td = parseFloat(line.slice('#EXT-X-TARGETDURATION:'.length));
      if (!Number.isNaN(td) && td > maxTargetDuration) {
        maxTargetDuration = Math.ceil(td);
      }
      continue;
    }

    if (line.startsWith('#EXT-X-MAP:')) {
      const rawMap = extractMapUri(line);
      if (rawMap) {
        currentMapUri = new URL(rawMap, baseUrl).href;
      }
      continue;
    }

    if (line.startsWith('#EXT-X-DISCONTINUITY')) {
      pendingDiscontinuity = true;
      continue;
    }

    if (line.startsWith('#EXTINF:')) {
      const durStr = line.slice('#EXTINF:'.length).split(',')[0];
      const dur = parseFloat(durStr);
      pendingDuration = Number.isNaN(dur) ? 10 : dur;
      continue;
    }

    if (!line.startsWith('#') && pendingDuration !== null) {
      const start = elapsed;
      const end = elapsed + pendingDuration;
      const fullUri = new URL(line, baseUrl).href;

      segments.push({
        index: segments.length,
        rawUri: line,
        uri: fullUri,
        duration: pendingDuration,
        start,
        end,
        mapUri: currentMapUri,
        discontinuity: pendingDiscontinuity
      });

      elapsed = end;
      pendingDuration = null;
      pendingDiscontinuity = false;
    }
  }

  return {
    segments,
    totalDuration: elapsed,
    targetDuration: maxTargetDuration
  };
}

/**
 * Генерирует альтернативный URL сегмента (-muted <-> обычный), если Twitch обновил статус аудио
 */
function toggleMutedSegmentUrl(url) {
  try {
    const u = new URL(url);
    if (/-muted(\.[a-z0-9]+)$/i.test(u.pathname)) {
      u.pathname = u.pathname.replace(/-muted(\.[a-z0-9]+)$/i, '$1');
      return u.href;
    }
    u.pathname = u.pathname.replace(/(\.[a-z0-9]+)$/i, '-muted$1');
    return u.href;
  } catch {
    return null;
  }
}

/**
 * Скачивает один файл с повторами при сетевых сбоях
 */
async function fetchBufferWithRetry(url, signal, maxRetries = 3) {
  let lastErr = null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (signal?.aborted) {
      const abortErr = new Error('Загрузка отменена пользователем.');
      abortErr.code = 'ABORTED';
      throw abortErr;
    }

    try {
      const res = await fetch(url, { signal });
      if (res.ok) {
        const arrayBuf = await res.arrayBuffer();
        return Buffer.from(arrayBuf);
      }

      // Если сегмент не найден (например, переименован в -muted), пробуем альтернативный URL
      if (res.status === 403 || res.status === 404) {
        const altUrl = toggleMutedSegmentUrl(url);
        if (altUrl && altUrl !== url) {
          const altRes = await fetch(altUrl, { signal });
          if (altRes.ok) {
            const arrayBuf = await altRes.arrayBuffer();
            return Buffer.from(arrayBuf);
          }
        }
        const notFoundErr = new Error(`Сегмент недоступен (HTTP ${res.status})`);
        notFoundErr.httpStatus = res.status;
        throw notFoundErr;
      }

      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (err.name === 'AbortError' || err.code === 'ABORTED' || signal?.aborted) {
        const abortErr = new Error('Загрузка отменена пользователем.');
        abortErr.code = 'ABORTED';
        throw abortErr;
      }
      if (err.httpStatus === 403 || err.httpStatus === 404) {
        throw err;
      }
      lastErr = err;
    }

    const delayMs = 500 * Math.pow(2, attempt);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  throw lastErr || new Error('Не удалось скачать сегмент.');
}

/**
 * Определяет расширение файла из URL (.mp4, .ts, .aac и т.д.)
 */
function getUrlExtension(urlStr, fallback = '.mp4') {
  try {
    const pathname = new URL(urlStr).pathname;
    const ext = path.extname(pathname);
    return ext || fallback;
  } catch {
    return fallback;
  }
}

/**
 * Запускает FFmpeg для сборки локального HLS-плейлиста в итоговый MP4 без перекодирования
 */
function runFfmpegRemux({ localM3u8Path, outputPath, trimStartOffset, trimDuration, isTrimmed, isAudioOnly, signal }) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = getFfmpegPath();

    const args = [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-allowed_extensions',
      'ALL',
      '-protocol_whitelist',
      'file,crypto,data'
    ];

    if (isTrimmed && trimStartOffset > 0.02) {
      args.push('-ss', trimStartOffset.toFixed(3));
    }

    args.push('-i', localM3u8Path);

    if (isTrimmed) {
      args.push('-t', trimDuration.toFixed(3));
    }

    if (isAudioOnly) {
      args.push('-vn', '-c:a', 'copy');
    } else {
      args.push('-c', 'copy');
    }

    args.push('-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', outputPath);

    const proc = spawn(ffmpegBin, args, { windowsHide: true });
    let stderrOutput = '';

    const onAbort = () => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        const err = new Error('Загрузка отменена пользователем.');
        err.code = 'ABORTED';
        return reject(err);
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    proc.stderr.on('data', (chunk) => {
      stderrOutput += chunk.toString();
    });

    proc.on('error', (err) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(new Error(`Ошибка запуска FFmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        const err = new Error('Загрузка отменена пользователем.');
        err.code = 'ABORTED';
        return reject(err);
      }
      if (code !== 0) {
        return reject(
          new Error(`FFmpeg завершился с кодом ${code}: ${stderrOutput.slice(-400) || 'неизвестная ошибка'}`)
        );
      }
      resolve();
    });
  });
}

/**
 * Скачивает весь VOD или выбранный фрагмент [startSec, endSec] в готовый .mp4 файл
 */
async function downloadVod({
  downloadId,
  playlistUrl,
  outputPath,
  startSec = 0,
  endSec = 0,
  isFullVod = false,
  isAudioOnly = false,
  concurrency = 8,
  signal,
  onProgress
}) {
  const emit = (data) => {
    if (typeof onProgress === 'function') {
      onProgress({ downloadId, ...data });
    }
  };

  emit({
    stage: 'preparing',
    percent: 0,
    message: 'Получение списка видеосегментов...'
  });

  const m3u8Res = await fetch(playlistUrl, { signal });
  if (!m3u8Res.ok) {
    throw new Error(`Не удалось загрузить медиа-плейлист качества (HTTP ${m3u8Res.status}).`);
  }
  const m3u8Text = await m3u8Res.text();
  const { segments, totalDuration, targetDuration } = parseMediaM3U8(m3u8Text, playlistUrl);

  if (segments.length === 0) {
    throw new Error('Плейлист пуст — сегменты видео не найдены.');
  }

  let rangeStart = 0;
  let rangeEnd = totalDuration;

  if (!isFullVod) {
    rangeStart = Math.max(0, Number(startSec) || 0);
    rangeEnd = Math.min(totalDuration, Number(endSec) || totalDuration);
    if (rangeEnd <= rangeStart + 0.2) {
      throw new Error('Время конца фрагмента должно быть больше времени начала.');
    }
  }

  const selectedSegments = segments.filter(
    (seg) => seg.end > rangeStart + 0.001 && seg.start < rangeEnd - 0.001
  );

  if (selectedSegments.length === 0) {
    throw new Error('В выбранном диапазоне времени не найдено сегментов видео.');
  }

  const firstSegStart = selectedSegments[0].start;
  const trimStartOffset = isFullVod ? 0 : Math.max(0, rangeStart - firstSegStart);
  const trimDuration = isFullVod ? totalDuration : rangeEnd - rangeStart;

  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), `twitch-vod-${downloadId}-`));

  try {
    // 1. Скачиваем init-сегменты (#EXT-X-MAP), если поток в формате fMP4
    const uniqueMapUris = [...new Set(selectedSegments.map((s) => s.mapUri).filter(Boolean))];
    const mapLocalFiles = new Map();

    for (let i = 0; i < uniqueMapUris.length; i++) {
      const mapUri = uniqueMapUris[i];
      const ext = getUrlExtension(mapUri, '.mp4');
      const localName = `init_${i}${ext}`;
      const buf = await fetchBufferWithRetry(mapUri, signal);
      await fsp.writeFile(path.join(tempDir, localName), buf);
      mapLocalFiles.set(mapUri, localName);
    }

    // 2. Параллельное скачивание медиа-сегментов
    const totalSegments = selectedSegments.length;
    let completedSegments = 0;
    let downloadedBytes = 0;
    let skippedSegments = 0;
    const startedAt = Date.now();
    let lastProgressTime = 0;

    const results = new Array(totalSegments);
    let cursor = 0;

    const reportDownloadProgress = (force = false) => {
      const now = Date.now();
      if (!force && now - lastProgressTime < 200) return;
      lastProgressTime = now;

      const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
      const speedBps = downloadedBytes / elapsedSec;
      const ratio = completedSegments / totalSegments;
      const percent = Math.min(96, Math.round(ratio * 96));
      const remainingSegments = totalSegments - completedSegments;
      const avgTimePerSeg = completedSegments > 0 ? elapsedSec / completedSegments : 0;
      const etaSeconds = completedSegments > 0 ? Math.ceil(remainingSegments * avgTimePerSeg) : null;

      emit({
        stage: 'downloading',
        percent,
        completedSegments,
        totalSegments,
        downloadedBytes,
        speedBps,
        etaSeconds,
        message: `Скачивание сегментов: ${completedSegments} из ${totalSegments}`
      });
    };

    reportDownloadProgress(true);

    const workerCount = Math.min(concurrency, totalSegments);
    let fatalError = null;

    const workers = Array.from({ length: workerCount }, async () => {
      while (true) {
        if (fatalError || signal?.aborted) return;
        const idx = cursor++;
        if (idx >= totalSegments) return;

        const seg = selectedSegments[idx];
        const ext = getUrlExtension(seg.uri, '.mp4');
        const localFileName = `seg_${String(idx).padStart(6, '0')}${ext}`;
        const localFilePath = path.join(tempDir, localFileName);

        try {
          const buf = await fetchBufferWithRetry(seg.uri, signal);
          await fsp.writeFile(localFilePath, buf);
          downloadedBytes += buf.length;
          results[idx] = { ok: true, localFileName, seg };
        } catch (err) {
          if (err.code === 'ABORTED' || signal?.aborted) {
            fatalError = err;
            return;
          }
          // Если единичный сегмент недоступен (404), пропускаем его, чтобы не срывать всю запись
          if (err.httpStatus === 403 || err.httpStatus === 404) {
            skippedSegments++;
            results[idx] = { ok: false, seg };
          } else {
            fatalError = err;
            return;
          }
        }

        completedSegments++;
        reportDownloadProgress(false);
      }
    });

    await Promise.all(workers);

    if (signal?.aborted) {
      const abortErr = new Error('Загрузка отменена пользователем.');
      abortErr.code = 'ABORTED';
      throw abortErr;
    }

    if (fatalError) {
      throw fatalError;
    }

    const validItems = results.filter((r) => r && r.ok);
    if (validItems.length === 0) {
      throw new Error('Не удалось скачать ни одного сегмента видео.');
    }

    // 3. Формируем локальный HLS-плейлист для мгновенной склейки через FFmpeg
    const m3u8Lines = [
      '#EXTM3U',
      '#EXT-X-VERSION:6',
      `#EXT-X-TARGETDURATION:${targetDuration}`,
      '#EXT-X-PLAYLIST-TYPE:VOD'
    ];

    let lastMapEmitted = null;
    for (let i = 0; i < validItems.length; i++) {
      const { localFileName, seg } = validItems[i];
      if (seg.mapUri && seg.mapUri !== lastMapEmitted) {
        const localMap = mapLocalFiles.get(seg.mapUri);
        if (localMap) {
          m3u8Lines.push(`#EXT-X-MAP:URI="${localMap}"`);
          lastMapEmitted = seg.mapUri;
        }
      }
      if (seg.discontinuity && i > 0) {
        m3u8Lines.push('#EXT-X-DISCONTINUITY');
      }
      m3u8Lines.push(`#EXTINF:${seg.duration.toFixed(3)},`);
      m3u8Lines.push(localFileName);
    }
    m3u8Lines.push('#EXT-X-ENDLIST', '');

    const localM3u8Path = path.join(tempDir, 'local.m3u8');
    await fsp.writeFile(localM3u8Path, m3u8Lines.join('\n'), 'utf8');

    emit({
      stage: 'merging',
      percent: 98,
      completedSegments,
      totalSegments,
      downloadedBytes,
      message: 'Сборка и точная обрезка MP4 через FFmpeg...'
    });

    await fsp.mkdir(path.dirname(outputPath), { recursive: true });

    await runFfmpegRemux({
      localM3u8Path,
      outputPath,
      trimStartOffset,
      trimDuration,
      isTrimmed: !isFullVod,
      isAudioOnly,
      signal
    });

    const stat = await fsp.stat(outputPath);

    emit({
      stage: 'completed',
      percent: 100,
      completedSegments,
      totalSegments,
      downloadedBytes: stat.size,
      skippedSegments,
      outputPath,
      message: 'Скачивание успешно завершено!'
    });

    return {
      outputPath,
      fileSize: stat.size,
      skippedSegments
    };
  } catch (err) {
    // При отмене или ошибке удаляем недописанный выходной файл, если он успел создаться
    try {
      if (fs.existsSync(outputPath)) {
        await fsp.unlink(outputPath);
      }
    } catch {
      // ignore
    }
    throw err;
  } finally {
    // Всегда очищаем временную папку с сегментами
    try {
      await fsp.rm(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

module.exports = {
  downloadVod,
  parseMediaM3U8,
  getFfmpegPath
};
