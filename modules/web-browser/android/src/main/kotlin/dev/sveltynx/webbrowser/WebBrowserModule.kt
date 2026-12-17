package dev.sveltynx.webbrowser

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.browser.auth.AuthTabColorSchemeParams
import androidx.browser.auth.AuthTabIntent
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsService
import androidx.browser.customtabs.CustomTabsServiceConnection
import androidx.browser.customtabs.CustomTabsSession
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withTimeoutOrNull

/** What sveltynx.config.js calls `scheme`. */
internal fun Context.appScheme(): String =
	packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA)
		.metaData?.getString("dev.sveltynx.scheme").orEmpty()

/** A link that only browsers open. */
private val ANY_PAGE = Intent(Intent.ACTION_VIEW, Uri.parse("https://")).addCategory(Intent.CATEGORY_BROWSABLE)

class WebBrowserModule : Module() {
	private val main = Handler(Looper.getMainLooper())
	private var warm: Warm? = null

	/** The browser is a window over the app, so whoever comes back to the app finds it open. */
	private val showBrowser = Runnable { context.browserTask()?.moveToFront() }

	init {
		function("scheme") { context.appScheme() }

		asyncFunction("openBrowser", Dispatchers.Main) { args ->
			val url = page(args.string(0))
			val options = args.options(1)
			if (AuthSession.isAwaited) return@asyncFunction mapOf("type" to "locked")
			val intent = browser(url, options)
			close()
			if (options.booleanOrNull("createTask") == false) {
				activity.startActivity(intent)
			} else if (options.booleanOrNull("useProxyActivity") == false) {
				if (options.booleanOrNull("showInRecents") != true) intent.addFlags(Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS)
				activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
			} else {
				BrowserActivity.open(activity, intent, null, false, options.booleanOrNull("showInRecents") == true)
			}
			mapOf("type" to "opened")
		}

		asyncFunction("openAuthSession", Dispatchers.Main) { args ->
			val url = page(args.string(0))
			val redirect = args.stringOrNull(1)?.also(::checkRedirect)
			val options = args.options(2)
			if (options["additionalHeaderFields"] != null) throw ModuleError(
				"ERR_UNAVAILABLE", "The browsers of Android take no headers for the page they open",
			)
			if (AuthSession.isAwaited) return@asyncFunction mapOf("type" to "locked")
			val authTab = authTab(url, redirect, options)
			val intent = authTab ?: browser(url, options)
			close()
			val session = AuthSession.start(context, redirect)
			BrowserActivity.open(activity, intent, session, authTab != null, options.booleanOrNull("showInRecents") == true)
			answer(AuthSession.await())
		}

		asyncFunction("pendingAuthSession", Dispatchers.Main) {
			if (AuthSession.isAwaited) return@asyncFunction null
			AuthSession.take(context)?.let { return@asyncFunction answer(it) }
			if (!AuthSession.isPending(context)) return@asyncFunction null
			// The app started again, and the user is not done in the browser.
			if (context.browserTask() == null) {
				AuthSession.forget(context)
				return@asyncFunction null
			}
			main.postDelayed(showBrowser, 100)
			answer(AuthSession.await())
		}

		function("dismissBrowser") { if (!AuthSession.isPending(context)) close() }
		function("dismissAuthSession") {
			if (AuthSession.isPending(context)) {
				AuthSession.finish(context, Answer("dismiss"))
				close()
			}
		}

		asyncFunction("browsers") {
			val all = context.packageManager.queryIntentActivities(ANY_PAGE, PackageManager.MATCH_ALL)
				.map { it.activityInfo.packageName }.distinct().filter(::hasCustomTabs)
			mapOf(
				"browserPackages" to all,
				"servicePackages" to services(),
				"defaultBrowserPackage" to defaultBrowser(),
				"preferredBrowserPackage" to CustomTabsClient.getPackageName(context, all),
			)
		}
		asyncFunction("warmUp", Dispatchers.Main) { args -> warm(args.stringOrNull(0))?.let(::service) }
		asyncFunction("mayInitWithUrl", Dispatchers.Main) { args ->
			val url = page(args.string(0))
			warm(args.stringOrNull(1))?.let {
				it.session?.mayLaunchUrl(url, null, null)
				service(it)
			}
		}
		function("coolDown") { args ->
			warm?.takeIf { it.name == (args.stringOrNull(0) ?: it.name) }?.let {
				cool()
				service(it)
			}
		}
	}

