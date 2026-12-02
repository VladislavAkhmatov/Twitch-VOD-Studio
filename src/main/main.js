const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, session, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { getVodInfo } = require('./twitchApi');
const { downloadVod } = require('./vodDownloader');
const { getChannelChatResources, fetchVodComments } = require('./chatService');
const { downloadVodChat } = require('./chatDownloader');

let mainWindow = null;
const activeDownloads = new Map();

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'user-settings.json');
}

function getDefaultLanguage() {
  try {
    const loc = String(app.getLocale() || '').toLowerCase();
    return loc.startsWith('ru') ? 'ru' : 'en';
  } catch {
    return 'ru';
  }
}

function loadSettingsSync() {
  try {
    const p = getSettingsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (!parsed.language) parsed.language = getDefaultLanguage();
      return parsed;
    }
  } catch {
    // ignore
  }
  return {
    lastSaveDir: app.getPath('downloads'),
    authToken: '',
    language: getDefaultLanguage(),
    recentVods: []
  };
}

async function saveSettings(patch) {
  const current = loadSettingsSync();
  const next = { ...current, ...patch };
  await fsp.mkdir(path.dirname(getSettingsPath()), { recursive: true });
  await fsp.writeFile(getSettingsPath(), JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function setupTwitchCorsHeaders() {
  const filter = {
    urls: [
      '*://*.ttvnw.net/*',
      '*://*.cloudfront.net/*',
      '*://*.jtvnw.net/*',
      '*://*.twitch.tv/*'
    ]
  };

  session.defaultSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    const responseHeaders = { ...(details.responseHeaders || {}) };

    // Удаляем существующие заголовки CORS без учёта регистра, чтобы не дублировать '*'
    for (const key of Object.keys(responseHeaders)) {
      const lower = key.toLowerCase();
      if (
        lower === 'access-control-allow-origin' ||
        lower === 'access-control-allow-headers' ||
        lower === 'access-control-allow-methods'
      ) {
        delete responseHeaders[key];
      }
    }

    responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    responseHeaders['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS'];
    responseHeaders['Access-Control-Allow-Headers'] = ['*'];

    callback({ responseHeaders });
  });
}

