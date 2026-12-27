# Piil — Android 客户端（Kotlin 原生 + WebView）

> 应用名：Piil · 包名：`top.pinkoc.piil` · 开发/训练方：Pinkoc · 官网：https://www.pinkoc.top · 图标：https://www.pinkoc.top/logo.png

## 1. 工程结构

```
android/
├── settings.gradle.kts / build.gradle.kts / gradle.properties
├── gradlew / gradlew.bat / gradle/wrapper/          # Gradle Wrapper 8.9
└── app/
    ├── build.gradle.kts                              # AGP 8.7.3 · Kotlin 2.0.21 · compileSdk 35 · targetSdk 34 · minSdk 24
    ├── proguard-rules.pro
    └── src/main/
        ├── AndroidManifest.xml                       # INTERNET / ACCESS_NETWORK_STATE；usesCleartextTraffic=false
        ├── assets/
        │   ├── index.html                            # ← 由 desktop/scripts/sync-web.js 原样复制，请勿手改
        │   ├── api-service.html                      # ← 同上
        │   ├── agent-mode.css                        # ← 同上（Agent 模式样式）
        │   └── agent-mode.js                         # ← 同上（Agent 模式逻辑）
        ├── java/top/pinkoc/piil/
        │   ├── AppConfig.kt                          # APP_NAME = "Piil"、APP_VERSION = "1.3.0"、UPDATE_URL、5 秒超时等常量
        │   ├── MainActivity.kt                       # WebView 容器、返回键、外链、PiilNative 桥接、更新检查入口
        │   ├── UpdateChecker.kt                      # 更新检查核心（与 Windows 同协议）+ openInBrowser()
        │   └── UpdateDialog.kt                       # 原生暗色更新弹窗（强制更新不可取消）
        └── res/
            ├── layout/activity_main.xml              # 全屏 WebView（#181818 背景）
            ├── layout/dialog_update.xml              # 更新弹窗布局
            ├── drawable/bg_*.xml                     # 16dp/24dp 圆角暗色卡片、主/次按钮
            ├── values/{colors,strings,themes}.xml    # 品牌色、文案、主题
            ├── mipmap-anydpi-v26/ic_launcher.xml     # 自适应图标（背景 #181818 + 前景 logo）
            └── mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/
                ├── ic_launcher.png                   # 48 / 72 / 96 / 144 / 192 px（由 logo.png 生成）
                └── ic_launcher_foreground.png        # 108dp 画布前景（logo 占 72dp 居中）
```

`assets/` 下的 `index.html`、`api-service.html`、`agent-mode.css`、`agent-mode.js` 与根目录文件**字节级一致**（原样内嵌，未修改样式和 JS）。修改聊天页面或 Agent 模式后重新同步：

```bat
cd D:\Piil\desktop
node scripts\sync-web.js
```
（该脚本会同时更新 `desktop/renderer/` 与 `android/app/src/main/assets/`；也可以手动复制这四个文件到 `android/app/src/main/assets/`。）

### Agent 模式（Android 端要点）

Agent 模式页面与对话模式共用同一个 WebView（`assets/index.html`），逻辑在 `agent-mode.js` 中，**纯前端实现、无需改动 WebView 主体逻辑**。Android 端额外提供：