	override fun onForeground() {
		main.postDelayed(showBrowser, 100)
	}

	override fun onBackground() = main.removeCallbacks(showBrowser)

	/** The user followed a link to a screen of this app, so that is what they want to see. */
	override fun onNewIntent(intent: Intent) {
		if (intent.data == null) return
		main.removeCallbacks(showBrowser)
		if (!AuthSession.isPending(context)) close()
	}

	override fun onDestroy() {
		main.removeCallbacks(showBrowser)
		cool()
	}

	private fun close() = context.browserTask()?.finishAndRemoveTask()

	private fun answer(answer: Answer): Map<String, Any?> {
		if (answer.type == "error") throw ModuleError("ERR_WEB_BROWSER", answer.url ?: "The browser did not open")
		return if (answer.url == null) mapOf("type" to answer.type) else mapOf("type" to answer.type, "url" to answer.url)
	}

	private fun page(url: String): Uri = Uri.parse(url).also {
		if (it.scheme?.lowercase() !in listOf("http", "https")) throw ModuleError(
			"ERR_INVALID_ARGUMENT", "The browser opens addresses that start with https:// or http://, and not \"$url\"",
		)
	}

	/** Otherwise the browser would never come back, and nobody would know why. */
	private fun checkRedirect(redirect: String) {
		val uri = Uri.parse(redirect)
		if (uri.scheme == "http" || uri.scheme == "https") return
		val link = Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(context.packageName)
		if (link.resolveActivity(context.packageManager) == null) throw ModuleError(
			"ERR_INVALID_ARGUMENT",
			"\"$redirect\" does not open this app, as its scheme is ${context.appScheme()}. Use makeRedirectUri, or " +
				"change \"scheme\" in sveltynx.config.js and build the app again",
		)
	}

