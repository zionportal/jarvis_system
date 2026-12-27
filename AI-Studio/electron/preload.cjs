'use strict';
const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('desk', {
  getState: () => ipcRenderer.invoke('desk:read'),
  onState: callback => {
    const listener = (_, state) => callback(state);
    ipcRenderer.on('desk:state', listener);
    return () => ipcRenderer.removeListener('desk:state', listener);
  },
  action: (name, value) => ipcRenderer.invoke('desk:action', name, value)
});
