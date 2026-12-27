'use strict';

/** 更新弹窗专用预加载脚本 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('piilUpdate', Object.freeze({
  getInfo: () => ipcRenderer.invoke('update:get-info'),
  openDownload: () => ipcRenderer.invoke('update:open-download'),
  later: () => ipcRenderer.invoke('update:later'),
  quit: () => ipcRenderer.invoke('update:quit'),
}));
