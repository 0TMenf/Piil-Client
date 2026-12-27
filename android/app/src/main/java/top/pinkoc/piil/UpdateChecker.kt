package top.pinkoc.piil

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** 解析并校验后的更新信息 */
data class UpdateInfo(
    val version: String,
    val versionName: String,
    val changelog: String,
    val downloadUrl: String,
    val forceUpdate: Boolean,
    val currentVersion: String,
)

/**
 * 启动时自动检查更新（与 Windows 客户端逻辑一致）：
 * - GET https://www.pinkoc.top/Piil/checkupdate.json
 * - 5 秒总超时（Future.get），禁用缓存（时间戳参数 + no-cache / no-store 请求头，useCaches = false）
 * - 语义化版本比较：仅当远程版本 > 当前版本时返回 UpdateInfo
 * - Android 读取 download_url_android；缺失或非法时回退官网
 * - 网络失败 / 超时 / JSON 解析失败：只写日志，静默跳过，不阻塞启动
 */
object UpdateChecker {

    private const val MAX_CLAMP = 3

    private val mainHandler = Handler(Looper.getMainLooper())

    private val requestExecutor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "piil-update-request").apply { isDaemon = true }
    }

    /**
     * 在后台检查更新，结果在主线程回调。
     * @param onResult 有新版本时返回 UpdateInfo；无更新或失败时返回 null
     */
    fun checkForUpdate(currentVersion: String, onResult: (UpdateInfo?) -> Unit) {
        Log.i(AppConfig.LOG_TAG, "开始检查更新：${AppConfig.UPDATE_URL}（当前版本 $currentVersion，超时 ${AppConfig.UPDATE_TIMEOUT_MS}ms）")
        val future = requestExecutor.submit(Callable { fetchUpdateInfo(currentVersion) })

        Thread({
            val info: UpdateInfo? = try {
                future.get(AppConfig.UPDATE_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
            } catch (e: TimeoutException) {
                future.cancel(true)
                Log.w(AppConfig.LOG_TAG, "检查更新超时（${AppConfig.UPDATE_TIMEOUT_MS}ms），静默跳过")
                null
            } catch (e: Exception) {
                Log.w(AppConfig.LOG_TAG, "检查更新失败，静默跳过：${e.message}")
                null
            }
            mainHandler.post { onResult(info) }
        }, "piil-update-timeout").apply { isDaemon = true }.start()
    }

    private fun fetchUpdateInfo(currentVersion: String): UpdateInfo? {
        val requestUrl = URL("${AppConfig.UPDATE_URL}?_t=${System.currentTimeMillis()}")
        val connection = (requestUrl.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = AppConfig.UPDATE_TIMEOUT_MS
            readTimeout = AppConfig.UPDATE_TIMEOUT_MS
            useCaches = false
            instanceFollowRedirects = true
            setRequestProperty("Accept", "application/json, text/plain, */*")
            setRequestProperty("Cache-Control", "no-cache, no-store, max-age=0")
            setRequestProperty("Pragma", "no-cache")
            setRequestProperty("User-Agent", "${AppConfig.APP_NAME}/${AppConfig.APP_VERSION} (Android)")
        }

        try {
            val statusCode = connection.responseCode
            if (statusCode !in 200..299) {
                Log.w(AppConfig.LOG_TAG, "检查更新失败：HTTP $statusCode")
                return null
            }

            val body = connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            val json = try {
                JSONObject(body)
            } catch (e: Exception) {
                Log.w(AppConfig.LOG_TAG, "检查更新失败：JSON 解析失败")
                return null
            }

            val info = parseUpdateInfo(json, currentVersion)
            if (info == null) {
                Log.i(AppConfig.LOG_TAG, "无需更新：远程版本 ${json.optString("version", "未知")}，当前版本 $currentVersion")
            } else {
                Log.i(AppConfig.LOG_TAG, "发现新版本 ${info.version}（force_update=${info.forceUpdate}，download_url=${info.downloadUrl}）")
            }
            return info
        } finally {
            connection.disconnect()
        }
    }

    /**
     * 校验远程 JSON 并与当前版本比较。
     * 远程版本不高于当前版本、或 version 字段非法时返回 null。
     */
    fun parseUpdateInfo(json: JSONObject, currentVersion: String): UpdateInfo? {
        val version = json.optString("version", "").trim()
        if (version.isEmpty() || parseVersionParts(version) == null) return null
        if (!isNewerVersion(version, currentVersion)) return null

        val versionName = json.optString("version_name", "").trim()
            .ifEmpty { "${AppConfig.APP_NAME} $version" }
        val changelog = json.optString("changelog", "").trim()
        val rawDownloadUrl = json.optString("download_url_android", "").trim()
        val downloadUrl = if (isHttpUrl(rawDownloadUrl)) rawDownloadUrl else AppConfig.OFFICIAL_SITE
        // 只有严格布尔 true 才视为强制更新
        val forceUpdate = json.opt("force_update") == true

        return UpdateInfo(
            version = version,
            versionName = versionName,
            changelog = changelog,
            downloadUrl = downloadUrl,
            forceUpdate = forceUpdate,
            currentVersion = currentVersion,
        )
    }

    /** 解析 "1.3.0" / "v1.3.0" / "1.3.0-beta.1"，忽略预发布后缀；无法解析返回 null */
    fun parseVersionParts(version: String): IntArray? {
        val match = Regex("^v?(\\d+)(?:\\.(\\d+))?(?:\\.(\\d+))?").find(version.trim()) ?: return null
        val major = match.groupValues[1].toIntOrNull() ?: return null
        val minor = match.groupValues[2].takeIf { it.isNotEmpty() }?.toIntOrNull() ?: 0
        val patch = match.groupValues[3].takeIf { it.isNotEmpty() }?.toIntOrNull() ?: 0
        return intArrayOf(major, minor, patch)
    }

    /** @return 1: a > b；-1: a < b；0: 相等或任一方无法解析 */
    fun compareVersions(a: String, b: String): Int {
        val left = parseVersionParts(a) ?: return 0
        val right = parseVersionParts(b) ?: return 0
        for (index in 0 until MAX_CLAMP) {
            if (left[index] != right[index]) return if (left[index] > right[index]) 1 else -1
        }
        return 0
    }

    fun isNewerVersion(remoteVersion: String, currentVersion: String): Boolean =
        compareVersions(remoteVersion, currentVersion) > 0

    private fun isHttpUrl(value: String): Boolean {
        if (!value.startsWith("https://", ignoreCase = true) && !value.startsWith("http://", ignoreCase = true)) {
            return false
        }
        return try {
            URL(value)
            true
        } catch (e: Exception) {
            false
        }
    }
}

/** 使用系统默认浏览器打开外部链接；返回是否成功调起 */
fun openInBrowser(context: Context, url: String): Boolean {
    return try {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
    } catch (e: Exception) {
        Log.w(AppConfig.LOG_TAG, "打开系统浏览器失败：${e.message}")
        false
    }
}
