package dev.sveltynx.dev

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.SystemClock
import android.util.Log
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.core.view.ViewCompat
import com.lynx.tasm.LynxError
import dev.sveltynx.DevClient
import dev.sveltynx.DevHost
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONObject

private const val TAG = "sveltynx-dev"
private const val RECENT = "recent"

/**
 * The development app. It finds `sveltynx dev` on the computer, loads its bundle and loads it again
 * after each save. Without one it shows the launcher.
 */
internal class Client(internal val host: DevHost) : DevClient {
	private val activity = host.activity
	private val prefs = activity.getSharedPreferences("sveltynx-dev", Context.MODE_PRIVATE)
	internal val colors get() = Palette(activity.isDark)

	/** `http://localhost:8090`: what `adb reverse` leads to the computer, and what the bundle names its files with. */
	private val usual = activity.metaData("dev.sveltynx.devBundle").trimEnd('/')
	private val usualPort = URL(usual).port

	/** The bundle server in use, or null for the bundle inside the app. */
	@Volatile
	internal var address: String? = null
		private set

	@Volatile
	private var web: String? = null
	internal var name: String? = null
		private set

	/** Each connection has its own, so an old one stops listening. */
	@Volatile
	private var generation = 0

	@Volatile
	private var running = true

	@Volatile
	private var locating = false
	private var error: View? = null
	private var screen: View? = null
	internal val menu = Menu(this)
	private var loadStarted = 0L

	/** No error since the page was loaded, so a new build can go into it. Only on the UI thread. */
	private var isWhole = false
	private var updating = 0
	private val tooLong = Runnable { updating = 0; reload() }
	internal var loadTime = 0L
		private set

	override val server: String get() = web ?: activity.metaData("dev.sveltynx.devServer")

	override fun start() {
		Inspector.apply(activity)
		val linked = linkOf(activity.intent)
		if (linked != null) open(linked) else findServer()
	}

	/** The last server, then the one over USB. The launcher, if neither answers. */
	private fun findServer() {
		val tries = (recent().map { it.getString("url") }.take(1) + usual).distinct()
		thread(name = TAG) {
			for (url in tries) {
				val manifest = manifestOf(url) ?: continue
				onUi { connect(url, manifest, force = false) }
				return@thread
			}
			onUi { showLauncher(null) }
		}
	}

	/** Connects to a server that a link, a scan or the address field gave. */
	internal fun open(url: String) {
		showBusy(url)
		thread(name = TAG) {
			val manifest = manifestOf(url)
			onUi {
				if (manifest != null) connect(url, manifest, force = false)
				else showLauncher(
					"No answer from $url. Is \"sveltynx dev\" running, and is the phone on the same Wi-Fi as the computer?",
				)
			}
		}
	}

	private fun manifestOf(url: String): JSONObject? = runCatching {
		val connection = URL("$url/__sveltynx/manifest").openConnection() as HttpURLConnection
		connection.connectTimeout = 1500
		connection.readTimeout = 3000
		connection.inputStream.bufferedReader().use { JSONObject(it.readText()) }
	}.onFailure { Log.i(TAG, "$url: ${it.message}") }.getOrNull()

	/** The packages with native code that `sveltynx android` built the app with. */
	private fun appPackages(): Map<String, String> {
		val id = activity.resources.getIdentifier("sveltynx_native_packages", "string", activity.packageName)
		return if (id == 0) emptyMap() else parsePackages(activity.getString(id))
	}

	private fun connect(url: String, manifest: JSONObject, force: Boolean) {
		val project = manifest.optJSONObject("packages")?.optJSONObject("android")?.toStringMap().orEmpty()
		val mismatch = compare(appPackages(), project)
		if (mismatch.missing.isNotEmpty() && !force) return showMismatch(url, manifest, mismatch)
		hideScreen()
		val at = URL(url)
		address = url
		name = manifest.optString("name").ifEmpty { null }
		web = "${at.protocol}://${at.host}:${manifest.optInt("web", 5173)}"
		remember(url, name)
		if (mismatch.changed.isNotEmpty()) {
			Toast.makeText(activity, "Built with other versions: ${mismatch.changed.joinToString()}", Toast.LENGTH_LONG).show()
		}
		listen(url, ++generation)
	}

	/** The server says `built` when the phone connects and after each build, or sends the error. */
	private fun listen(url: String, mine: Int) = thread(name = TAG) {
		var loaded = false
		while (running && mine == generation) {
			runCatching {
				val connection = URL("$url/__sveltynx/events").openConnection() as HttpURLConnection
				connection.connectTimeout = 1500
				connection.inputStream.bufferedReader().useLines { lines ->
					for (line in lines) {
						if (!running || mine != generation) return@useLines
						if (!line.startsWith("data: ")) continue
						val event = JSONObject(line.removePrefix("data: "))
						when (event.getString("type")) {
							"built" -> {
								val isFirst = !loaded
								loaded = true
								val hash = event.optString("hash")
								onUi { if (mine == generation) { hideError(); if (isFirst) reload() else update(hash) } }
							}
							"error" -> onUi { showError("The app did not build", event.getString("message")) }
						}
					}
				}
			}
			if (running && mine == generation) Thread.sleep(1000)
		}
	}

