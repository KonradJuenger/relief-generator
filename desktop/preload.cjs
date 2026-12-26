const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  saveSTL: (name, bytes) => ipcRenderer.invoke('save-stl', name, bytes),
});
