package dev.sveltynx

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.withStarted
import com.lynx.react.bridge.JavaOnlyArray
import com.lynx.tasm.LynxColorScheme
import com.lynx.tasm.LynxError
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewBuilder
import com.lynx.tasm.LynxViewClient
import com.lynx.tasm.provider.AbsTemplateProvider
import com.lynx.tasm.provider.LynxProviderRegistry
import com.lynx.tasm.provider.LynxResourceCallback
import com.lynx.tasm.provider.LynxResourceProvider
import com.lynx.tasm.provider.LynxResourceRequest
import com.lynx.tasm.provider.LynxResourceResponse
import com.lynx.tasm.utils.DisplayMetricsHolder
import java.io.File
import java.io.IOException
import java.net.URL
import java.util.UUID
import kotlin.concurrent.thread
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val BUNDLE = "main.lynx.bundle"

/** What Google asks a TV app to keep clear of at each edge, in dp: 5% of the picture. */
private val OVERSCAN = Rect(48, 27, 48, 27)

/** How the bundle names the files next to it. */
internal const val ASSETS = "asset:///"

/** The app's only activity. It shows the bundle that `sveltynx build` made. */
open class SveltynxActivity : FragmentActivity() {
	internal var history: String? = null
	private lateinit var root: FrameLayout
	private var view: LynxView? = null
	private var modules: ModuleHost? = null
	private var screenReader: ScreenReader? = null
	/** The development app, in a debug build. */
	internal var dev: DevClient? = null
		private set
	internal var updates: Updates? = null
		private set
	private var isLooking = false
	/** On the screen, also behind a dialog or next to another app. What the page knows of it. */
	private var isActive = false
	private var insets = mapOf("top" to 0, "right" to 0, "left" to 0)
	private lateinit var keyboard: Keyboard
	internal lateinit var remote: Remote
		private set
	private var ready = false
	private var link: String? = null
	private var loading: Job? = null
	private var density = 0f
	private var toldSize: Map<String, Double>? = null

	override fun onCreate(savedInstanceState: Bundle?) {
		installSplashScreen().setKeepOnScreenCondition { !ready }
		enableEdgeToEdge()
		// The fragments belong to Svelte's tree, which starts again, so Android must not restore them.
		super.onCreate(null)
		density = resources.displayMetrics.density
		history = savedInstanceState?.getString("history")
		// A `sveltynx-dev://` link is for the development app, not for the page.
		val isForDev = intent.data?.scheme == "sveltynx-dev"
		if (savedInstanceState == null && !isForDev && !handleLink(intent)) link = intent.dataString
		root = object : FrameLayout(this) {
			// It takes the focus that nothing else has, and is never a step of Tab or of the arrows.
			override fun addFocusables(views: ArrayList<View>, direction: Int, focusableMode: Int) {
				for (index in 0 until childCount) getChildAt(index).addFocusables(views, direction, focusableMode)
			}
		}.apply {
			// Otherwise Android gives the focus to the first field of the page.
			isFocusable = true
			isFocusableInTouchMode = true
			hideFocus()
			// A TV may cut off the edges of its picture. Apps keep clear of the top and the bottom as of a
			// phone's bars, with the safe area; few think of the sides, so the page is narrower.
			if (isTV) setPadding((OVERSCAN.left * density).toInt(), 0, (OVERSCAN.right * density).toInt(), 0)
		}
		setContentView(root)
		remote = Remote(root)
		root.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
			// `onConfigurationChanged` told it before the layout, unless Android had no news of the size. Not
			// in the middle of the layout, where Lynx's own would get lost.
			if (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop) root.post {
				if (toldSize != windowSize()) view?.updateGlobalProps(props())
			}
		}

		keyboard = Keyboard(root, { view }) { view?.updateGlobalProps(props()) }
		ViewCompat.setOnApplyWindowInsetsListener(root) { _, all ->
			val bars = all.getInsets(
				WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
			)
			keyboard.apply(all, bars.bottom)
			val density = resources.displayMetrics.density
			insets = mapOf(
				"top" to maxOf((bars.top / density).toInt(), if (isTV) OVERSCAN.top else 0),
				"right" to (bars.right / density).toInt(),
				"left" to (bars.left / density).toInt(),
			)
			updateProps()
			all
		}

