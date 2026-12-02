const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vodApi', {
  fetchVodInfo: (url, authToken) => ipcRenderer.invoke('vod:fetch-info', { url, authToken }),
  loadChatEmotes: (channelId, channelLogin) =>
    ipcRenderer.invoke('chat:load-emotes', { channelId, channelLogin }),
  fetchChatComments: (vodId, offsetSeconds) =>
    ipcRenderer.invoke('chat:fetch-comments', { vodId, offsetSeconds }),
  chooseSavePath: (defaultFileName, fileType = 'mp4') =>
    ipcRenderer.invoke('vod:choose-save-path', { defaultFileName, fileType }),
  startDownload: (options) => ipcRenderer.invoke('vod:start-download', options),
  startChatDownload: (options) => ipcRenderer.invoke('chat:start-download', options),
  cancelDownload: (downloadId) => ipcRenderer.invoke('vod:cancel-download', downloadId),
  showInFolder: (filePath) => ipcRenderer.invoke('vod:show-in-folder', filePath),
  openFile: (filePath) => ipcRenderer.invoke('vod:open-file', filePath),
  readClipboard: () => ipcRenderer.invoke('vod:read-clipboard'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),

  onDownloadProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('vod:download-progress', handler);
    return () => ipcRenderer.removeListener('vod:download-progress', handler);
  }
});