- **原生桥接 `PiilNative`**（`webView.addJavascriptInterface(PiilNativeBridge(), "PiilNative")`）：仅暴露 `openExternal(url)` 给 Agent 的 `open_external` 工具；方法内再次校验 `http/https` 后在 UI 线程用系统浏览器打开。`read_local_file` 仅桌面端可用，Android 不会把该工具放进模型 schema。
- **返回键与弹层**：Agent 的「配置」「导出」浮层在移动端为底部弹出层；打开时通过 `history.pushState` 增加一条历史记录，按返回键时 `WebView.canGoBack()` 为真 → `goBack()` → 页面 `popstate` 关闭浮层，**不会直接退出应用**；未打开浮层且已在首页时仍是双击退出。
- **运行中排队（参考 DSH Go 的移动端交互）**：轮次运行时发送键变为停止键；输入文字后按回车或点「排队」加入待发送队列，可「立即发送」（中断当前轮次并优先发送）或「撤回」；停止后自动发送队列首条。完成的过程步骤（工具卡片）自动折叠为一行，可点击展开。
- **CORS 说明**：Android WebView 对 `file://` 页面请求 http/https 强制执行 CORS；Agent 调用自定义模型接口、`search_web`、`read_url` 需要目标服务返回 `Access-Control-Allow-Origin`（与对话模式请求 Pollinations 的前提一致）。`read_url` 直连失败时会走「配置 → 工具设置」中的代理模板（默认 `https://r.jina.ai/{url}`）。
- **明文限制**：`usesCleartextTraffic=false`，`http://` 端点（如本机 Ollama、本地测试 mock）会被系统拦截；请使用 HTTPS 端点。

## 2. 环境要求

| 项目 | 要求 | 本机情况 |
| --- | --- | --- |
| JDK | 17 或更高（AGP 8.7 要求） | `F:\JDK\21` 可用（系统默认 `JAVA_HOME` 指向 JDK 8，构建时需临时切换） |
| Android SDK | Platform `android-35`、Build-Tools `35.0.0`、Platform-Tools | 需通过 Android Studio 或命令行工具安装 |
| Gradle | 8.9（Wrapper 自动下载，已缓存则跳过） | `~/.gradle/wrapper/dists/gradle-8.9-bin` 已存在 |
| 网络 | 首次构建需访问 `dl.google.com`、`repo.maven.apache.org` | — |

安装 SDK（任选其一）：

1. 安装 Android Studio，首次启动按向导安装 SDK Platform 35 与 Build-Tools 35.0.0。
2. 或使用命令行工具（Windows）：

```bat
:: 下载 commandlinetools-win-xxxx_latest.zip 并解压，使目录为：
::   %LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat
set ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk
set JAVA_HOME=F:\JDK\21
"%ANDROID_HOME%\cmdline-tools\latest\bin\sdkmanager.bat" --licenses
"%ANDROID_HOME%\cmdline-tools\latest\bin\sdkmanager.bat" "platform-tools" "platforms;android-35" "build-tools;35.0.0"
```

## 3. 构建 APK

```bat
cd D:\Piil\android

:: AGP 8.7 需要 JDK 17+，本机使用 F:\JDK\21
set "JAVA_HOME=F:\JDK\21"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "ANDROID_SDK_ROOT=%LOCALAPPDATA%\Android\Sdk"

:: Debug APK（可直接安装，使用 Android 默认调试签名）
gradlew.bat --no-daemon assembleDebug

:: Release APK（未配置签名时为未签名包；正式发布需配置 signingConfig，见下）
gradlew.bat --no-daemon assembleRelease
```

产物位置：

- Debug：`app\build\outputs\apk\debug\app-debug.apk`（本次已复制为 `android\dist\Piil-1.3.0-android.apk`）
- Release：`app\build\outputs\apk\release\app-release-unsigned.apk`

> Gradle Wrapper 的 `distributionUrl` 使用腾讯云镜像 `https://mirrors.cloud.tencent.com/gradle/gradle-8.9-bin.zip`（国内下载更稳定）；如网络可直连官方源，可在 `gradle/wrapper/gradle-wrapper.properties` 中改回 `https://services.gradle.org/distributions/gradle-8.9-bin.zip`。
>
> 本次构建实测：`gradlew.bat --no-daemon assembleDebug` → `BUILD SUCCESSFUL in 11m 22s`（首次构建含依赖下载，35 个任务全部通过；Kotlin 编译仅 3 条 `databaseEnabled` / `allowFileAccessFromFileURLs` / `allowUniversalAccessFromFileURLs` 的 deprecated 警告）。日志中若出现 “platform-tools package is not installed, and automatic installation failed”，不影响 `assembleDebug`（仅 `installDebug`/`adb` 需要 platform-tools）。

