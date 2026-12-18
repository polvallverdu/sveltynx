package dev.sveltynx

import android.annotation.SuppressLint
import android.graphics.Color
import android.graphics.Typeface
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ScrollView
import android.widget.TextView
import com.lynx.tasm.LynxError
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import org.json.JSONObject

/**
 * In a debug app, shows the bundle of `sveltynx dev`. After each save the page puts the changed
 * components in itself (`hot.ts` in the `sveltynx` package), or the app loads it again. Without
 * that server, the app shows the bundle it was built with.
 */
internal class DevServer(
	private val activity: SveltynxActivity,
	private val root: FrameLayout,
	private val load: (String?) -> Unit,
) {
	private val address = activity.metaData("dev.sveltynx.devBundle")
	private var error: ScrollView? = null

	@Volatile
	private var locating = false

	@Volatile
	private var running = true

	/** No error since the page was loaded, so a change can go into it. Only on the UI thread. */
	private var isWhole = false
	private var updating = 0
	private val tooLong = Runnable { updating = 0; reload() }

	fun start() {
		thread(name = "sveltynx-dev") {
			var loaded = false
			while (running) {
				runCatching {
					listen { hash ->
						val isFirst = !loaded
						onUi { hideError(); if (isFirst) reload() else update(hash) }
						loaded = true
					}
				}
				if (!loaded) onUi { load(null) }
				loaded = true
				if (running) Thread.sleep(1000)
			}
		}
	}

	fun reload() {
		root.removeCallbacks(tooLong)
		updating = 0
		isWhole = true
		load(address)
	}

	/** Asks the page to put the new build in. It answers with `updated`, or the app loads it again. */
	private fun update(hash: String) {
		if (hash.isEmpty() || !isWhole || !activity.sendToPage("sveltynx:hot", hash, address)) return reload()
		updating++
		root.removeCallbacks(tooLong)
		root.postDelayed(tooLong, 5000)
	}

	/** The page's answer. Called from JavaScript's thread. */
	fun updated(done: Boolean) = onUi {
		if (updating == 0) return@onUi
		if (!done) return@onUi reload()
		if (--updating == 0) root.removeCallbacks(tooLong)
	}

	fun stop() {
		running = false
	}

	private fun onUi(action: () -> Unit) = activity.runOnUiThread { if (running) action() }

	/** The server says `built` when it starts listening and after each build, or sends the error. */
	private fun listen(onBuilt: (hash: String) -> Unit) {
		val connection = URL("$address/__sveltynx/events").openConnection() as HttpURLConnection
		connection.connectTimeout = 1000
		connection.inputStream.bufferedReader().useLines { lines ->
			for (line in lines) {
				if (!running) return
				if (!line.startsWith("data: ")) continue
				val event = JSONObject(line.removePrefix("data: "))
				when (event.getString("type")) {
					"built" -> onBuilt(event.optString("hash"))
					"error" -> onUi { showError("The app did not build", event.getString("message")) }
				}
			}
		}
	}

	/** Asks the server where in the source an error was, since the bundle is one long file. */
	fun showError(error: LynxError) {
		onUi { isWhole = false }
		// One mistake makes more of them, and the first is the one to fix.
		if (this.error != null || locating) return
		val raw = readable(error)
		locating = true
		onUi { showError("Error", raw); locating = false }
		thread {
			runCatching {
				val connection = URL("$address/__sveltynx/stack").openConnection() as HttpURLConnection
				connection.connectTimeout = 1000
				connection.requestMethod = "POST"
				connection.doOutput = true
				connection.outputStream.use { it.write(raw.toByteArray()) }
				connection.inputStream.bufferedReader().readText()
			}.onSuccess { onUi { showError("Error", it) } }
		}
	}

	/** The engine wraps the message and the stack in two layers of JSON. */
	private fun readable(error: LynxError): String {
		val message = error.msg.orEmpty()
		return runCatching {
			val inner = JSONObject(message).getString("error")
			runCatching {
				val raw = JSONObject(inner).getJSONObject("rawError")
				raw.getString("message").replace(Regex("^QuickContext::\\w+\\(\\) exception!!!\\s*|main-thread\\.js exception: "), "").trim() +
					"\n" + raw.optString("stack").removePrefix("backtrace:")
			}.getOrDefault(inner)
		}.getOrDefault(message)
	}

	@SuppressLint("SetTextI18n")
	fun showError(title: String, message: String) {
		hideError()
		activity.hideSplash()
		val density = activity.resources.displayMetrics.density
		val text = TextView(activity).apply {
			text = "$title\n\n$message\n\nTap to close. It reloads when you save."
			typeface = Typeface.MONOSPACE
			textSize = 13f
			setTextColor(Color.WHITE)
			val side = (20 * density).toInt()
			setPadding(side, (64 * density).toInt(), side, (64 * density).toInt())
			setOnClickListener { hideError() }
		}
		error = ScrollView(activity).apply {
			setBackgroundColor(Color.rgb(0x8f, 0x1d, 0x1d))
			isFillViewport = true
			addView(text)
			contentDescription = title
		}
		root.addView(error, ViewGroup.LayoutParams(-1, -1))
	}

	private fun hideError() {
		error?.let(root::removeView)
		error = null
	}
}