		screenReader = ScreenReader(this) { view?.lynxContext?.uiBody }
		val isDebug = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
		if (isDebug) dev = devClient(DevHost(this, root, ::load))
		if (dev == null) updates = Updates.of(this, server())
		root.post { dev?.start() ?: load(null) }
	}

	internal fun hideSplash() {
		ready = true
	}

	/** Android lets nobody change the fragments of an app in the background, so this waits until it is back. */
	private fun load(server: String?) {
		loading?.cancel()
		loading = lifecycleScope.launch { lifecycle.withStarted { loadNow(server) } }
	}

	/** Shows the newest bundle that the app has, from its start. */
	internal fun reload() {
		// Not inside the call from JavaScript, as that goes away.
		root.post { dev?.reload() ?: load(null) }
	}

	/** Shows the app from the start, from the development server's address or from the app itself. */
	private fun loadNow(server: String?) {
		dev?.onLoad()
		view?.run {
			root.removeView(this)
			destroy()
		}
		modules?.destroy()
		val freshModules = ModuleHost(this).also { modules = it }
		// What the old page left behind. Its screens are gone with it.
		supportFragmentManager.run {
			popBackStackImmediate(null, androidx.fragment.app.FragmentManager.POP_BACK_STACK_INCLUSIVE)
			beginTransaction().apply { fragments.forEach(::remove) }.commitNowAllowingStateLoss()
		}
		updates?.launch()
		val opened = link
		val fresh = LynxViewBuilder()
			.addBehaviors(ELEMENTS + freshModules.elements())
			.setTemplateProvider(BundleProvider(applicationContext, server, updates))
			.setResourceProvider(LynxProviderRegistry.LYNX_PROVIDER_TYPE_FONT, FontProvider(applicationContext) { dev?.redirect(it) })
			.setEnableMTSModule(true)
			.apply {
				registerModule("Sveltynx", SveltynxModule::class.java)
				registerModule("SveltynxModules", LynxModules::class.java, freshModules)
			}
			.setFontScale(resources.configuration.fontScale)
			.setColorScheme(systemColors)
			.let { PageView(this, it) }
			.also(freshModules::attach)
		fresh.addLynxViewClient(object : LynxViewClient() {
			private var error = ""
			private var isShown = false

			override fun onFirstScreen() {
				isShown = true
				dev?.onFirstScreen()
				// The page threw before it drew anything.
				if (fresh.lynxContext?.uiBody?.children.isNullOrEmpty() && goBack(error)) return
				ready = true
				updates?.succeeded()
				lookForUpdate()
			}

			/** Shows the bundle from before the update, if the update is what failed. */
			private fun goBack(reason: String): Boolean {
				if (updates?.failed(reason) != true) return false
				link = opened
				root.post { load(null) }
				return true
			}

			override fun shouldRedirectImageUrl(url: String?): String? =
				url?.let { dev?.redirect(it) } ?: Updates.redirect(url)

			override fun onLoadFailed(message: String) {
				if (goBack(message)) return
				ready = true
				dev?.showError("The app did not load", message)
			}

			override fun onReceivedError(error: LynxError) {
				if (updates?.running == null) ready = true
				if (error.level != LynxError.LEVEL_ERROR) return
				// An update that is not a bundle at all never gets to a first screen.
				if (updates?.running != null && !isShown) root.postDelayed({
					if (!isShown && view === fresh && !goBack(error.msg)) ready = true
				}, 2000)
				this.error = error.msg
				dev?.showError(error)
			}
		})
		fresh.updateGlobalProps(props() + mapOf("storage" to storage().all, "server" to server(),
			"history" to history, "link" to link))
		link = null
		view = fresh
		root.addView(fresh, 0, FrameLayout.LayoutParams(-1, -1))
		fresh.renderTemplateUrl(BUNDLE, "")
	}

	/** Once for each start, and not before the first screen, which it would slow down. */
	private fun lookForUpdate() {
		val updates = updates ?: return
		if (isLooking) return
		isLooking = true
		thread(name = "sveltynx-updates") {
			runCatching { updates.fetch() }.onFailure { Log.w("sveltynx", "No update: ${it.message}") }
		}
	}

	/** The website that answers `load` and `fetch`. While developing it is the one on the computer. */
	private fun server(): String = dev?.server ?: metaData("dev.sveltynx.server")

	/** An event for the page's background thread. False if there is no page. */
	internal fun sendToPage(name: String, vararg values: String): Boolean {
		val view = view ?: return false
		view.sendGlobalEvent(name, JavaOnlyArray().apply { values.forEach(::pushString) })
		return true
	}

	internal fun metaData(name: String): String =
		packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA)
			.metaData?.getString(name).orEmpty()

	/** `light`, `dark` or `system`. */
	private val colorSchemeChoice get() = storage().getString(SveltynxModule.COLOR_SCHEME, null) ?: "system"

	private val isSystemDark
		get() = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

	internal val isDark: Boolean
		get() = if (colorSchemeChoice == "system") isSystemDark else colorSchemeChoice == "dark"

	/** For `@media (prefers-color-scheme)`, which on the website does not hear of the app's choice either. */
	private val systemColors get() = if (isSystemDark) LynxColorScheme.DARK else LynxColorScheme.LIGHT

	private val isTV by lazy { DeviceKind.isTV(this) }
	private val isHeadset by lazy { DeviceKind.isHeadset(this) }

	private fun props(): Map<String, Any?> = mapOf(
		"platform" to "android",
		"isTV" to isTV,
		"isHeadset" to isHeadset,
		"locale" to resources.configuration.locales[0].toLanguageTag(),
		"safeArea" to insets + ("bottom" to maxOf(
			(keyboard.bottom / resources.displayMetrics.density).toInt(),
			if (isTV && !keyboard.isOpen) OVERSCAN.bottom else 0,
		)),
		"window" to windowSize().also { toldSize = it },
		"keyboard" to keyboard.isOpen,
		"isActive" to isActive,
		"colorSchemeChoice" to colorSchemeChoice,
		"colorScheme" to if (isDark) "dark" else "light",
	)

	/** In the units of CSS, as `@media (min-width)` counts them. */
	private fun windowSize(): Map<String, Double> {
		val metrics = resources.displayMetrics
		// The app's own part of the screen, also next to another app. It is new before the layout is.
		val size = if (Build.VERSION.SDK_INT >= 30) windowManager.currentWindowMetrics.bounds
		else if (root.width > 0) Rect(0, 0, root.width, root.height)
		else Rect(0, 0, metrics.widthPixels, metrics.heightPixels)
		// Less the sides of a TV.
		val width = size.width() - root.paddingLeft - root.paddingRight
		return mapOf("width" to width.toDouble() / metrics.density, "height" to size.height().toDouble() / metrics.density)
	}

	/** Where an element is in the window, or null if it is not there any more. */
	internal fun frameOf(element: Int): Rect? {
		val page = view ?: return null
		val ui = page.lynxContext?.lynxUIOwner?.findLynxUIBySign(element) ?: return null
		val at = IntArray(2).also(page::getLocationInWindow)
		return Rect(ui.boundingClientRect).apply { offset(at[0], at[1]) }
	}

	internal fun updateProps() {
		val bars = if (isDark) {
			SystemBarStyle.dark(Color.TRANSPARENT)
		} else {
			SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
		}
		enableEdgeToEdge(bars, bars)
		view?.updateColorScheme(systemColors)
		view?.updateGlobalProps(props())
	}

	override fun onConfigurationChanged(configuration: Configuration) {
		super.onConfigurationChanged(configuration)
		followDensity()
		updateProps()
	}

	/**
	 * On another display, such as a phone's in a dock, or after a change of the display size in the
	 * settings, the same length has other pixels. Lynx keeps those it gave to what is there already, so
	 * the page starts again, at the screens that were open. Android does that to an app by itself.
	 */
	private fun followDensity() {
		val now = resources.displayMetrics.density
		if (now == density) return
		density = now
		DisplayMetricsHolder.updateOrInitDisplayMetrics(this)
		if (view != null) reload()
	}

	override fun onNewIntent(intent: Intent) {
		super.onNewIntent(intent)
		if (dev?.onLink(intent) == true || handleLink(intent)) return
		setIntent(intent)
		modules?.newIntent(intent)
		val link = intent.dataString ?: return
		// Android closed the app and starts it for this link, so there is no page yet.
		if (view == null) this.link = link
		else view?.updateGlobalProps(mapOf("openedLink" to link, "openedAt" to System.nanoTime().toString()))
	}

	override fun onSaveInstanceState(state: Bundle) {
		super.onSaveInstanceState(state)
		state.putString("history", history)
	}

	override fun dispatchTouchEvent(event: MotionEvent): Boolean {
		dev?.onTouch(event)
		return super.dispatchTouchEvent(event)
	}

	/** The arrows that no view used move the focus, also into rows of a list that are not drawn yet. */
	override fun dispatchKeyEvent(event: KeyEvent): Boolean {
		return super.dispatchKeyEvent(event) || remote.onKey(event) || modules?.any { it.onKey(event) } == true
	}

	override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean =
		keyCode == KeyEvent.KEYCODE_MENU && dev?.onMenuKey() == true || super.onKeyUp(keyCode, event)

	/** Android gives it no meaning of its own. It closes what is open, and never the app. */
	override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
		if (keyCode != KeyEvent.KEYCODE_ESCAPE || !onBackPressedDispatcher.hasEnabledCallbacks()) {
			return super.onKeyDown(keyCode, event)
		}
		if (event.repeatCount == 0) onBackPressedDispatcher.onBackPressed()
		return true
	}

	override fun onResume() {
		super.onResume()
		dev?.onForeground()
	}

	override fun onPause() {
		dev?.onBackground()
		super.onPause()
	}

	override fun onStart() {
		super.onStart()
		view?.onEnterForeground()
		tellActive(true)
		modules?.each(Module::onForeground)
	}

	override fun onStop() {
		// While the page still runs.
		tellActive(false)
		modules?.each(Module::onBackground)
		view?.onEnterBackground()
		super.onStop()
	}

	private fun tellActive(on: Boolean) {
		isActive = on
		view?.updateGlobalProps(mapOf("isActive" to on))
	}

	override fun onDestroy() {
		screenReader?.stop()
		dev?.stop()
		view?.destroy()
		modules?.destroy()
		super.onDestroy()
	}
}