function createMainWindow() {
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const initialWidth = Math.min(1540, Math.max(1180, workArea.width - 40));
  const initialHeight = Math.min(900, Math.max(720, workArea.height - 40));

  mainWindow = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    minWidth: 1020,
    minHeight: 680,
    backgroundColor: '#0e0e10',
    title: 'Twitch VOD Player & Downloader',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#18181b',
      symbolColor: '#efeff1',
      height: 38
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function sanitizeFileName(name) {
  return String(name || 'twitch_vod')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

app.whenReady().then(() => {
  setupTwitchCorsHeaders();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  // Отменяем активные загрузки при закрытии программы
  for (const controller of activeDownloads.values()) {
    try {
      controller.abort();
    } catch {
      // ignore
    }
  }
  activeDownloads.clear();

  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ==================== IPC HANDLERS ====================

ipcMain.handle('settings:get', async () => {
  return loadSettingsSync();
});

ipcMain.handle('settings:save', async (_event, patch) => {
  return saveSettings(patch || {});
});

ipcMain.handle('vod:read-clipboard', async () => {
  return clipboard.readText() || '';
});

ipcMain.handle('chat:load-emotes', async (_event, { channelId, channelLogin }) => {
  const settings = loadSettingsSync();
  return getChannelChatResources({
    channelId,
    channelLogin,
    authToken: settings.authToken
  });
});

ipcMain.handle('chat:fetch-comments', async (_event, { vodId, offsetSeconds }) => {
  const settings = loadSettingsSync();
  return fetchVodComments({
    vodId,
    offsetSeconds,
    authToken: settings.authToken
  });
});

ipcMain.handle('vod:fetch-info', async (_event, { url, authToken }) => {
  const settings = loadSettingsSync();
  const effectiveToken = authToken !== undefined ? authToken : settings.authToken;
  const info = await getVodInfo(url, effectiveToken, settings.language || 'ru');

  // Сохраняем в список недавних VOD (до 8 записей)
  const entry = {
    id: info.id,
    title: info.title,
    channelName: info.channel.displayName,
    thumbnailUrl: info.thumbnailUrl,
    lengthSeconds: info.lengthSeconds,
    url: `https://www.twitch.tv/videos/${info.id}`,
    openedAt: new Date().toISOString()
  };

  const prevRecent = Array.isArray(settings.recentVods) ? settings.recentVods : [];
  const nextRecent = [entry, ...prevRecent.filter((item) => item.id !== info.id)].slice(0, 8);
  await saveSettings({ recentVods: nextRecent });

  return info;
});

ipcMain.handle('vod:choose-save-path', async (_event, { defaultFileName, fileType = 'mp4' }) => {
  const settings = loadSettingsSync();
  const isEn = settings.language === 'en';
  const baseDir =
    settings.lastSaveDir && fs.existsSync(settings.lastSaveDir)
      ? settings.lastSaveDir
      : app.getPath('downloads');

  const extMap = {
    mp4: {
      ext: '.mp4',
      title: isEn ? 'Save Video' : 'Сохранить видео',
      filters: [{ name: isEn ? 'MP4 Video (*.mp4)' : 'Видео MP4 (*.mp4)', extensions: ['mp4'] }]
    },
    html: {
      ext: '.html',
      title: isEn ? 'Save Chat Replay (HTML with Emotes)' : 'Сохранить чат записи (HTML со смайликами)',
      filters: [{ name: isEn ? 'HTML Webpage (*.html)' : 'Веб-страница HTML (*.html)', extensions: ['html'] }]
    },
    txt: {
      ext: '.txt',
      title: isEn ? 'Save Chat Log (TXT)' : 'Сохранить текстовый лог чата',
      filters: [{ name: isEn ? 'Text File (*.txt)' : 'Текстовый файл (*.txt)', extensions: ['txt'] }]
    },
    json: {
      ext: '.json',
      title: isEn ? 'Save Chat Data (JSON)' : 'Сохранить данные чата (JSON)',
      filters: [{ name: isEn ? 'JSON File (*.json)' : 'JSON файл (*.json)', extensions: ['json'] }]
    }
  };

  const cfg = extMap[String(fileType).toLowerCase()] || extMap.mp4;
  const cleanName = sanitizeFileName(defaultFileName || `twitch_vod${cfg.ext}`);
  const finalName = cleanName.toLowerCase().endsWith(cfg.ext)
    ? cleanName
    : `${cleanName}${cfg.ext}`;

  const result = await dialog.showSaveDialog(mainWindow, {
    title: cfg.title,
    defaultPath: path.join(baseDir, finalName),
    filters: cfg.filters
  });

  if (result.canceled || !result.filePath) {
    return null;
  }

  await saveSettings({ lastSaveDir: path.dirname(result.filePath) });
  return result.filePath;
});

ipcMain.handle('vod:start-download', async (_event, options) => {
  const {
    downloadId,
    playlistUrl,
    outputPath,
    startSec,
    endSec,
    isFullVod,
    isAudioOnly
  } = options;

  const controller = new AbortController();
  activeDownloads.set(downloadId, controller);

  try {
    const res = await downloadVod({
      downloadId,
      playlistUrl,
      outputPath,
      startSec,
      endSec,
      isFullVod,
      isAudioOnly,
      signal: controller.signal,
      onProgress: (progressPayload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('vod:download-progress', progressPayload);
        }
      }
    });
    return { ok: true, ...res };
  } catch (err) {
    const isAborted = err.code === 'ABORTED' || controller.signal.aborted;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('vod:download-progress', {
        downloadId,
        stage: isAborted ? 'canceled' : 'error',
        message: err.message || 'Ошибка при скачивании.'
      });
    }
    return {
      ok: false,
      canceled: isAborted,
      error: err.message || 'Ошибка при скачивании.'
    };
  } finally {
    activeDownloads.delete(downloadId);
  }
});

ipcMain.handle('chat:start-download', async (_event, options) => {
  const {
    downloadId,
    vodInfo,
    outputPath,
    format,
    startSec,
    endSec,
    isFullVod
  } = options;

  const settings = loadSettingsSync();
  const controller = new AbortController();
  activeDownloads.set(downloadId, controller);

  try {
    const res = await downloadVodChat({
      downloadId,
      vodInfo,
      outputPath,
      format,
      startSec,
      endSec,
      isFullVod,
      authToken: settings.authToken,
      lang: settings.language || 'ru',
      signal: controller.signal,
      onProgress: (progressPayload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('vod:download-progress', {
            ...progressPayload,
            isChatDownload: true
          });
        }
      }
    });
    return { ok: true, ...res };
  } catch (err) {
    const isAborted = err.code === 'ABORTED' || controller.signal.aborted;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('vod:download-progress', {
        downloadId,
        isChatDownload: true,
        stage: isAborted ? 'canceled' : 'error',
        message: err.message || 'Ошибка при скачивании чата.'
      });
    }
    return {
      ok: false,
      canceled: isAborted,
      error: err.message || 'Ошибка при скачивании чата.'
    };
  } finally {
    activeDownloads.delete(downloadId);
  }
});

ipcMain.handle('vod:cancel-download', async (_event, downloadId) => {
  const controller = activeDownloads.get(downloadId);
  if (controller) {
    controller.abort();
    activeDownloads.delete(downloadId);
    return true;
  }
  return false;
});

ipcMain.handle('vod:show-in-folder', async (_event, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
    return true;
  }
  return false;
});

ipcMain.handle('vod:open-file', async (_event, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    const errMsg = await shell.openPath(filePath);
    return !errMsg;
  }
  return false;
});