	private fun services() = context.packageManager
		.queryIntentServices(Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION), PackageManager.MATCH_ALL)
		.map { it.serviceInfo.packageName }.distinct()

	private fun hasCustomTabs(name: String) = name in services()

	private fun defaultBrowser(): String? = context.packageManager
		.resolveActivity(ANY_PAGE, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
		// Android's own question which browser to use.
		?.takeUnless { it == "android" }

	/** The user's browser if it has Custom Tabs, or else another one that has them, or null. */
	private fun customTabs(options: Options): String? {
		val wanted = options.stringOrNull("browserPackage")
		if (wanted != null) return wanted.takeIf(::hasCustomTabs)
		return CustomTabsClient.getPackageName(context, services())
	}

	/**
	 * A tab that gives its answer only to the app that opened it. With other tabs the answer is a link, and
	 * another app may say that it opens those too.
	 */
	private fun authTab(url: Uri, redirect: String?, options: Options): Intent? {
		val name = customTabs(options)?.takeIf { CustomTabsClient.isAuthTabSupported(context, it) } ?: return null
		val comesBackTo = redirect?.let(Uri::parse)
		// A browser only comes back to a page of a website that says it belongs to the app.
		if (comesBackTo?.scheme == "http") return null
		val colors = AuthTabColorSchemeParams.Builder()
		color(options, "toolbarColor")?.let(colors::setToolbarColor)
		val builder = AuthTabIntent.Builder().setDefaultColorSchemeParams(colors.build())
		if (isPrivate(name, options)) builder.setEphemeralBrowsingEnabled(true)
		return builder.build().intent.setPackage(name).setData(url).apply {
			if (comesBackTo?.scheme == "https") {
				putExtra(AuthTabIntent.EXTRA_HTTPS_REDIRECT_HOST, comesBackTo.host)
				putExtra(AuthTabIntent.EXTRA_HTTPS_REDIRECT_PATH, comesBackTo.path.orEmpty())
			} else {
				putExtra(AuthTabIntent.EXTRA_REDIRECT_SCHEME, comesBackTo?.scheme ?: context.appScheme())
			}
		}
	}

	private fun isPrivate(name: String, options: Options) =
		options.booleanOrNull("preferEphemeralSession") == true &&
			CustomTabsClient.isEphemeralBrowsingSupported(context, name)

	/** Always says which browser, as this app itself may open links to its website. */
	private fun browser(url: Uri, options: Options): Intent {
		val name = customTabs(options)
		if (name == null) {
			val plain = options.stringOrNull("browserPackage") ?: defaultBrowser()
				?: context.packageManager.queryIntentActivities(ANY_PAGE, PackageManager.MATCH_ALL)
					.firstOrNull()?.activityInfo?.packageName
				?: throw ModuleError("ERR_NO_BROWSER", "This phone has no browser")
			return Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(plain).also {
				if (it.resolveActivity(context.packageManager) == null)
					throw ModuleError("ERR_NO_BROWSER", "This phone does not have the browser $plain")
			}
		}
		val colors = CustomTabColorSchemeParams.Builder()
		color(options, "toolbarColor")?.let(colors::setToolbarColor)
		color(options, "secondaryToolbarColor")?.let(colors::setSecondaryToolbarColor)
		return CustomTabsIntent.Builder(warm?.takeIf { it.name == name }?.session)
			.setDefaultColorSchemeParams(colors.build())
			.setShowTitle(options.booleanOrNull("showTitle") == true)
			.setUrlBarHidingEnabled(options.booleanOrNull("enableBarCollapsing") == true)
			.setShareState(
				if (options.booleanOrNull("enableDefaultShareMenuItem") == true) CustomTabsIntent.SHARE_STATE_ON
				else CustomTabsIntent.SHARE_STATE_OFF,
			)
			.apply { if (isPrivate(name, options)) setEphemeralBrowsingEnabled(true) }
			.build().intent.setPackage(name).setData(url)
	}

	private fun color(options: Options, name: String): Int? = options.stringOrNull(name)?.let {
		runCatching { Color.parseColor(it) }.getOrNull()
			?: throw ModuleError("ERR_INVALID_ARGUMENT", "\"$it\" is not a color such as #RRGGBB")
	}

	/** Keeps a browser started, so that its tab opens sooner. */
	private inner class Warm(val name: String) : CustomTabsServiceConnection() {
		val isReady = CompletableDeferred<Unit>()
		var session: CustomTabsSession? = null

		override fun onCustomTabsServiceConnected(component: ComponentName, client: CustomTabsClient) {
			client.warmup(0)
			session = client.newSession(null)
			isReady.complete(Unit)
		}

		override fun onServiceDisconnected(component: ComponentName) {
			session = null
		}
	}

	private suspend fun warm(wanted: String?): Warm? {
		val name = wanted?.takeIf(::hasCustomTabs) ?: CustomTabsClient.getPackageName(context, services()) ?: return null
		val found = warm?.takeIf { it.name == name } ?: run {
			cool()
			Warm(name).takeIf { CustomTabsClient.bindCustomTabsService(context, name, it) }?.also { warm = it }
		} ?: return null
		withTimeoutOrNull(5000) { found.isReady.await() }
		return found
	}

	private fun cool() {
		warm?.let(context::unbindService)
		warm = null
	}

	private fun service(warm: Warm) = mapOf("servicePackage" to warm.name)
}