按更新接口命名约定重命名/分发（与 `checkupdate.json` 的 `download_url_android` 对应）：

```
Piil-1.3.0-android.apk  →  https://www.pinkoc.top/Piil/download/Piil-1.3.0-android.apk
```

### 正式发布签名（release）

1. 生成 keystore：`keytool -genkeypair -v -keystore piil-release.jks -alias piil -keyalg RSA -keysize 2048 -validity 10000`
2. 在 `app/build.gradle.kts` 的 `android { }` 中加入：

```kotlin
signingConfigs {
    create("release") {
        storeFile = file("piil-release.jks")
        storePassword = System.getenv("PIIL_KEYSTORE_PASSWORD")
        keyAlias = "piil"
        keyPassword = System.getenv("PIIL_KEY_PASSWORD")
    }
}
buildTypes {
    release {
        signingConfig = signingConfigs.getByName("release")
    }
}
```

3. 执行 `gradlew.bat assembleRelease`，产物为已签名的 `app-release.apk`。
4. `versionCode` 每次发版递增（当前 `10300`），`versionName` 与 `AppConfig.APP_VERSION` 保持一致。

> 若 `local.properties` 存在，也可写入 `sdk.dir=C\:\\Users\\<用户名>\\AppData\\Local\\Android\\Sdk` 代替环境变量。

## 4. 客户端行为说明

### WebView 设置（`MainActivity.setupWebView`）

- `javaScriptEnabled = true`、`domStorageEnabled = true`、`databaseEnabled = true`
- `allowFileAccess = true`，但 `allowFileAccessFromFileURLs = false`、`allowUniversalAccessFromFileURLs = false`、`allowContentAccess = false`
- `mixedContentMode = MIXED_CONTENT_NEVER_ALLOW`（仅 HTTPS，Manifest `usesCleartextTraffic="false"`）
- 禁用缩放与缩放按钮，`textZoom = 100`
- 背景色 `#181818`，与页面一致，避免加载白屏
- Debug 包开启 `WebView.setWebContentsDebuggingEnabled(true)`
- 加载 `file:///android_asset/index.html`

### 链接处理

- `http/https`：`shouldOverrideUrlLoading` 拦截，使用系统浏览器（`Intent.ACTION_VIEW`）打开
- `file:///android_asset/` 内部页面（`index.html` ↔ `api-service.html`）：允许在 WebView 内导航
- 其它 `file://` 路径：阻止
- `target="_blank"` 链接（如“返回主站”）：`onPageFinished` 注入小脚本把点击改为顶层导航，再由 `shouldOverrideUrlLoading` 交给系统浏览器；同时实现 `WebChromeClient.onCreateWindow` 作为 `window.open` 的兜底
- `intent://` 等其它 scheme：尝试交给系统处理，失败则忽略

### 返回键

- 强制更新弹窗显示时：返回键被 Dialog 拦截（`setCancelable(false)` + `setOnKeyListener` 消费 `KEYCODE_BACK`），Activity 回调中也有二次保护
- WebView 可后退（`canGoBack()`）：`goBack()`
- 已在首页：2 秒内双击退出；首次按下提示 Toast “再按一次退出 Piil”

### 启动自动检查更新

`MainActivity.onCreate` → `UpdateChecker.checkForUpdate(AppConfig.APP_VERSION)`：

1. `GET https://www.pinkoc.top/Piil/checkupdate.json?_t=<时间戳>`，`HttpURLConnection`：
   - `connectTimeout = 5000`、`readTimeout = 5000`、`useCaches = false`
   - 请求头 `Cache-Control: no-cache, no-store, max-age=0`、`Pragma: no-cache`、`Accept: application/json`
   - 外层用 `ExecutorService` + `Future.get(5000, MILLISECONDS)` 保证**总超时 5 秒**，超时 `cancel(true)` 并记日志跳过
