package dev.sveltynx

import android.app.Application
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.view.MotionEvent
import android.widget.FrameLayout
import com.lynx.tasm.LynxError

/**
 * The development app: the launcher, the developer menu and the error screen. Its code is in the
 * `debug` source set, so a release build has none of it and [devClient] gives null there.
 */
internal interface DevClient {
	/** Finds the server to load from, or shows the launcher. */
	fun start()

	fun reload()

	/** The page's answer after it was asked to put a new build in itself (`hot.ts`). */
	fun updated(done: Boolean)

	fun stop()

	/** The website that answers `load` and `fetch`: the one on the computer. */
	val server: String

	/** The bundle's own address for a file, where it differs on this network. */
	fun redirect(url: String): String?

	fun showError(error: LynxError)

	fun showError(title: String, message: String)

	fun onLoad()

	fun onFirstScreen()

	/** A `sveltynx-dev://` link. True when it was one. */
	fun onLink(intent: Intent): Boolean

	fun onTouch(event: MotionEvent)

	/** True when the key opened the menu. */
	fun onMenuKey(): Boolean

	fun onForeground()

	fun onBackground()
}

/** What the debug source set gives to the activity. */
internal class DevHost(
	val activity: SveltynxActivity,
	val root: FrameLayout,
	/** Loads the bundle from a server, or the one inside the app for null. */
	val load: (String?) -> Unit,
)

internal fun devClient(host: DevHost): DevClient? = runCatching {
	Class.forName("dev.sveltynx.dev.Client").getDeclaredConstructor(DevHost::class.java)
		.newInstance(host) as DevClient
}.getOrNull()

/** Before Lynx starts: the inspector has to be set up first. Nothing in a release build. */
internal fun prepareDevTools(app: Application) {
	if (app.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return
	runCatching {
		Class.forName("dev.sveltynx.dev.Inspector").getMethod("prepare", Application::class.java).invoke(null, app)
	}
}
