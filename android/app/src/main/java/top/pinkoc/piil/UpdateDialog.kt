package top.pinkoc.piil

import android.app.Dialog
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import kotlin.math.min

/**
 * 原生暗色更新弹窗（与 Windows 更新弹窗视觉一致）：
 * - force_update = false：显示“立即更新 / 暂不更新”，可返回键 / 点击外部关闭
 * - force_update = true ：仅显示“立即更新 / 退出应用”；
 *   setCancelable(false) + setCanceledOnTouchOutside(false) + 拦截返回键，禁止任何方式跳过
 */
object UpdateDialog {

    private const val MAX_CHANGELOG_HEIGHT_DP = 152

    fun show(activity: AppCompatActivity, info: UpdateInfo): Dialog {
        val dialog = Dialog(activity, R.style.PiilDialog)
        dialog.setContentView(R.layout.dialog_update)

        // 强制更新：不可取消（返回键、点击外部、点击遮罩全部无效）
        dialog.setCancelable(!info.forceUpdate)
        dialog.setCanceledOnTouchOutside(!info.forceUpdate)
        dialog.setOnKeyListener { _, keyCode, _ ->
            info.forceUpdate && (keyCode == KeyEvent.KEYCODE_BACK || keyCode == KeyEvent.KEYCODE_ESCAPE)
        }

        val tvVersionName = dialog.findViewById<TextView>(R.id.tvVersionName)
        val tvCurrentVersion = dialog.findViewById<TextView>(R.id.tvCurrentVersion)
        val tvLatestVersion = dialog.findViewById<TextView>(R.id.tvLatestVersion)
        val tvChangelog = dialog.findViewById<TextView>(R.id.tvChangelog)
        val scrollChangelog = dialog.findViewById<ScrollView>(R.id.scrollChangelog)
        val forceBanner = dialog.findViewById<LinearLayout>(R.id.forceBanner)
        val tvHint = dialog.findViewById<TextView>(R.id.tvHint)
        val btnLater = dialog.findViewById<Button>(R.id.btnLater)
        val btnUpdate = dialog.findViewById<Button>(R.id.btnUpdate)

        tvVersionName.text = info.versionName
        tvCurrentVersion.text = "v${info.currentVersion}"
        tvLatestVersion.text = "v${info.version}"
        tvChangelog.text = info.changelog.ifBlank { "本次更新暂无详细说明。" }
        forceBanner.visibility = if (info.forceUpdate) View.VISIBLE else View.GONE

        btnLater.text = if (info.forceUpdate) "退出应用" else "暂不更新"
        btnUpdate.text = "立即更新"
        tvHint.text = if (info.forceUpdate) {
            "必须完成更新后才能继续使用，点击“立即更新”将在系统浏览器中打开下载页面。"
        } else {
            "下载完成后请重新安装并启动新版本。"
        }

        btnUpdate.setOnClickListener {
            val opened = openInBrowser(activity, info.downloadUrl)
            if (opened) {
                btnUpdate.text = "重新打开下载页"
                tvHint.text = "已在系统浏览器打开下载页面。安装完成后请重新安装并启动新版本。"
                tvHint.setTextColor(activity.getColor(R.color.piil_accent))
            } else {
                tvHint.text = "无法打开浏览器，请手动访问 https://www.pinkoc.top 下载最新版本。"
                tvHint.setTextColor(activity.getColor(R.color.piil_danger))
            }
        }

        btnLater.setOnClickListener {
            if (info.forceUpdate) {
                // 强制更新：退出应用
                activity.finishAffinity()
            } else {
                // 非强制更新：暂不更新，关闭弹窗后正常进入聊天界面
                dialog.dismiss()
            }
        }

        dialog.show()

        // 控制弹窗宽度：屏幕宽度 92%，最大 480dp
        val metrics = activity.resources.displayMetrics
        val width = min((metrics.widthPixels * 0.92f).toInt(), (480 * metrics.density).toInt())
        dialog.window?.setLayout(width, ViewGroup.LayoutParams.WRAP_CONTENT)

        // 更新日志过长时限制高度并内部滚动
        scrollChangelog.post {
            val maxHeight = (MAX_CHANGELOG_HEIGHT_DP * metrics.density).toInt()
            if (tvChangelog.height > maxHeight) {
                val params = scrollChangelog.layoutParams
                params.height = maxHeight
                scrollChangelog.layoutParams = params
            }
        }

        return dialog
    }
}