	override fun reload() {
		hideError()
		host.root.removeCallbacks(tooLong)
		updating = 0
		isWhole = address != null
		host.load(address)
	}

	/**
	 * After a save: asks the page to put the changed components in itself (`hot.ts` in the
	 * `sveltynx` package). It answers with [updated], or the app loads it again.
	 */
	private fun update(hash: String) {
		val url = address
		if (hash.isEmpty() || !isWhole || url == null || !activity.sendToPage("sveltynx:hot", hash, url)) return reload()
		updating++
		host.root.removeCallbacks(tooLong)
		host.root.postDelayed(tooLong, 5000)
	}

	/** Called from JavaScript's thread. */
	override fun updated(done: Boolean) = onUi {
		if (updating == 0) return@onUi
		if (!done) return@onUi reload()
		if (--updating == 0) host.root.removeCallbacks(tooLong)
	}

	/** The launcher. Whatever was loaded stops reloading. */
	internal fun goHome() {
		generation++
		address = null
		showLauncher(null)
	}

	/** The bundle that the app was built with. */
	internal fun openInside() {
		generation++
		isWhole = false
		address = null
		web = null
		name = null
		hideScreen()
		host.load(null)
	}

	override fun stop() {
		running = false
		menu.stop()
	}

	override fun redirect(url: String): String? {
		val base = address ?: return null
		if (base == usual || !url.startsWith("$usual/")) return null
		return base + url.removePrefix(usual)
	}

	override fun onLoad() {
		loadStarted = SystemClock.elapsedRealtime()
	}

	override fun onFirstScreen() {
		if (loadStarted > 0) loadTime = SystemClock.elapsedRealtime() - loadStarted
		menu.onFirstScreen()
	}

	override fun onLink(intent: Intent): Boolean {
		val url = linkOf(intent) ?: return false
		open(url)
		return true
	}

	private fun linkOf(intent: Intent?): String? {
		val data = intent?.data ?: return null
		if (data.scheme != "sveltynx-dev") return null
		return parseAddress(data.toString(), usualPort)
	}

	override fun onTouch(event: MotionEvent) = menu.onTouch(event)

	override fun onMenuKey(): Boolean {
		menu.show()
		return true
	}

	override fun onForeground() = menu.onForeground()

	override fun onBackground() = menu.onBackground()

	internal fun copyAddress() {
		val text = address ?: return
		val clipboard = activity.getSystemService(ClipboardManager::class.java)
		clipboard.setPrimaryClip(ClipData.newPlainText("sveltynx dev", text))
	}

	private fun recent(): List<JSONObject> = runCatching {
		val list = JSONArray(prefs.getString(RECENT, "[]"))
		(0 until list.length()).map(list::getJSONObject)
	}.getOrDefault(emptyList())

	private fun remember(url: String, name: String?) {
		val list = listOf(JSONObject().put("url", url).put("name", name ?: url)) +
			recent().filter { it.getString("url") != url }
		prefs.edit().putString(RECENT, JSONArray(list.take(5)).toString()).apply()
	}

	private fun onUi(action: () -> Unit) = activity.runOnUiThread { if (running) action() }

	private fun show(view: View) {
		hideScreen()
		activity.hideSplash()
		screen = view
		host.root.addView(view, ViewGroup.LayoutParams(-1, -1))
		// It came after the window's insets did.
		ViewCompat.requestApplyInsets(view)
	}

	private fun hideScreen() {
		screen?.let(host.root::removeView)
		screen = null
	}

	private fun showBusy(url: String) = show(
		activity.page(colors) {
			label("Connecting", colors.text, 24f, bold = true, top = 0)
			label(url, colors.muted, mono = true)
		},
	)

