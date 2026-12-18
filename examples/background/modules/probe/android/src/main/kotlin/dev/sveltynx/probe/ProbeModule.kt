package dev.sveltynx.probe

import android.content.Context
import android.os.Process
import android.os.SystemClock
import android.util.Log
import androidx.core.content.edit
import dev.sveltynx.Module

/** What tasks leave for the page's checks to find, in a file that both see. */
class ProbeModule : Module() {
	private val notes get() = context.getSharedPreferences("probe", Context.MODE_PRIVATE)

	init {
		function("set") { args -> notes.edit(commit = true) { putString(args.string(0), args.string(1)) } }
		function("get") { args -> notes.getString(args.string(0), null) }
		function("clear") { notes.edit(commit = true) { clear() } }
		function("log") { args -> Log.i("sveltynx-probe", args.string(0)) }
		/** Milliseconds since Android started the app's process. */
		function("sinceStart") { SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime() }
		function("hasPage") { !isInBackgroundTask }
	}
}
