package top.pinkoc.piil

/**
 * Piil 客户端全局常量。
 * 版本号统一维护在 APP_VERSION，需与以下位置保持一致：
 *   - app/build.gradle.kts 中的 versionName
 *   - desktop/update-core.js 中的 APP_VERSION
 */
object AppConfig {
    const val APP_NAME = "Piil"
    const val APP_VERSION = "1.3.0"
    const val OFFICIAL_SITE = "https://www.pinkoc.top"
    const val UPDATE_URL = "https://www.pinkoc.top/Piil/checkupdate.json"
    const val UPDATE_TIMEOUT_MS = 5000
    const val LOCAL_PAGE = "file:///android_asset/index.html"
    const val LOG_TAG = "PiilUpdate"
}
