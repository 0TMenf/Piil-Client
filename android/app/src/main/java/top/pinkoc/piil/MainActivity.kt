package top.pinkoc.piil

import android.annotation.SuppressLint
import android.app.Dialog
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity

/**
 * Piil Android 客户端主界面：
 * - WebView 加载本地 assets/index.html（内含对话模式与 Agent 模式，均原样内嵌，不修改页面逻辑）
 * - 开启 JavaScript 与 DOM Storage，仅允许 HTTPS 请求
 * - 外部链接（http/https）一律使用系统浏览器打开
 * - 返回键：WebView 可后退则后退（Agent 配置弹层打开时先关闭弹层）；首页时双击退出
 * - 通过 PiilNative.openExternal 为 Agent 模式的 open_external 工具提供原生桥接
 * - 启动时自动检查更新，通过原生 Dialog 提示
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var updateDialog: Dialog? = null
    private var forcedUpdateShowing = false
    private var lastBackPressedAt = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webView)
        setupWebView()
        setupBackHandling()

        webView.loadUrl(AppConfig.LOCAL_PAGE)
        checkUpdateOnLaunch()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        webView.setBackgroundColor(Color.parseColor("#181818"))

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        // 仅加载本地 assets；禁止 file:// 页面读取其它本地文件
        settings.allowFileAccess = true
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
        webView.addJavascriptInterface(PiilNativeBridge(), "PiilNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                return handleNavigation(request.url)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                // 让 target="_blank" 的链接改走顶层导航，从而触发 shouldOverrideUrlLoading 交给系统浏览器
                view?.evaluateJavascript(BLANK_LINK_PATCH_JS, null)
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

    /**
     * 链接处理：
     * - file:///android_asset/ 内部页面（index.html、api-service.html）允许 WebView 内加载
     * - http/https 一律交给系统浏览器
     * - 其它协议（intent://、mailto: 等）尝试交给系统处理
     */
    private fun handleNavigation(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return true

        if (scheme == "file") {
            val path = uri.path ?: ""
            return !path.startsWith("/android_asset/")
        }

        if (scheme == "http" || scheme == "https") {
            openInBrowser(this, uri.toString())
            return true
        }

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
         * WebView 会把顶层 https 导航交给 shouldOverrideUrlLoading，由系统浏览器打开。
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
