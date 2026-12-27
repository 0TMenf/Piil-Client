'use strict';

/**
 * 主窗口 / api-service 窗口的预加载脚本。
 * 只通过 contextBridge 暴露只读信息与受控的原生能力（打开外部链接、读取用户选择的本地文件），
 * 不向页面注入任何 node 能力，也不修改 index.html 的样式与逻辑。
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('piilDesktop', Object.freeze({
  isDesktopClient: true,
  platform: process.platform,
  getAppInfo: () => ipcRenderer.invoke('app:get-info'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', String(url || '')),
  // Agent 工具 read_local_file：弹出系统文件选择器，读取用户主动选择的文本文件
  readLocalFile: () => ipcRenderer.invoke('app:read-local-file'),
  // 加载失败页「重试」：重新加载官方页面
  retryLoad: () => ipcRenderer.invoke('app:retry-load'),
}));
