package dev.sveltynx.notifications

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject

internal const val ACTION = "dev.sveltynx.notifications.ACTION"
internal const val DISMISSED = "dev.sveltynx.notifications.DISMISSED"

/** Wakes up for the alarms, after a restart, and for the buttons that do not open the app. */
class NotificationReceiver : BroadcastReceiver() {
	override fun onReceive(context: Context, intent: Intent) {
		when (intent.action) {
			ALARM -> {
				val request = Schedule(context).ring(intent.data?.schemeSpecificPart ?: return) ?: return
				val showing = Inbox.arrive(context, request) ?: return
				val result = goAsync()
				showing.invokeOnCompletion { result.finish() }
			}
			ACTION -> respond(context, intent)
			DISMISSED -> Presenter(context).tidyGroups(intent.data?.schemeSpecificPart)
			else -> {
				val result = goAsync()
				CoroutineScope(Dispatchers.IO).launch {
					try {
						Schedule(context).restore()
					} finally {
						result.finish()
					}
				}
			}
		}
	}
}

/**
 * Takes a tap and opens the app. Were the tap in the app's own intent, Android would give it again
 * each time it brings the app back.
 */
class TapActivity : Activity() {
	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		respond(this, intent)
		packageManager.getLaunchIntentForPackage(packageName)?.let(::startActivity)
		finish()
	}
}

private fun respond(context: Context, intent: Intent) {
	val request = Request(JSONObject(intent.getStringExtra(REQUEST) ?: return))
	val text = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(TEXT)?.toString()
	val response = mapOf(
		"actionIdentifier" to (intent.getStringExtra(ACTION) ?: DEFAULT_ACTION),
		"notification" to Inbox.describe(request, intent.getLongExtra(DATE, 0)),
	)
	// Otherwise its text field would turn forever.
	if (text != null) NotificationManagerCompat.from(context).cancel(request.id, 0)
	Inbox.respond(if (text == null) response else response + ("userText" to text))
}
