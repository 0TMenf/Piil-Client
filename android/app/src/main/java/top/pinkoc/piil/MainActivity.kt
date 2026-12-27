package top.pinkoc.piil

import android.annotation.SuppressLint
import android.app.Dialog
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity

/**
 * Piil Android 客户端主界面：
 * - WebView 从官方在线页面加载（https://www.pinkoc.top/Piil/index.html），对话模式与 Agent 模式随线上版本实时更新
 * - 仅官方域名（www.pinkoc.top / pinkoc.top，https）允许在 WebView 内加载；其它外部链接一律交给系统浏览器
 * - 开启 JavaScript 与 DOM Storage，禁止明文 HTTP 与本地文件访问
 * - 返回键：WebView 可后退则后退（Agent 配置弹层打开时先关闭弹层）；首页时双击退出
 * - 通过 PiilNative.openExternal 为 Agent 模式的 open_external 工具提供原生桥接（仅官方页面加载于此 WebView）
 * - 官方页面加载失败（网络错误 / HTTP 4xx/5xx）时显示原生错误层与“重试”，不回退到本地旧页面
 * - 启动时自动检查更新，通过原生 Dialog 提示
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var loadErrorView: View
    private lateinit var loadErrorDetail: TextView
    private lateinit var retryButton: Button
    private var updateDialog: Dialog? = null
    private var forcedUpdateShowing = false
    private var lastBackPressedAt = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webView)
        setupLoadErrorView()
        setupWebView()
        setupBackHandling()

        webView.loadUrl(AppConfig.OFFICIAL_PAGE_URL)
        checkUpdateOnLaunch()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        webView.setBackgroundColor(Color.parseColor("#181818"))

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        // 仅加载官方在线页面：完全关闭本地文件访问
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.allowFileAccessFromFileURLs = false
        settings.allowUniversalAccessFromFileURLs = false
        // 只允许 HTTPS，不加载明文 HTTP 内容
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.textZoom = 100
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.mediaPlaybackRequiresUserGesture = true
        settings.javaScriptCanOpenWindowsAutomatically = false

        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        // Agent 模式原生桥接：页面通过 window.PiilNative.openExternal(url) 调起系统浏览器
        // WebView 仅允许加载官方域名页面（见 handleNavigation），桥接不会暴露给第三方页面
        webView.addJavascriptInterface(PiilNativeBridge(), "PiilNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                return handleNavigation(request.url)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (isOfficialPage(url)) hideLoadError()
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (isOfficialPage(url)) hideLoadError()
                // 让 target="_blank" 的链接改走顶层导航，从而触发 shouldOverrideUrlLoading 交给系统浏览器
                view?.evaluateJavascript(BLANK_LINK_PATCH_JS, null)
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame != true) return
                val desc = error?.description?.toString()?.takeIf { it.isNotBlank() }
                    ?: "错误码 ${error?.errorCode ?: 0}"
                showLoadError("网络错误：$desc")
            }

            override fun onReceivedHttpError(view: WebView?, request: WebResourceRequest?, errorResponse: WebResourceResponse?) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (request?.isForMainFrame == true && (errorResponse?.statusCode ?: 0) >= 400) {
                    showLoadError("HTTP ${errorResponse?.statusCode}")
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(view: WebView?, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message?): Boolean {
                // target="_blank" / window.open：取出目标 URL 交给系统浏览器，不在应用内打开新窗口
                val message = resultMsg ?: return false
                val transport = message.obj as? WebView.WebViewTransport ?: return false
                val probe = WebView(this@MainActivity)
                probe.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                        openInBrowser(this@MainActivity, request.url.toString())
                        v.destroy()
                        return true
                    }
                }
                transport.webView = probe
                message.sendToTarget()
                return true
            }
        }
    }

    /** 官方在线页面加载失败时的原生错误层：显示错误信息与“重试”按钮 */
    private fun setupLoadErrorView() {
        loadErrorView = findViewById(R.id.loadErrorView)
        loadErrorDetail = findViewById(R.id.loadErrorDetail)
        retryButton = findViewById(R.id.retryButton)
        retryButton.setOnClickListener {
            if (::webView.isInitialized) {
                retryButton.isEnabled = false
                retryButton.text = getString(R.string.retrying)
                hideLoadError()
                webView.loadUrl(AppConfig.OFFICIAL_PAGE_URL)
            }
        }
    }

    private fun showLoadError(detail: String) {
        loadErrorDetail.text = getString(R.string.load_failed_detail, detail)
        loadErrorDetail.visibility = View.VISIBLE
        loadErrorView.visibility = View.VISIBLE
        retryButton.isEnabled = true
        retryButton.text = getString(R.string.retry)
    }

    private fun hideLoadError() {
        if (::loadErrorView.isInitialized) {
            loadErrorView.visibility = View.GONE
        }
    }

    private fun isOfficialHost(host: String?): Boolean {
        val normalized = host?.lowercase() ?: return false
        return AppConfig.OFFICIAL_HOSTS.contains(normalized)
    }

    /** 是否官方域名下的 https 页面（www.pinkoc.top / pinkoc.top） */
    private fun isOfficialPage(url: String?): Boolean {
        val uri = Uri.parse(url ?: return false)
        return uri.scheme.equals("https", ignoreCase = true) && isOfficialHost(uri.host)
    }

    /**
     * 链接处理：
     * - 官方域名 https 页面（www.pinkoc.top / pinkoc.top）：允许 WebView 内加载
     * - 其它 http/https：交给系统浏览器
     * - file://：一律拦截（不加载任何本地页面）
     * - 其它协议（intent://、mailto: 等）尝试交给系统处理
     */
    private fun handleNavigation(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return true

        if (scheme == "https" && isOfficialHost(uri.host)) return false

        if (scheme == "http" || scheme == "https") {
            openInBrowser(this, uri.toString())
            return true
        }

        if (scheme == "file") return true

        return try {
            startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, uri))
            true
        } catch (e: Exception) {
            true
        }
    }

    /** 返回键：强制更新弹窗期间禁用；WebView 可后退则后退；首页双击退出 */
    private fun setupBackHandling() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (forcedUpdateShowing && updateDialog?.isShowing == true) {
                    return
                }

                if (webView.canGoBack()) {
                    webView.goBack()
                    return
                }

                val now = System.currentTimeMillis()
                if (now - lastBackPressedAt <= DOUBLE_BACK_INTERVAL_MS) {
                    finish()
                    return
                }
                lastBackPressedAt = now
                Toast.makeText(this@MainActivity, "再按一次退出 Piil", Toast.LENGTH_SHORT).show()
            }
        })
    }

    /** 每次启动时自动检查更新（非阻塞；失败静默跳过） */
    private fun checkUpdateOnLaunch() {
        UpdateChecker.checkForUpdate(AppConfig.APP_VERSION) { info ->
            if (info == null || isFinishing || isDestroyed) return@checkForUpdate
            if (updateDialog?.isShowing == true) return@checkForUpdate

            forcedUpdateShowing = info.forceUpdate
            val dialog = UpdateDialog.show(this, info)
            dialog.setOnDismissListener {
                updateDialog = null
                forcedUpdateShowing = false
            }
            updateDialog = dialog
        }
    }

    /**
     * 暴露给 Agent 模式的最小原生桥接（对象名 PiilNative）。
     * 只提供 open_external 工具所需的系统浏览器打开能力；URL 严格限制为 http/https。
     */
    private inner class PiilNativeBridge {
        @JavascriptInterface
        fun openExternal(url: String?) {
            val raw = url?.trim().orEmpty()
            if (!raw.startsWith("https://", ignoreCase = true) && !raw.startsWith("http://", ignoreCase = true)) return
            runOnUiThread { openInBrowser(this@MainActivity, raw) }
        }
    }

    override fun onDestroy() {
        try {
            updateDialog?.dismiss()
        } catch (e: Exception) {
            // ignore
        }
        updateDialog = null

        if (::webView.isInitialized) {
            webView.stopLoading()
            (webView.parent as? ViewGroup)?.removeView(webView)
            webView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        /** 双击退出间隔（毫秒） */
        private const val DOUBLE_BACK_INTERVAL_MS = 2000L

        /**
         * 将 target="_blank" 的链接改为当前窗口导航：
         * WebView 会把顶层 https 导航交给 shouldOverrideUrlLoading，由系统浏览器打开（官方域名链接除外）。
         */
        private const val BLANK_LINK_PATCH_JS = """
            (function () {
              if (window.__piilBlankLinkPatched) return;
              window.__piilBlankLinkPatched = true;
              document.addEventListener('click', function (event) {
                var target = event.target;
                var link = target && target.closest ? target.closest('a[target="_blank"]') : null;
                if (!link) return;
                event.preventDefault();
                var href = link.getAttribute('href') || link.href;
                if (href) window.location.href = href;
              }, true);
            })();
        """
    }
}
