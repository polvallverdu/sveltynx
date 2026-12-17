package dev.sveltynx.webbrowser

import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.browser.auth.AuthTabIntent
import androidx.core.content.IntentCompat
import androidx.lifecycle.Lifecycle

private const val BROWSER = "browser"
private const val SESSION = "session"
private const val IS_AUTH_TAB = "isAuthTab"
private const val IS_OPENED = "isOpened"

/** The redirect brings the app to the front before this, though some browsers close first. */
private const val PATIENCE = 400L

private val Context.tasks get() = getSystemService(ActivityManager::class.java).appTasks
private val ActivityManager.AppTask.isBrowser
	get() = runCatching { taskInfo?.baseIntent?.component?.className }.getOrNull() == BrowserActivity::class.java.name

/** The browser over the app, if it is open. */
internal fun Context.browserTask() = tasks.firstOrNull { it.isBrowser }

/**
 * Lies under the browser and cannot be seen. They are a task of their own: in the app's task, a tap on the
 * app's icon would close the browser, for example when the user comes back from reading a code in a mail.
 */
class BrowserActivity : ComponentActivity() {
	private var isOpened = false
	private val session get() = intent.getStringExtra(SESSION)
	private val authTab = AuthTabIntent.registerActivityResultLauncher(this) { result ->
		end(
			when (result.resultCode) {
				AuthTabIntent.RESULT_OK -> Answer("success", result.resultUri?.toString())
				AuthTabIntent.RESULT_VERIFICATION_FAILED, AuthTabIntent.RESULT_VERIFICATION_TIMED_OUT -> Answer(
					"error",
					"The browser could not check that the address to come back to belongs to this app. " +
						"Its website needs this app in /.well-known/assetlinks.json",
				)
				else -> Answer("cancel")
			},
		)
	}

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		isOpened = savedInstanceState?.getBoolean(IS_OPENED) == true
	}

	override fun onNewIntent(intent: Intent) {
		super.onNewIntent(intent)
		setIntent(intent)
		isOpened = false
	}

	override fun onResume() {
		super.onResume()
		// The browser is gone, unless its answer is on the way.
		if (isOpened) {
			window.decorView.postDelayed({
				if (lifecycle.currentState == Lifecycle.State.RESUMED) end(Answer("cancel"))
			}, PATIENCE)
			return
		}
		isOpened = true
		val browser = IntentCompat.getParcelableExtra(intent, BROWSER, Intent::class.java) ?: return end(Answer("cancel"))
		try {
			if (intent.getBooleanExtra(IS_AUTH_TAB, false)) authTab.launch(browser) else startActivity(browser)
		} catch (error: ActivityNotFoundException) {
			end(Answer("error", error.message))
		}
	}

	private fun end(answer: Answer) {
		if (isFinishing) return
		session?.let { AuthSession.finish(this, answer, it) }
		// Android may have closed the app, or the user may have come here from another one.
		tasks.firstOrNull { !it.isBrowser }?.moveToFront()
			?: packageManager.getLaunchIntentForPackage(packageName)?.let(::startActivity)
		finishAndRemoveTask()
	}

	override fun onSaveInstanceState(state: Bundle) {
		super.onSaveInstanceState(state)
		state.putBoolean(IS_OPENED, isOpened)
	}

	override fun onDestroy() {
		// Somebody else closed the task.
		if (isFinishing) session?.let { AuthSession.finish(this, Answer("cancel"), it) }
		super.onDestroy()
	}

	companion object {
		/** [session] is missing if the page is only to be read. */
		internal fun open(from: Context, browser: Intent, session: String?, isAuthTab: Boolean, isInRecents: Boolean) =
			from.startActivity(
				Intent(from, BrowserActivity::class.java)
					.putExtra(BROWSER, browser)
					.putExtra(SESSION, session)
					.putExtra(IS_AUTH_TAB, isAuthTab)
					.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
					.apply { if (!isInRecents) addFlags(Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS) },
			)
	}
}