2. 校验 `version` 字段并按语义化版本比较（`1.10.0 > 1.9.0`；忽略 `v` 前缀与 `-beta` 后缀）；仅远程版本 > 当前版本时继续
3. Android 读取 `download_url_android`（缺失或非法时回退 `https://www.pinkoc.top`）
4. 网络失败 / 超时 / JSON 解析失败 / 非 2xx：只写 Logcat（TAG `PiilUpdate`），静默跳过，不阻塞启动
5. 有新版本 → 主线程弹原生 `UpdateDialog`（暗色卡片，与 Windows 更新弹窗一致：发现新版本 + version_name、当前版本 → 最新版本、更新日志）

| 场景 | 按钮 | 返回键 / 点击外部 | 点击“立即更新” |
| --- | --- | --- | --- |
| `force_update === false` | 立即更新 / 暂不更新 | 允许关闭（等价“暂不更新”，正常进入聊天） | 系统浏览器打开 `download_url_android`；按钮变为“重新打开下载页” |
| `force_update === true` | 立即更新 / 退出应用 | **全部禁用**：`setCancelable(false)`、`setCanceledOnTouchOutside(false)`、`setOnKeyListener` 消费 `KEYCODE_BACK`；Activity 返回键回调二次拦截 | 系统浏览器打开下载页并**保持弹窗阻断**；只能点“退出应用”（`finishAffinity()`） |

联调：修改 `AppConfig.UPDATE_URL` 为本地地址（如 `http://10.0.2.2:8765/checkupdate.json`，模拟器访问宿主机）后重新安装；或直接用 `desktop/scripts/mock-update-server.js` 起本地服务。调试 HTTP 明文地址时需临时在 Manifest 放开 `usesCleartextTraffic`，正式版本保持仅 HTTPS。

### 图标

- `mipmap-*/ic_launcher.png`：mdpi 48 / hdpi 72 / xhdpi 96 / xxhdpi 144 / xxxhdpi 192 px
- `mipmap-*/ic_launcher_foreground.png`：108dp 自适应画布的前景（logo 占 72dp 居中），背景色 `#181818`（`@color/ic_launcher_background`）
- 来源均为 `https://www.pinkoc.top/logo.png`（64×64 原图，放大采用最近邻保留像素风）

## 5. 版本号同步清单

与 `desktop/README.md` 第 6 节一致，Android 侧需同步：

1. `android/app/src/main/java/top/pinkoc/piil/AppConfig.kt` → `APP_VERSION`（更新比较实际使用的常量）
2. `android/app/build.gradle.kts` → `versionName`（`versionCode` 递增）
3. `desktop/package.json`、`desktop/update-core.js`、`official.html` 中的静态占位与下载文件名

## 6. 1.3.0 命名与 Agent 参考说明

- **重命名**：应用名 / 页面标题 / 主题由「Piil Chat / PiilChat」统一改为 **Piil**；包名由 `top.pinkoc.piilchat` 迁移为 `top.pinkoc.piil`（源码目录 `java/top/pinkoc/piil/`），主题 `Theme.Piil`。由于 applicationId 变更，Android 会把 1.3.0 视为新应用：与旧版 `top.pinkoc.piilchat` 可并存，安装 1.3.0 前建议先卸载旧版，旧版本地聊天记录不会迁移（Agent 配置与记忆保存在 WebView localStorage 中，同样不会迁移）。
- **Android Agent 的交互参考**：移动端 Agent 交互参考了第三方 Android 客户端 **DSH Go**（https://github.com/ccch1mneyyy/dsh-Go ）的使用方式 —— 运行中排队消息 / 立即发送 / 撤回、工具审批卡（本次允许 / 始终允许 / 拒绝）、完成的过程步骤折叠、服务商预设与测试连接、移动端底部弹层与返回键关闭。**仅借鉴交互模式，未使用 DSH Go 的任何代码、名称、图标或美术资源**；Piil 的图标与视觉均来自 `https://www.pinkoc.top/logo.png` 与 Piil 自身设计。
- 详细架构、存储键、工具 / 适配器扩展方式见根目录 [`../AGENT.md`](../AGENT.md)。