private class BundleProvider(
	private val context: Context,
	private val server: String?,
	private val updates: Updates?,
) : AbsTemplateProvider() {
	override fun loadTemplate(url: String, callback: Callback) {
		thread {
			runCatching {
				val stream = when {
					server != null -> URL("$server/$url").openStream()
					updates != null -> updates.open(url)
					else -> context.assets.open(url)
				}
				stream.use { it.readBytes() }
			}
				.onSuccess(callback::onSuccess)
				.onFailure { callback.onFailed(it.message) }
		}
	}
}

/** Lynx only loads fonts from files by itself, so this gives it one for each address. */
private class FontProvider(
	private val context: Context,
	private val redirect: (String) -> String?,
) : LynxResourceProvider<Bundle, String>() {
	override fun request(request: LynxResourceRequest<Bundle>, callback: LynxResourceCallback<String>) {
		val url = request.url.let { redirect(it) ?: it }
		val answer: LynxResourceResponse<*> = try {
			LynxResourceResponse.success(
				if (url.startsWith("http")) download(url) else Updates.redirect(url) ?: url,
			)
		} catch (error: IOException) {
			LynxResourceResponse.failed(LynxResourceResponse.FAILED, error)
		}
		@Suppress("UNCHECKED_CAST")
		callback.onResponse(answer as LynxResourceResponse<String>)
	}

	private fun download(url: String): String {
		val name = UUID.nameUUIDFromBytes(url.toByteArray()).toString()
		val file = File(context.cacheDir, "sveltynx-fonts/$name")
		if (!file.exists()) {
			file.parentFile?.mkdirs()
			val part = File.createTempFile(name, null, file.parentFile)
			context.request(url) { answer -> answer.inputStream.use { part.outputStream().use(it::copyTo) } }
			part.renameTo(file)
		}
		return "file://$file"
	}
}
