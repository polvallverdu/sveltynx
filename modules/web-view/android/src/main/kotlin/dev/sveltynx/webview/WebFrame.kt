package dev.sveltynx.webview

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Message
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.fragment.app.FragmentActivity
import androidx.webkit.ProfileStore
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import dev.sveltynx.AppCookies
import java.net.URI
import kotlin.math.abs
import org.json.JSONObject

/** What a page gets to talk to the app, as in React Native. */
private const val BRIDGE = "ReactNativeWebView"
/** The origin of an `html` source without a `baseUrl`. Nothing on the network answers it. */
private const val PRIVATE_ORIGIN = "https://web-view.invalid"
private const val ORIGIN_PATTERN = "^[A-Za-z][A-Za-z0-9+\\-.]*:(//)?[^/?#]*"
private const val INCOGNITO = "sveltynx-incognito-"
private var incognitoCount = 0
private var launchCount = 0

/** Removes the profiles of incognito views that the app had open when it ended. */
private val leftOver by lazy {
	if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
		val store = ProfileStore.getInstance()
		for (name in store.allProfileNames) if (name.startsWith(INCOGNITO)) runCatching { store.deleteProfile(name) }
	}
}

/** The view of `<WebView>`. Lynx makes it before the element's fields, so the state is here. */
@SuppressLint("ViewConstructor")
class WebFrame(
	private val activity: FragmentActivity,
	private val send: (String, Map<String, Any?>) -> Unit,
) : FrameLayout(activity) {
	var source: String? = null
	var settings = JSONObject()
	var listens: Set<String> = emptySet()

	private var web: WebView? = null
	private var loadedSource: String? = null
	private var profile: String? = null
	private var bridgeOrigins: Set<String>? = null
	private var startScript: ScriptHandler? = null
	private var startScriptText: String? = null
	private var hasFailed = false
	private var isLoading = false
	private val questions = mutableMapOf<Int, String>()
	private var nextQuestion = 0
	private val slop = ViewConfiguration.get(activity).scaledTouchSlop
	private var downX = 0f
	private var downY = 0f

	private fun flag(name: String, default: Boolean) = settings.optBoolean(name, default)
	private fun text(name: String) = settings.optString(name).takeIf { settings.has(name) && !settings.isNull(name) }

	private val origins: Set<String>
		get() = settings.optJSONArray("origins")?.let { list -> List(list.length()) { list.getString(it) }.toSet() }.orEmpty()

	private val whitelist: List<Regex>
		get() = settings.optJSONArray("whitelist")?.let { list -> List(list.length()) { Regex(list.getString(it)) } }.orEmpty()

	private val cookies: CookieManager
		get() = profile?.let { ProfileStore.getInstance().getProfile(it)?.cookieManager } ?: CookieManager.getInstance()

	fun update() {
		val wantsIncognito = flag("incognito", false)
		if (web != null && wantsIncognito != (profile != null)) {
			destroyWeb()
			loadedSource = null
		}
		val web = web ?: create(wantsIncognito) ?: return
		apply(web)
		if (source != loadedSource) load(web)
	}

	private fun create(incognito: Boolean): WebView? {
		leftOver
		if (incognito && !WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
			// Better nothing than a page that keeps what it should forget in the shared cookies.
			fail(-1, "This phone's WebView is too old for incognito: it needs profiles, from WebView 128")
			return null
		}
		val web = WebView(activity)
		if (incognito) {
			val name = "$INCOGNITO${++incognitoCount}"
			ProfileStore.getInstance().getOrCreateProfile(name)
			WebViewCompat.setProfile(web, name)
			profile = name
		}
		val isDebuggable = activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
		WebView.setWebContentsDebuggingEnabled(settings.optBoolean("webviewDebuggingEnabled", isDebuggable))
		web.settings.apply {
			allowFileAccess = false
			allowContentAccess = false
			@Suppress("DEPRECATION")
			allowFileAccessFromFileURLs = false
			@Suppress("DEPRECATION")
			allowUniversalAccessFromFileURLs = false
			mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
			setGeolocationEnabled(false)
		}
		web.webViewClient = Client()
		web.webChromeClient = Chrome()
		web.setDownloadListener { url, userAgent, disposition, mimeType, _ -> download(url, userAgent, disposition, mimeType) }
		web.setOnTouchListener { _, event -> !flag("scrollEnabled", true) && event.actionMasked == MotionEvent.ACTION_MOVE }
		addView(web, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
		this.web = web
		return web
	}

	@SuppressLint("SetJavaScriptEnabled")
	private fun apply(web: WebView) {
		web.settings.apply {
			javaScriptEnabled = flag("javaScriptEnabled", true)
			domStorageEnabled = flag("domStorageEnabled", true)
			allowFileAccess = flag("allowFileAccess", false)
			cacheMode = if (flag("cacheEnabled", true)) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_NO_CACHE
			setSupportMultipleWindows(flag("setSupportMultipleWindows", true))
			javaScriptCanOpenWindowsAutomatically = false
			builtInZoomControls = flag("setBuiltInZoomControls", true)
			displayZoomControls = flag("setDisplayZoomControls", false)
			setSupportZoom(builtInZoomControls)
			textZoom = settings.optInt("textZoom", 100).takeIf { settings.has("textZoom") && !settings.isNull("textZoom") } ?: 100
			loadWithOverviewMode = flag("scalesPageToFit", true)
			useWideViewPort = flag("scalesPageToFit", true)
			mediaPlaybackRequiresUserGesture = flag("mediaPlaybackRequiresUserAction", true)
			val own = text("userAgent") ?: WebSettings.getDefaultUserAgent(activity)
			userAgentString = text("applicationNameForUserAgent")?.let { "$own $it" } ?: own
		}
		cookies.setAcceptThirdPartyCookies(web, flag("thirdPartyCookiesEnabled", true))
		bridge(web)
	}

	/** The bridge and the early script exist only for the trusted origins, which Android checks. */
	private fun bridge(web: WebView) {
		val wanted = if ("message" in listens) origins else emptySet()
		if (wanted != bridgeOrigins && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
			if (bridgeOrigins != null) WebViewCompat.removeWebMessageListener(web, BRIDGE)
			if (wanted.isNotEmpty()) {
				WebViewCompat.addWebMessageListener(web, BRIDGE, wanted) { _, message, _, isMainFrame, _ ->
					if (isMainFrame) send("message", state() + ("data" to (message.data ?: "")))
				}
			}
			bridgeOrigins = wanted
		} else if (wanted.isNotEmpty() && !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
			fail(-1, "This phone's WebView is too old for messages: it needs WebView 86 or later")
		}
		val early = text("injectedJavaScriptBeforeContentLoaded")
			// Only the top frame, as React Native's default.
			?.let { "if (window === window.top) {\n$it\n}" }
		val key = early?.let { "$it\n${origins.sorted()}" }
		if (key != startScriptText && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
			startScript?.remove()
			startScript = if (early != null && origins.isNotEmpty()) WebViewCompat.addDocumentStartJavaScript(web, early, origins) else null
			startScriptText = key
		}
	}

	private fun load(web: WebView) {
		loadedSource = source
		val json = source?.let(::JSONObject) ?: return
		hasFailed = false
		if (json.has("html")) {
			val base = json.optString("baseUrl").ifEmpty { PRIVATE_ORIGIN }
			// The base as the history's address too, or `url` would say `about:blank`.
			web.loadDataWithBaseURL(base, json.getString("html"), "text/html", "utf-8", base)
			return
		}
		val uri = json.getString("uri")
		if (uri.startsWith("file:", ignoreCase = true) && !flag("allowFileAccess", false)) {
			fail(-1, "The view opens no files unless allowFileAccess is set: $uri")
			return
		}
		if (flag("sharedCookiesEnabled", false)) shareCookiesIn(uri)
		if (json.optString("method").equals("POST", ignoreCase = true)) {
			web.postUrl(uri, json.optString("body").toByteArray())
		} else {
			val headers = json.optJSONObject("headers")
			web.loadUrl(uri, headers?.keys()?.asSequence()?.associateWith { headers.getString(it) }.orEmpty())
		}
	}

	/** The app's `fetch` cookies of the site go into the page's. */
	private fun shareCookiesIn(url: String) {
		val header = runCatching { AppCookies.header(activity, URI(url)) }.getOrNull() ?: return
		for (pair in header.split("; ")) cookies.setCookie(url, pair)
		cookies.flush()
	}

	/** And back. The web view gives names and values only, so they come back for the whole site. */
	private fun shareCookiesOut(url: String) {
		if (!url.startsWith("http")) return
		val pairs = cookies.getCookie(url)?.split("; ")?.filter { it.contains('=') } ?: return
		runCatching { AppCookies.keep(activity, URI(url), pairs.map { "$it; Path=/" }) }
	}

	private fun originOf(url: String?): String? {
		val uri = url?.let(Uri::parse) ?: return null
		if (uri.scheme != "http" && uri.scheme != "https") return null
		val port = if (uri.port == -1) "" else ":${uri.port}"
		return "${uri.scheme}://${uri.host}$port"
	}

	private fun isTrusted(url: String? = web?.url) = originOf(url) in origins

	private fun passes(url: String): Boolean {
		val origin = Regex(ORIGIN_PATTERN).find(url)?.value ?: return false
		return whitelist.any { it.matches(origin) }
	}

	private fun state(url: String? = web?.url): Map<String, Any?> = mapOf(
		"url" to (url ?: ""),
		"title" to (web?.title ?: ""),
		"loading" to isLoading,
		"canGoBack" to (web?.canGoBack() ?: false),
		"canGoForward" to (web?.canGoForward() ?: false),
	)

	private fun fail(code: Int, description: String, url: String? = null) {
		hasFailed = true
		isLoading = false
		val detail = state(url) + mapOf("code" to code, "description" to description)
		send("error", detail)
		send("loadend", detail)
	}

	/** Gives an address the page may not open to the phone: another app, the phone, the mail. */
	private fun openOutside(url: String) {
		val intent = try {
			if (url.startsWith("intent:", ignoreCase = true)) {
				Intent.parseUri(url, Intent.URI_INTENT_SCHEME).apply {
					// Only what any link may open: no class of this or another app by name.
					component = null
					selector = null
				}
			} else {
				Intent(Intent.ACTION_VIEW, Uri.parse(url))
			}
		} catch (_: Exception) {
			return
		}
		intent.addCategory(Intent.CATEGORY_BROWSABLE)
		intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
		// A page must not steer the app through its own links.
		if (intent.`package` == activity.packageName ||
			intent.resolveActivity(activity.packageManager)?.packageName == activity.packageName
		) {
			return
		}
		try {
			activity.startActivity(intent)
		} catch (_: ActivityNotFoundException) {
			val fallback = intent.getStringExtra("browser_fallback_url")
			if (fallback != null && passes(fallback) && fallback.startsWith("http")) web?.loadUrl(fallback)
		}
	}

	fun decide(key: Int, allow: Boolean) {
		val url = questions.remove(key) ?: return
		if (allow) web?.loadUrl(url)
	}

	fun goBack() = web?.goBack()
	fun goForward() = web?.goForward()
	fun reload() = web?.reload()
	fun stopLoading() = web?.stopLoading()
	fun requestWebFocus() = web?.requestFocus()
	fun clearCache(includeDiskFiles: Boolean) = web?.clearCache(includeDiskFiles)
	fun clearHistory() = web?.clearHistory()

	/** Runs in the page only if it is of a trusted origin. */
	fun inject(script: String) {
		if (isTrusted()) web?.evaluateJavascript(script, null)
	}

	private fun download(url: String, userAgent: String?, disposition: String?, mimeType: String?) {
		if ("filedownload" in listens) {
			send("filedownload", mapOf("downloadUrl" to url, "mimeType" to mimeType))
			return
		}
		if (!url.startsWith("http")) return
		val name = URLUtil.guessFileName(url, disposition, mimeType)
		val request = DownloadManager.Request(Uri.parse(url)).apply {
			setMimeType(mimeType)
			cookies.getCookie(url)?.let { addRequestHeader("Cookie", it) }
			userAgent?.let { addRequestHeader("User-Agent", it) }
			setTitle(name)
			setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
			// Before Android 10 the shared Downloads need a permission the app does not have.
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
				setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
			} else {
				setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, name)
			}
		}
		activity.getSystemService(DownloadManager::class.java)?.enqueue(request)
	}

	/** In a page that scrolls, the page takes the drag while it can still scroll, then gives it back. */
	override fun dispatchTouchEvent(event: MotionEvent): Boolean {
		if (flag("nestedScrollEnabled", true)) {
			when (event.actionMasked) {
				MotionEvent.ACTION_DOWN -> {
					downX = event.x
					downY = event.y
					parent?.requestDisallowInterceptTouchEvent(true)
				}
				MotionEvent.ACTION_MOVE -> if (event.pointerCount == 1) {
					val dx = event.x - downX
					val dy = event.y - downY
					if (abs(dy) > slop && abs(dy) > abs(dx)) {
						val canScroll = web?.canScrollVertically(if (dy < 0) 1 else -1) ?: false
						parent?.requestDisallowInterceptTouchEvent(canScroll)
					}
				}
			}
		}
		return super.dispatchTouchEvent(event)
	}

	private fun destroyWeb() {
		val web = web ?: return
		this.web = null
		removeView(web)
		startScript = null
		startScriptText = null
		bridgeOrigins = null
		web.destroy()
		profile?.let { name -> post { runCatching { ProfileStore.getInstance().deleteProfile(name) } } }
		profile = null
	}

	fun close() {
		questions.clear()
		destroyWeb()
	}

	private inner class Client : WebViewClient() {
		override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
			val url = request.url.toString()
			if (!request.isForMainFrame) return false
			if (!passes(url)) {
				openOutside(url)
				return true
			}
			if ("shouldstart" !in listens || request.method != "GET") return false
			val key = ++nextQuestion
			questions[key] = url
			send(
				"shouldstart",
				state(url) + mapOf(
					"key" to key,
					"isTopFrame" to true,
					"navigationType" to if (request.hasGesture()) "click" else "other",
					"mainDocumentURL" to (view.url ?: ""),
				),
			)
			return true
		}

		override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
			isLoading = true
			hasFailed = false
			send("loadstart", state(url))
			send("navigationstatechange", state(url))
		}

		override fun onPageFinished(view: WebView, url: String) {
			isLoading = false
			if (flag("sharedCookiesEnabled", false)) shareCookiesOut(url)
			if (!hasFailed) {
				if (isTrusted(url)) text("injectedJavaScript")?.let { view.evaluateJavascript(it, null) }
				send("load", state(url))
				send("loadend", state(url))
			}
			send("navigationstatechange", state(url))
		}

		override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
			send("navigationstatechange", state(url))
		}

		override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
			if (request.isForMainFrame) fail(error.errorCode, error.description.toString(), request.url.toString())
		}

		override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
			if (!request.isForMainFrame) return
			send("httperror", state(request.url.toString()) + mapOf(
				"statusCode" to response.statusCode,
				"description" to (response.reasonPhrase ?: ""),
			))
		}

		override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
			send("renderprocessgone", mapOf("didCrash" to detail.didCrash()))
			// The page comes back, instead of the whole app going with it.
			destroyWeb()
			loadedSource = null
			post { update() }
			return true
		}
	}

	private inner class Chrome : WebChromeClient() {
		override fun onProgressChanged(view: WebView, newProgress: Int) {
			if ("loadprogress" in listens) send("loadprogress", state() + ("progress" to newProgress / 100.0))
		}

		override fun onReceivedTitle(view: WebView, title: String?) {
			send("navigationstatechange", state())
		}

		override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
			// No windows without a tap.
			if (!isUserGesture) return false
			// Android tells the address only to the new view's client.
			val catcher = WebView(activity)
			catcher.webViewClient = object : WebViewClient() {
				override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
					val url = request.url.toString()
					if ("openwindow" in listens) send("openwindow", mapOf("targetUrl" to url)) else openOutside(url)
					view.destroy()
					return true
				}
			}
			(resultMsg.obj as WebView.WebViewTransport).webView = catcher
			resultMsg.sendToTarget()
			return true
		}

		override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) =
			callback.invoke(origin, false, false)

		override fun onPermissionRequest(request: PermissionRequest) = request.deny()

		override fun onShowFileChooser(
			view: WebView,
			callback: ValueCallback<Array<Uri>>,
			params: FileChooserParams,
		): Boolean {
			val intent = try {
				params.createIntent()
			} catch (_: Exception) {
				return false
			}
			if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
			var launcher: androidx.activity.result.ActivityResultLauncher<Intent>? = null
			launcher = activity.activityResultRegistry.register("sveltynx-web-view-${++launchCount}", StartActivityForResult()) { result ->
				launcher?.unregister()
				val data = result.data
				val clips = data?.clipData
				callback.onReceiveValue(
					when {
						result.resultCode != FragmentActivity.RESULT_OK -> null
						clips != null -> Array(clips.itemCount) { clips.getItemAt(it).uri }
						else -> FileChooserParams.parseResult(result.resultCode, data)
					},
				)
			}
			try {
				launcher.launch(intent)
			} catch (_: ActivityNotFoundException) {
				launcher.unregister()
				callback.onReceiveValue(null)
			}
			return true
		}
	}
}
