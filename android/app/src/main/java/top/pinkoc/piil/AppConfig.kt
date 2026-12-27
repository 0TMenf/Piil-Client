package top.pinkoc.piil

/**
 * Piil 客户端全局常量。
 * 版本号统一维护在 APP_VERSION，需与以下位置保持一致：
 *   - app/build.gradle.kts 中的 versionName
 *   - desktop/update-core.js 中的 APP_VERSION
 */
object AppConfig {
    const val APP_NAME = "Piil"
    const val APP_VERSION = "1.4.2"
    const val OFFICIAL_SITE = "https://www.pinkoc.top"

    /** 聊天界面（含对话模式与 Agent 模式）统一从官方在线页面加载（官网已迁至 /Piil/，聊天页为 /Piil/chat.html） */
    const val OFFICIAL_PAGE_URL = "https://www.pinkoc.top/Piil/chat.html"

    /** 允许在 WebView 内加载的官方域名（仅 https） */
    val OFFICIAL_HOSTS = setOf("www.pinkoc.top", "pinkoc.top")

    const val UPDATE_URL = "https://www.pinkoc.top/Piil/checkupdate.json"
    const val UPDATE_TIMEOUT_MS = 5000
    const val LOG_TAG = "PiilUpdate"
}