	@SuppressLint("SetTextI18n")
	internal fun showLauncher(problem: String?) {
		val title = activity.applicationInfo.loadLabel(activity.packageManager).toString()
		lateinit var field: EditText
		show(
			activity.page(colors) {
				label(title, colors.text, 26f, bold = true, top = 0)
				label("Development build", colors.muted)
				if (problem != null) label(problem, colors.warning, top = 16)
				val list = recent()
				if (list.isNotEmpty()) {
					label("Recent", colors.muted, 13f, bold = true, top = 24)
					for (item in list) {
						val url = item.getString("url")
						button(item.optString("name", url), colors, detail = url) { open(url) }
					}
				}
				label("Connect", colors.muted, 13f, bold = true, top = 24)
				val scanner = CodeScanner.find()
				if (scanner != null) {
					button("Scan a QR code", colors, primary = true) { scan(scanner) }
				} else {
					label(
						"Scan the code that \"sveltynx dev\" prints with the phone's camera app. Add @sveltynx/camera to the project to scan here.",
						colors.muted,
					)
				}
				field = EditText(context).apply {
					hint = "192.168.1.20:8090"
					setSingleLine()
					setTextColor(colors.text)
					setHintTextColor(colors.muted)
					imeOptions = EditorInfo.IME_ACTION_GO
					inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_URI
					contentDescription = "Address of sveltynx dev"
					setOnEditorActionListener { _, _, _ -> connectTo(text.toString()); true }
				}
				addView(field, field.margins(10))
				button("Connect", colors) { connectTo(field.text.toString()) }
				label("Other", colors.muted, 13f, bold = true, top = 24)
				button("The bundle inside the app", colors, detail = "As it was built, without a computer") { openInside() }
				label(
					"Run \"sveltynx dev\" on the computer. The phone needs the same Wi-Fi, or a USB cable. Shake the phone, or press with three fingers, for the menu.",
					colors.muted,
					13f,
					top = 24,
				)
			},
		)
	}

	private fun connectTo(text: String) {
		val url = parseAddress(text, usualPort)
		if (url == null) {
			Toast.makeText(activity, "That is not an address, such as 192.168.1.20:8090", Toast.LENGTH_SHORT).show()
			return
		}
		open(url)
	}

	private fun scan(scanner: CodeScanner) {
		scanner.scan(activity, host.root) { text, problem ->
			onUi {
				val url = text?.let { parseAddress(it, usualPort) }
				when {
					url != null -> open(url)
					text != null -> showLauncher("The code holds \"$text\", which is not the address of \"sveltynx dev\".")
					problem != null -> showLauncher(problem)
				}
			}
		}
	}

	private fun showMismatch(url: String, manifest: JSONObject, mismatch: Mismatch) {
		val project = manifest.optString("name", url)
		show(
			activity.page(colors) {
				label("Build the app again", colors.text, 26f, bold = true, top = 0)
				label(
					"$project uses native code that this build of the app does not have:",
					colors.text,
					top = 16,
				)
				for (name in mismatch.missing) label("• $name", colors.warning, mono = true)
				if (mismatch.changed.isNotEmpty()) {
					label("And has other versions of:", colors.text, top = 16)
					for (line in mismatch.changed) label("• $line", colors.muted, mono = true)
				}
				label("On the computer, run:", colors.text, top = 16)
				label("sveltynx android", colors.text, mono = true)
				label("Until then, what uses that code fails.", colors.muted, 13f, top = 16)
				button("Open anyway", colors, primary = true) { connect(url, manifest, force = true) }
				button("Back", colors) { showLauncher(null) }
			},
		)
	}

	/** Asks the server where in the source an error was, since the bundle is one long file. */
	override fun showError(error: LynxError) {
		onUi { isWhole = false }
		// One mistake makes more of them, and the first is the one to fix.
		if (this.error != null || locating) return
		val raw = readable(error)
		val url = address
		locating = true
		onUi { showError("Error", raw); locating = false }
		if (url == null) return
		thread(name = TAG) {
			runCatching {
				val connection = URL("$url/__sveltynx/stack").openConnection() as HttpURLConnection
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

	/** Red, with the message, and buttons to reload, close it, or copy it. */
	override fun showError(title: String, message: String) {
		hideError()
		activity.hideSplash()
		val red = Color.rgb(0x8f, 0x1d, 0x1d)
		val view = activity.page(colors) {
			label(title, Color.WHITE, 22f, bold = true, top = 0)
			label(message, Color.WHITE, 13f, mono = true, top = 16)
			label("It loads again when you save.", Color.rgb(0xff, 0xd0, 0xd0), 13f, top = 16)
			val row = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }
			addView(row, row.margins(8))
			val buttons = Palette(dark = true)
			for ((text, action) in listOf<Pair<String, () -> Unit>>(
				"Reload" to ::reload,
				"Dismiss" to ::hideError,
				"Copy" to {
					val clipboard = activity.getSystemService(ClipboardManager::class.java)
					clipboard.setPrimaryClip(ClipData.newPlainText(title, message))
				},
			)) {
				val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
				column.button(text, buttons) { action() }
				row.addView(column, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = context.dp(8) })
			}
		}.apply {
			setBackgroundColor(red)
			contentDescription = title
		}
		error = view
		host.root.addView(view, ViewGroup.LayoutParams(-1, -1))
		ViewCompat.requestApplyInsets(view)
	}

	private fun hideError() {
		error?.let(host.root::removeView)
		error = null
	}
}
