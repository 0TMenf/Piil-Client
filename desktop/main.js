'use strict';

/**
 * Piil — Windows 桌面客户端主进程（Electron）
 * 开发/训练方：Pinkoc · https://www.pinkoc.top
 *
 * 职责：
 * 1. 从官方页面 https://www.pinkoc.top/Piil/chat.html 加载聊天界面（对话模式与 Agent 模式随线上版本实时更新）
 * 2. 窗口标题 / 尺寸 / 背景色 / 图标
 * 3. 官方域名内页面在应用内加载；其它外部链接交给系统浏览器；api-service.html 在应用内新窗口打开
 * 4. 启动时自动检查更新（5 秒超时、禁用缓存、语义化版本比较）
 * 5. 安全设置（contextIsolation、禁用 nodeIntegration、沙箱、权限拒绝）
 * 6. 快捷键 Ctrl+W / Ctrl+R / F12（开发模式）、系统托盘
 * 7. 官方页面加载失败（网络错误或 HTTP 4xx/5xx）时显示本地错误页并可重试，不回退到旧页面
 */

const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const {
  APP_NAME,
  APP_VERSION,
  DEFAULT_UPDATE_URL,
  UPDATE_TIMEOUT_MS,
  fetchJsonWithTimeout,
  normalizeUpdateInfo,
} = require('./update-core');
const {
  OFFICIAL_PAGE_URL,
  API_PAGE_URL,
  isHttpUrl,
  isOfficialUrl,
  isApiPageUrl,
} = require('./url-policy');

const RENDERER_DIR = path.join(__dirname, 'renderer');
const UPDATE_PAGE = path.join(RENDERER_DIR, 'update.html');
const LOAD_ERROR_PAGE = path.join(RENDERER_DIR, 'load-error.html');
const ICON_PATH = path.join(__dirname, 'assets', 'icon.ico');
const TRAY_ICON_PATH = path.join(__dirname, 'assets', 'tray.png');

// 正式运行加载官方页面；PIIL_PAGE_URL 仅用于本地联调/自动化验证
const MAIN_PAGE_URL = process.env.PIIL_PAGE_URL || OFFICIAL_PAGE_URL;

// 仅用于本地联调/自动化验证；正式运行使用默认地址
const UPDATE_URL = process.env.PIIL_UPDATE_URL || DEFAULT_UPDATE_URL;
// 开发模式：未打包，或显式传入 --dev。仅开发模式允许 F12 打开开发者工具
const IS_DEV = !app.isPackaged || process.argv.includes('--dev');
// 自动化验证钩子（截图）：正常使用不会设置该变量
const CAPTURE_DIR = process.env.PIIL_CAPTURE_DIR || '';

// 窗口尺寸
const MAIN_WIDTH = 960;
const MAIN_HEIGHT = 720;
const MAIN_MIN_WIDTH = 480;
const MAIN_MIN_HEIGHT = 600;
const UPDATE_WINDOW_WIDTH = 480;
const UPDATE_WINDOW_HEIGHT = 512;
const UPDATE_WINDOW_HEIGHT_FORCE = 560;
const APP_ID = 'top.pinkoc.piil';
const LOCAL_FILE_MAX_BYTES = 200 * 1024; // read_local_file 工具最多读取 200 KB 文本

// 应用身份：任务栏 / 通知 / 任务管理器显示为 Piil。
// 注意：开发模式（npm start）直接运行 node_modules 里的 electron.exe，Windows 任务管理器仍会显示 “Electron”；
// 打包后的 Piil.exe（npm run pack / 安装版）带有 Piil 图标与版本信息，任务管理器会显示 “Piil”。
app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

/** 为窗口设置 Windows 应用标识（任务栏分组、图标、固定到任务栏后的启动命令与显示名） */
function applyWindowsAppDetails(win) {
  if (process.platform !== 'win32' || !win || typeof win.setAppDetails !== 'function') return;
  try {
    const relaunch = app.isPackaged
      ? `"${process.execPath}"`
      : `"${process.execPath}" "${app.getAppPath()}"`;
    // 任务栏图标的来源必须是 Windows 资源管理器能读取的真实文件：
    // 打包后 ICON_PATH 位于 app.asar 内，Explorer 无法读取 asar，任务栏会退化成空白页图标。
    // 因此打包版直接用 Piil.exe 内嵌的图标资源（process.execPath），开发模式才用磁盘上的 icon.ico。
    const iconResourcePath = app.isPackaged ? process.execPath : ICON_PATH;
    win.setAppDetails({
      appId: APP_ID,
      appIconPath: iconResourcePath,
      appIconIndex: 0,
      relaunchCommand: relaunch,
      relaunchDisplayName: APP_NAME,
    });
  } catch (err) {
    logUpdate(`设置 Windows 应用标识失败：${err.message}`);
  }
}

