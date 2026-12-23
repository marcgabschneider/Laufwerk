// The only bridge from the page to the app: looking for updates and installing them (see main.js)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('laufwerkApp', {
  checkUpdate: () => ipcRenderer.invoke('update-check'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  onProgress: fn => ipcRenderer.on('update-progress', (_e, percent) => fn(percent))
});
