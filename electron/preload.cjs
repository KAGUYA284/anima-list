const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('animaListDesktop', {
    fetchBiliMedia: id => ipcRenderer.invoke('bilibili.media', id),
    fetchBiliPage: (uid, type, page) => ipcRenderer.invoke('bilibili.follow', uid, type, page),
    fetchYucPage: season => ipcRenderer.invoke('yuc.fetch', season),
    secureToken: {
        get: () => ipcRenderer.invoke('secure-token.get'),
        set: token => ipcRenderer.invoke('secure-token.set', token),
        remove: () => ipcRenderer.invoke('secure-token.remove'),
    },
    syncFetch: (url, options) => ipcRenderer.invoke('sync.fetch', url, options),
});