const gotSingleInstanceLock = process.env.PIIL_MULTI_INSTANCE === '1'
  ? true
  : app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow = null;
let updateWindow = null;
let tray = null;
const apiWindows = new Set();
let isQuitting = false;
let forceUpdateActive = false;
let pendingUpdate = null;
let updateCheckFinished = false;

/* ------------------------------------------------------------------ */
/* 日志                                                                */
/* ------------------------------------------------------------------ */

function logUpdate(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  try {
    const file = path.join(app.getPath('userData'), 'logs', 'update.log');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${line}\n`, 'utf8');
  } catch (err) { /* 日志失败不影响启动 */ }
  if (IS_DEV) console.log(`[PiilUpdate] ${message}`);
}

/* ------------------------------------------------------------------ */
/* 安全与链接策略                                                      */
/* ------------------------------------------------------------------ */

function baseWebPreferences(preloadFile) {
  return {
    preload: path.join(__dirname, preloadFile),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    sandbox: true,
    webviewTag: false,
    spellcheck: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
  };
}

function hardenSession() {
  // 聊天页是纯前端页面，不需要相机 / 麦克风 / 通知 / 剪贴板等任何 Web 权限
  try {
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
  } catch (err) {
    logUpdate(`会话权限策略初始化失败：${err.message}`);
  }
}

/** 仅允许 http/https 外部链接，并交给系统默认浏览器打开 */
function openExternalUrl(urlString) {
  try {
    if (!isHttpUrl(urlString)) return Promise.resolve(false);
    const target = new URL(String(urlString));
    return shell.openExternal(target.toString())
      .then(() => true)
      .catch((err) => {
        logUpdate(`打开外部链接失败（${target.toString()}）：${err.message}`);
        return false;
      });
  } catch (err) {
    return Promise.resolve(false);
  }
}

/**
 * 导航策略：
 * - 官方域名内页面（https://www.pinkoc.top / https://pinkoc.top）：在应用窗口内加载
 * - api-service 页面：主窗口中点击时改为应用内新窗口打开；target="_blank" / window.open 同样处理
 * - 其它 http/https 链接（含 target="_blank"）与其它协议：交给系统浏览器 / 不打开
 */
function attachNavigationPolicy(win, { isMain }) {
  const webContents = win.webContents;

  webContents.setWindowOpenHandler(({ url }) => {
    if (isApiPageUrl(url)) {
      openApiWindow();
      return { action: 'deny' };
    }
    openExternalUrl(url);
    return { action: 'deny' };
  });

  webContents.on('will-navigate', (event, url) => {
    if (isApiPageUrl(url)) {
      if (isMain) {
        event.preventDefault();
        openApiWindow();
      }
      return;
    }
    if (isOfficialUrl(url)) return;
    event.preventDefault();
    openExternalUrl(url);
  });

  webContents.on('will-attach-webview', (event) => event.preventDefault());
}

/** 快捷键：Ctrl+W 关闭窗口、Ctrl+R 刷新、F12 开发者工具（仅开发模式） */
function attachWindowShortcuts(win, { isUpdate = false } = {}) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    const ctrl = Boolean(input.control || input.meta);
    const forceLocked = isUpdate && Boolean(pendingUpdate && pendingUpdate.forceUpdate);

    if (forceLocked) {
      // 强制更新：拦截 ESC、Ctrl+W、Ctrl+R、Alt+F4、F12、Ctrl+Shift+I，禁止绕过
      const blocked = key === 'escape'
        || (ctrl && (key === 'w' || key === 'r'))
        || (input.alt && key === 'f4')
        || key === 'f12'
        || (ctrl && input.shift && key === 'i');
      if (blocked) event.preventDefault();
      return;
    }

    if (ctrl && key === 'w') {
      event.preventDefault();
      win.close();
      return;
    }
    if (ctrl && key === 'r') {
      event.preventDefault();
      win.webContents.reload();
      return;
    }
    if (key === 'f12' || (ctrl && input.shift && key === 'i')) {
      if (IS_DEV) {
        event.preventDefault();
        win.webContents.toggleDevTools();
      }
      return;
    }
    if (isUpdate && key === 'escape') {
      // 非强制更新：ESC 等价于“暂不更新”
      event.preventDefault();
      respondUpdateLater();
    }
  });
}

/* ------------------------------------------------------------------ */
/* 窗口                                                                */
/* ------------------------------------------------------------------ */

/**
 * 加载官方页面；失败时不回退到本地旧页面，而是显示本地 load-error.html（可点击重试）。
 * 触发条件：网络错误（did-fail-load，忽略 ERR_ABORTED）或 HTTP 状态码 >= 400（did-navigate）。
 */
function loadRemotePage(win, targetUrl) {
  if (!win || win.isDestroyed()) return;
  win.__piilErrorShowing = false;
  win.__piilTargetUrl = targetUrl;
  win.loadURL(targetUrl).catch((err) => {
    logUpdate(`加载页面异常（${targetUrl}）：${err && err.message ? err.message : String(err)}`);
  });
}

function loadErrorPage(win, targetUrl, code, description) {
  if (!win || win.isDestroyed()) return;
  if (win.__piilErrorShowing) return;
  win.__piilErrorShowing = true;
  win.__piilTargetUrl = targetUrl;
  logUpdate(`加载页面失败（${targetUrl}）：${description || '网络错误'}（code=${code}）`);
  win.loadFile(LOAD_ERROR_PAGE, {
    query: {
      code: String(code || ''),
      desc: String(description || ''),
      url: String(targetUrl || ''),
    },
  }).catch((err) => {
    logUpdate(`加载错误页失败：${err.message}`);
  });
}

function attachLoadErrorPolicy(win, targetUrl) {
  const webContents = win.webContents;
  webContents.on('did-fail-load', (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    loadErrorPage(win, targetUrl, errorCode, errorDescription);
  });
  webContents.on('did-navigate', (_event, _url, httpResponseCode) => {
    if (typeof httpResponseCode === 'number' && httpResponseCode >= 400) {
      loadErrorPage(win, targetUrl, httpResponseCode, `HTTP ${httpResponseCode}`);
    }
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: MAIN_WIDTH,
    height: MAIN_HEIGHT,
    minWidth: MAIN_MIN_WIDTH,
    minHeight: MAIN_MIN_HEIGHT,
    title: APP_NAME,
    backgroundColor: '#181818',
    icon: ICON_PATH,
    show: false,
    autoHideMenuBar: true,
    webPreferences: baseWebPreferences('preload.js'),
  });

  mainWindow.setMenuBarVisibility(false);
  applyWindowsAppDetails(mainWindow);
  attachWindowShortcuts(mainWindow);
  attachNavigationPolicy(mainWindow, { isMain: true });
  attachLoadErrorPolicy(mainWindow, MAIN_PAGE_URL);
  setupCaptureHook(mainWindow, 'main.png');

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  // 强制更新期间禁止关闭主窗口（Alt+F4、任务栏关闭等都会被拦截）
  mainWindow.on('close', (event) => {
    if (forceUpdateActive && !isQuitting) {
      event.preventDefault();
      if (updateWindow && !updateWindow.isDestroyed()) updateWindow.focus();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  loadRemotePage(mainWindow, MAIN_PAGE_URL);
}

/** api-service.html：从官方页面在应用内新窗口打开（同页面已打开时聚焦已有窗口） */
function openApiWindow() {
  for (const win of apiWindows) {
    if (!win.isDestroyed() && win.__piilPage === API_PAGE_URL) {
      win.show();
      win.focus();
      return win;
    }
  }

  const win = new BrowserWindow({
    width: 640,
    height: 720,
    minWidth: 400,
    minHeight: 480,
    title: 'Piil API 服务',
    backgroundColor: '#181818',
    icon: ICON_PATH,
    show: false,
    autoHideMenuBar: true,
    webPreferences: baseWebPreferences('preload.js'),
  });

  win.__piilPage = API_PAGE_URL;
  win.setMenuBarVisibility(false);
  applyWindowsAppDetails(win);
  apiWindows.add(win);
  attachWindowShortcuts(win);
  attachNavigationPolicy(win, { isMain: false });
  attachLoadErrorPolicy(win, API_PAGE_URL);

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => apiWindows.delete(win));
  loadRemotePage(win, API_PAGE_URL);
  return win;
}

function showUpdateWindow(info) {
  if (updateWindow && !updateWindow.isDestroyed()) {
    updateWindow.show();
    updateWindow.focus();
    return;
  }

  forceUpdateActive = info.forceUpdate === true;
  const height = forceUpdateActive ? UPDATE_WINDOW_HEIGHT_FORCE : UPDATE_WINDOW_HEIGHT;

  updateWindow = new BrowserWindow({
    width: UPDATE_WINDOW_WIDTH,
    height,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    frame: false,
    show: false,
    backgroundColor: '#242424',
    title: `发现新版本 ${info.versionName}`,
    icon: ICON_PATH,
    parent: mainWindow || undefined,
    modal: Boolean(mainWindow),
    closable: !forceUpdateActive,
    webPreferences: {
      ...baseWebPreferences('update-preload.js'),
      devTools: IS_DEV && !forceUpdateActive,
    },
  });

  updateWindow.setMenu(null);
  applyWindowsAppDetails(updateWindow);
  attachWindowShortcuts(updateWindow, { isUpdate: true });
  updateWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  updateWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  // 强制更新：禁止任何关闭（Alt+F4 / 系统关闭 / 任务栏关闭）
  updateWindow.on('close', (event) => {
    if (pendingUpdate && pendingUpdate.forceUpdate && !isQuitting) {
      event.preventDefault();
      updateWindow.show();
      updateWindow.focus();
    }
  });

  updateWindow.on('closed', () => {
    updateWindow = null;
    if (!forceUpdateActive) pendingUpdate = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  updateWindow.once('ready-to-show', () => {
    if (!updateWindow || updateWindow.isDestroyed()) return;
    updateWindow.show();
    updateWindow.focus();
    scheduleCapture(updateWindow, 'update.png', true);
  });

  updateWindow.loadFile(UPDATE_PAGE);
}

/* ------------------------------------------------------------------ */
/* 自动更新检查                                                        */
/* ------------------------------------------------------------------ */

async function runUpdateCheck() {
  let info = null;
  try {
    logUpdate(`开始检查更新：${UPDATE_URL}（当前版本 ${APP_VERSION}，超时 ${UPDATE_TIMEOUT_MS}ms）`);
    const payload = await fetchJsonWithTimeout(UPDATE_URL, UPDATE_TIMEOUT_MS);
    info = normalizeUpdateInfo(payload, APP_VERSION, 'windows');
    if (info) {
      logUpdate(`发现新版本 ${info.version}（force_update=${info.forceUpdate}，下载链接=${info.downloadUrl}）`);
    } else {
      const remoteVersion = payload && typeof payload.version === 'string' ? payload.version : '未知';
      logUpdate(`无需更新：远程版本 ${remoteVersion}，当前版本 ${APP_VERSION}`);
    }
  } catch (err) {
    // 网络失败、超时、JSON 解析失败：静默跳过并记录日志，不阻塞正常启动
    logUpdate(`检查更新失败，静默跳过：${err && err.message ? err.message : String(err)}`);
  } finally {
    updateCheckFinished = true;
  }

  if (!info || isQuitting || !gotSingleInstanceLock) return;
  pendingUpdate = info;
  showUpdateWindow(info);
}

/** 非强制更新：暂不更新 → 关闭弹窗，正常进入聊天界面 */
function respondUpdateLater() {
  if (!pendingUpdate || pendingUpdate.forceUpdate) return;
  logUpdate('用户选择暂不更新');
  pendingUpdate = null;
  if (updateWindow && !updateWindow.isDestroyed()) {
    updateWindow.close();
  }
}

function quitApp() {
  isQuitting = true;
  forceUpdateActive = false;
  app.quit();
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

function registerIpc() {
  ipcMain.handle('app:get-info', () => ({
    name: APP_NAME,
    version: APP_VERSION,
    platform: process.platform,
    isDev: IS_DEV,
    updateCheckFinished,
  }));

  ipcMain.handle('app:open-external', (_event, url) => openExternalUrl(String(url || '')));

  // 加载错误页「重试」：重新加载该窗口对应的官方页面（主窗口 → chat.html，API 窗口 → api-service.html）
  ipcMain.handle('app:retry-load', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return false;
    loadRemotePage(win, win.__piilTargetUrl || MAIN_PAGE_URL);
    return true;
  });

  // Agent 工具 read_local_file：由用户在系统文件选择器中主动选择文本文件后读取
  ipcMain.handle('app:read-local-file', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    try {
      const result = await dialog.showOpenDialog(owner, {
        title: '选择要读取的文本文件',
        properties: ['openFile'],
        filters: [
          { name: '文本文件', extensions: ['txt', 'md', 'markdown', 'json', 'js', 'ts', 'css', 'html', 'htm', 'xml', 'csv', 'log', 'yml', 'yaml', 'ini', 'py', 'java', 'kt', 'c', 'cpp', 'h', 'sh', 'bat'] },
          { name: '所有文件', extensions: ['*'] },
        ],
      });
      if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
        return { ok: false, canceled: true, error: '用户取消了文件选择' };
      }
      const filePath = result.filePaths[0];
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) return { ok: false, error: '所选路径不是文件' };
      if (stat.size > LOCAL_FILE_MAX_BYTES) {
        return { ok: false, error: `文件过大（${Math.ceil(stat.size / 1024)} KB），最多读取 ${LOCAL_FILE_MAX_BYTES / 1024} KB 的文本文件` };
      }
      const buffer = await fs.promises.readFile(filePath);
      if (buffer.includes(0)) return { ok: false, error: '该文件看起来不是文本文件，无法读取' };
      return { ok: true, name: path.basename(filePath), size: buffer.length, content: buffer.toString('utf8') };
    } catch (err) {
      return { ok: false, error: `读取文件失败：${err.message}` };
    }
  });

  ipcMain.handle('update:get-info', () => (pendingUpdate ? { ...pendingUpdate } : null));

  ipcMain.handle('update:open-download', async () => {
    if (!pendingUpdate) return { ok: false, url: '' };
    const url = pendingUpdate.downloadUrl;
    const ok = await openExternalUrl(url);
    logUpdate(`打开下载链接 ${url}：${ok ? '成功' : '失败'}`);
    return { ok, url };
  });

  ipcMain.handle('update:later', () => {
    respondUpdateLater();
    return true;
  });

  ipcMain.handle('update:quit', () => {
    quitApp();
    return true;
  });
}

/* ------------------------------------------------------------------ */
/* 系统托盘                                                            */
/* ------------------------------------------------------------------ */

function createTray() {
  try {
    const image = nativeImage.createFromPath(TRAY_ICON_PATH);
    if (image.isEmpty()) return;

    tray = new Tray(image.resize({ width: 16, height: 16 }));
    tray.setToolTip(APP_NAME);

    const showWindow = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.show();
      mainWindow.focus();
    };
    const hideWindow = () => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
        mainWindow.hide();
      }
    };

    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示窗口', click: showWindow },
      { label: '隐藏窗口', click: hideWindow },
      { type: 'separator' },
      { label: '退出应用', click: quitApp },
    ]));

    tray.on('click', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) hideWindow();
      else showWindow();
    });
  } catch (err) {
    logUpdate(`系统托盘初始化失败：${err.message}`);
  }
}

/* ------------------------------------------------------------------ */
/* 自动化验证截图钩子（仅在设置 PIIL_CAPTURE_DIR 时生效）              */
/* ------------------------------------------------------------------ */

function scheduleCapture(win, fileName, exitAfter = false) {
  if (!CAPTURE_DIR) return;
  const delay = Number(process.env.PIIL_CAPTURE_DELAY_MS || 900);
  setTimeout(async () => {
    try {
      if (win.isDestroyed()) return;
      if (process.env.PIIL_TEST_FORCE_CLOSE === '1') {
        // 自动化验证：强制更新场景下模拟 ESC / Ctrl+W / 关闭窗口，验证不可绕过
        if (updateWindow && !updateWindow.isDestroyed()) {
          updateWindow.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
          updateWindow.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'W', modifiers: ['control'] });
          updateWindow.close();
        }
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      if (win.isDestroyed()) {
        logUpdate('自动化验证：窗口已被关闭（强制拦截未生效）');
        return;
      }
      const image = await win.webContents.capturePage();
      fs.mkdirSync(CAPTURE_DIR, { recursive: true });
      fs.writeFileSync(path.join(CAPTURE_DIR, fileName), image.toPNG());
      logUpdate(`自动化验证截图已保存：${fileName}`);
    } catch (err) {
      logUpdate(`自动化验证截图失败：${err.message}`);
    }
    if (exitAfter && process.env.PIIL_CAPTURE_EXIT === '1') {
      isQuitting = true;
      app.exit(0);
    }
  }, delay);
}

function setupCaptureHook(win, fileName, exitAfter = false) {
  if (!CAPTURE_DIR) return;
  win.once('ready-to-show', () => scheduleCapture(win, fileName, exitAfter));
}

/* ------------------------------------------------------------------ */
/* 应用生命周期                                                        */
/* ------------------------------------------------------------------ */

app.on('second-instance', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  // Windows 客户端：关闭所有窗口即退出（托盘菜单与“退出应用”也会走到这里）
  app.quit();
});

if (gotSingleInstanceLock) {
  app.whenReady().then(() => {
    hardenSession();
    registerIpc();
    createMainWindow();
    createTray();
    void runUpdateCheck();

    // 无更新场景的自动化验证：到时自动退出
    if (CAPTURE_DIR && process.env.PIIL_CAPTURE_EXIT_AFTER_MS) {
      setTimeout(() => {
        isQuitting = true;
        app.exit(0);
      }, Number(process.env.PIIL_CAPTURE_EXIT_AFTER_MS));
    }
  });
}
