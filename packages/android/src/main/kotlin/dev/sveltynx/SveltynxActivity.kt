package dev.sveltynx

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.widget.FrameLayout
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.withStarted
import com.lynx.tasm.LynxError
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewBuilder
import com.lynx.tasm.LynxViewClient
import com.lynx.tasm.provider.AbsTemplateProvider
import kotlin.concurrent.thread
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val BUNDLE = "main.lynx.bundle"

/** The app's only activity. It shows the bundle that `sveltynx build` made. */
open class SveltynxActivity : FragmentActivity() {
	internal var history: String? = null
	private lateinit var root: FrameLayout
	private var view: LynxView? = null
	private var modules: ModuleHost? = null
	private var screenReader: ScreenReader? = null
	private var devServer: DevServer? = null
	private var insets = mapOf("top" to 0, "right" to 0, "bottom" to 0, "left" to 0)
	private var keyboardOpen = false
	private var ready = false
	private var link: String? = null
	private var loading: Job? = null

	override fun onCreate(savedInstanceState: Bundle?) {
		installSplashScreen().setKeepOnScreenCondition { !ready }
		enableEdgeToEdge()
		// The fragments belong to Svelte's tree, which starts again, so Android must not restore them.
		super.onCreate(null)
		history = savedInstanceState?.getString("history")
		if (savedInstanceState == null) link = intent.dataString
		root = FrameLayout(this).apply {
			// Otherwise Android gives the focus to the first field of the page.
			isFocusable = true
			isFocusableInTouchMode = true
			// With a hardware keyboard it would turn the whole page gray.
			if (Build.VERSION.SDK_INT >= 26) defaultFocusHighlightEnabled = false
		}
		setContentView(root)

		ViewCompat.setOnApplyWindowInsetsListener(root) { _, all ->
			val bars = all.getInsets(
				WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
			)
			val keyboard = all.getInsets(WindowInsetsCompat.Type.ime()).bottom
			// The page gets shorter above the keyboard, so what is at its bottom stays in sight.
			root.updatePadding(bottom = keyboard)
			keyboardOpen = keyboard > 0
			val density = resources.displayMetrics.density
			insets = mapOf(
				"top" to (bars.top / density).toInt(),
				"right" to (bars.right / density).toInt(),
				"bottom" to if (keyboard > 0) 0 else (bars.bottom / density).toInt(),
				"left" to (bars.left / density).toInt(),
			)
			updateProps()
			all
		}

		screenReader = ScreenReader(this) { view?.lynxContext?.uiBody }
		val isDebug = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
		if (isDebug) devServer = DevServer(this, root, ::load)
		root.post { devServer?.start() ?: load(null) }
	}

	internal fun hideSplash() {
		ready = true
	}

	/** Android lets nobody change the fragments of an app in the background, so this waits until it is back. */
	private fun load(server: String?) {
		loading?.cancel()
		loading = lifecycleScope.launch { lifecycle.withStarted { loadNow(server) } }
	}

	/** Shows the app from the start, from the development server's address or from the app itself. */
	private fun loadNow(server: String?) {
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
		val fresh = LynxViewBuilder()
			.addBehaviors(ELEMENTS)
			.setTemplateProvider(BundleProvider(applicationContext, server))
			.setEnableMTSModule(true)
			.apply {
				registerModule("Sveltynx", SveltynxModule::class.java)
				registerModule("SveltynxModules", LynxModules::class.java, freshModules)
			}
			.setFontScale(resources.configuration.fontScale)
			.build(this)
		fresh.addLynxViewClient(object : LynxViewClient() {
			override fun onFirstScreen() {
				ready = true
			}

			override fun onLoadFailed(message: String) {
				ready = true
				devServer?.showError("The app did not load", message)
			}

			override fun onReceivedError(error: LynxError) {
				ready = true
				if (error.level == LynxError.LEVEL_ERROR) devServer?.showError(error)
			}
		})
		fresh.updateGlobalProps(props() + mapOf("storage" to storage().all, "server" to server(),
			"history" to history, "link" to link))
		link = null
		view = fresh
		root.addView(fresh, 0, FrameLayout.LayoutParams(-1, -1))
		fresh.renderTemplateUrl(BUNDLE, "")
	}

	/** The website that answers `load` and `fetch`. While developing it is the one on the computer. */
	private fun server(): String = metaData(if (devServer != null) "dev.sveltynx.devServer" else "dev.sveltynx.server")

	internal fun metaData(name: String): String =
		packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA)
			.metaData?.getString(name).orEmpty()

	private fun props(): Map<String, Any?> {
		val chosen = storage().getString(SveltynxModule.COLOR_SCHEME, null) ?: "system"
		val night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
		val system = if (night == Configuration.UI_MODE_NIGHT_YES) "dark" else "light"
		return mapOf(
			"platform" to "android",
			"safeArea" to insets,
			"keyboard" to keyboardOpen,
			"colorSchemeChoice" to chosen,
			"colorScheme" to if (chosen == "system") system else chosen,
		)
	}

	internal fun updateProps() {
		val props = props()
		val bars = if (props["colorScheme"] == "dark") {
			SystemBarStyle.dark(Color.TRANSPARENT)
		} else {
			SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
		}
		enableEdgeToEdge(bars, bars)
		view?.updateGlobalProps(props)
	}

	override fun onConfigurationChanged(configuration: Configuration) {
		super.onConfigurationChanged(configuration)
		updateProps()
	}

	override fun onNewIntent(intent: Intent) {
		super.onNewIntent(intent)
		setIntent(intent)
		modules?.newIntent(intent)
		intent.dataString?.let { view?.updateGlobalProps(mapOf("openedLink" to it, "openedAt" to System.nanoTime().toString())) }
	}

	override fun onSaveInstanceState(state: Bundle) {
		super.onSaveInstanceState(state)
		state.putString("history", history)
	}

	override fun onStart() {
		super.onStart()
		view?.onEnterForeground()
		modules?.each(Module::onForeground)
	}

	override fun onStop() {
		modules?.each(Module::onBackground)
		view?.onEnterBackground()
		super.onStop()
	}

	override fun onDestroy() {
		screenReader?.stop()
		devServer?.stop()
		view?.destroy()
		modules?.destroy()
		super.onDestroy()
	}
}

private class BundleProvider(
	private val context: Context,
	private val server: String?,
) : AbsTemplateProvider() {
	override fun loadTemplate(url: String, callback: Callback) {
		thread {
			runCatching {
				val stream = if (server != null) java.net.URL("$server/$url").openStream() else context.assets.open(url)
				stream.use { it.readBytes() }
			}
				.onSuccess(callback::onSuccess)
				.onFailure { callback.onFailed(it.message) }
		}
	}
}
