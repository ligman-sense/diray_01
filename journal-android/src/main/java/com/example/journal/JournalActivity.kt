package com.example.journal

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.Executors

class JournalActivity : ComponentActivity() {
    private companion object {
        const val HOST = WebViewAssetLoader.DEFAULT_DOMAIN
        const val ORIGIN = "https://${HOST}"
        const val MAX_BYTES = 16 * 1024 * 1024
    }

    private lateinit var web: WebView
    private val writer = Executors.newSingleThreadExecutor()
    private var files: ValueCallback<Array<Uri>>? = null
    private var pendingSave: Save? = null
    private var saving = false

    private data class Save(val id: String, val bytes: ByteArray, val reply: JavaScriptReplyProxy)

    private val openFiles = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val callback = files
        files = null
        val uris = if (result.resultCode == Activity.RESULT_OK) {
            val data = result.data
            val clips = data?.clipData
            if (clips != null) Array(clips.itemCount) { clips.getItemAt(it).uri }
            else data?.data?.let { arrayOf(it) }
        } else null
        callback?.onReceiveValue(uris?.filter { it.scheme == "content" }?.toTypedArray())
    }

    private val saveFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val save = pendingSave ?: return@registerForActivityResult
        pendingSave = null
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri?.scheme != "content") {
            send(save.reply, save.id, "cancelled")
            return@registerForActivityResult
        }
        saving = true
        writer.execute {
            val status = try {
                val output = contentResolver.openOutputStream(uri) ?: throw IOException("File unavailable")
                output.use { it.write(save.bytes) }
                "saved"
            } catch (_: IOException) {
                "failed"
            } catch (_: SecurityException) {
                "failed"
            }
            runOnUiThread {
                saving = false
                if (!isDestroyed) send(save.reply, save.id, status)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = FrameLayout(this).apply { setBackgroundColor(0xff101114.toInt()) }
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            insets
        }

        val assets = WebViewAssetLoader.AssetsPathHandler(this)
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/", assets)
            .build()

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = false
            setSupportZoom(false)
            builtInZoomControls = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        web.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (!isLocal(request.url)) return null
                val path = request.url.path.orEmpty()
                if (request.isForMainFrame && (path == "/" || '/' in path && !path.substringAfterLast('/').contains('.'))) {
                    return assets.handle("index.html")
                }
                return loader.shouldInterceptRequest(request.url)
                    ?: WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (isLocal(request.url)) return false
                if (request.isForMainFrame && request.hasGesture() && request.url.scheme in setOf("https", "http")) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE))
                    } catch (_: ActivityNotFoundException) {
                        // The device does not have an app that can open the link.
                    }
                }
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                files?.onReceiveValue(null)
                files = callback
                val types = params.acceptTypes.filter { it.contains('/') }
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(types.singleOrNull() ?: "*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                if (types.size > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                try {
                    openFiles.launch(intent)
                } catch (_: ActivityNotFoundException) {
                    callback.onReceiveValue(null)
                    files = null
                }
                return true
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "JournalAndroid", setOf(ORIGIN)) { _, message, source, mainFrame, reply ->
                if (mainFrame && isLocal(source)) message.data?.let { requestSave(it, reply) }
            }
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(ORIGIN + "/")
    }

    private fun isLocal(uri: Uri) = uri.scheme == "https" && uri.host == HOST && uri.port in listOf(-1, 443)

    private fun requestSave(json: String, reply: JavaScriptReplyProxy) {
        if (json.length > MAX_BYTES * 2) return
        val request = runCatching { JSONObject(json) }.getOrNull() ?: return
        val id = request.optString("id")
        if (request.optString("action") != "save" || id.length !in 1..64) return
        if (pendingSave != null || saving) {
            send(reply, id, "busy")
            return
        }
        val bytes = runCatching { Base64.decode(request.getString("data"), Base64.DEFAULT) }.getOrNull()
        if (bytes == null || bytes.size > MAX_BYTES) {
            send(reply, id, "failed")
            return
        }
        val name = request.optString("name").replace(Regex("[^\\p{L}\\p{N} ._()-]"), "_").take(120)
        val mime = request.optString("mime").takeIf { it.matches(Regex("[A-Za-z0-9.+_-]+/[A-Za-z0-9.+_-]+")) }
            ?: "application/octet-stream"
        pendingSave = Save(id, bytes, reply)
        try {
            saveFile.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime).putExtra(Intent.EXTRA_TITLE, name.ifBlank { "journal-export" }))
        } catch (_: ActivityNotFoundException) {
            pendingSave = null
            send(reply, id, "failed")
        }
    }

    private fun send(reply: JavaScriptReplyProxy, id: String, status: String) {
        reply.postMessage(JSONObject().put("id", id).put("status", status).toString())
    }

    override fun onSaveInstanceState(outState: Bundle) {
        web.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        files?.onReceiveValue(null)
        writer.shutdown()
        web.destroy()
        super.onDestroy()
    }
}
