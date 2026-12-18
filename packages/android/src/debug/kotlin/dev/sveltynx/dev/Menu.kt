package dev.sveltynx.dev

import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.FrameMetrics
import android.view.Gravity
import android.view.MotionEvent
import android.view.Window
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.sqrt

/** The developer menu, and what opens it: a shake, a long press with three fingers, the menu key. */
internal class Menu(private val client: Client) : SensorEventListener {
	private val activity get() = client.host.activity
	private val handler = Handler(Looper.getMainLooper())
	private var dialog: AlertDialog? = null
	private val longPress = Runnable { show() }
	private var isPressing = false
	private var shakes = 0
	private var firstShake = 0L
	private var lastOpened = 0L
	private var performance: Performance? = null

	/** An item of the menu. Unless [collapses], the menu opens again after it. */
	class Item(val name: String, val collapses: Boolean = true, val action: () -> Unit)

	/** The page's own items, from `registerDevMenuItems`. */
	var own: List<Item> = emptyList()

	fun show() {
		if (dialog?.isShowing == true || activity.isFinishing) return
		lastOpened = SystemClock.elapsedRealtime()
		val items = buildList {
			add(Item("Reload", action = client::reload))
			add(Item("Go home", action = client::goHome))
			add(Item(if (performance == null) "Show performance" else "Hide performance", action = ::togglePerformance))
			if (Inspector.isAvailable) {
				val name = if (Inspector.isOn(activity)) "Turn the inspector off" else "Turn the inspector on"
				add(Item(name) {
					Inspector.toggle(activity)
					client.reload()
				})
			}
			if (client.address != null) add(Item("Copy the address", action = client::copyAddress))
			addAll(own)
		}
		val where = client.address?.let { "${client.name ?: "sveltynx dev"} · $it" } ?: "The bundle inside the app"
		dialog = AlertDialog.Builder(activity)
			.setTitle(where)
			.setItems(items.map { it.name }.toTypedArray()) { _, index ->
				val item = items[index]
				item.action()
				if (!item.collapses) handler.post(::show)
			}
			.setNegativeButton("Close", null)
			.show()
	}

	fun close() {
		dialog?.dismiss()
		dialog = null
	}

	fun onTouch(event: MotionEvent) {
		when (event.actionMasked) {
			MotionEvent.ACTION_POINTER_DOWN -> if (event.pointerCount == 3 && !isPressing) {
				isPressing = true
				handler.postDelayed(longPress, 800)
			}
			MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
				isPressing = false
				handler.removeCallbacks(longPress)
			}
		}
	}

	fun onForeground() {
		val sensors = activity.getSystemService(Context.SENSOR_SERVICE) as SensorManager
		sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let {
			sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_UI)
		}
		performance?.start()
	}

	fun onBackground() {
		(activity.getSystemService(Context.SENSOR_SERVICE) as SensorManager).unregisterListener(this)
		performance?.stop()
	}

	fun onFirstScreen() = performance?.update()

	fun stop() {
		onBackground()
		close()
	}

	/** Three strong moves within a second are a shake. */
	override fun onSensorChanged(event: SensorEvent) {
		val (x, y, z) = event.values
		val force = sqrt(x * x + y * y + z * z) / SensorManager.GRAVITY_EARTH
		if (force < 2.5f) return
		val now = SystemClock.elapsedRealtime()
		if (now - firstShake > 1000) {
			firstShake = now
			shakes = 0
		}
		if (++shakes >= 3 && now - lastOpened > 2000) {
			shakes = 0
			show()
		}
	}

	override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

	private fun togglePerformance() {
		val shown = performance
		if (shown != null) {
			shown.remove()
			performance = null
		} else {
			performance = Performance(client).also { it.start() }
		}
	}
}

/**
 * A bar at the top: the frames drawn in the last second, the slowest of them, memory, and the last
 * load. A screen that does not change draws no frames.
 */
private class Performance(private val client: Client) : Window.OnFrameMetricsAvailableListener {
	private val activity = client.host.activity
	private val handler = Handler(Looper.getMainLooper())
	@Volatile
	private var frames = 0

	@Volatile
	private var slowest = 0L
	private var running = false
	private val bar = TextView(activity).apply {
		textSize = 11f
		typeface = android.graphics.Typeface.MONOSPACE
		setTextColor(Color.WHITE)
		setBackgroundColor(Color.argb(0xcc, 0, 0, 0))
		val side = activity.dp(8)
		setPadding(side, activity.dp(4), side, activity.dp(4))
		gravity = Gravity.CENTER
		contentDescription = "Performance"
		// Taps go to the page under it.
		isClickable = false
	}
	private val tick = object : Runnable {
		override fun run() {
			update()
			if (running) handler.postDelayed(this, 1000)
		}
	}

	init {
		client.host.root.addView(bar, FrameLayout.LayoutParams(-1, -2, Gravity.TOP))
		ViewCompat.setOnApplyWindowInsetsListener(bar) { view, insets ->
			val top = insets.getInsets(WindowInsetsCompat.Type.systemBars()).top
			(view.layoutParams as FrameLayout.LayoutParams).topMargin = top
			view.requestLayout()
			insets
		}
		bar.requestApplyInsets()
	}

	fun start() {
		if (running) return
		running = true
		activity.window.addOnFrameMetricsAvailableListener(this, handler)
		handler.post(tick)
	}

	fun stop() {
		if (!running) return
		running = false
		activity.window.removeOnFrameMetricsAvailableListener(this)
		handler.removeCallbacks(tick)
	}

	fun remove() {
		stop()
		client.host.root.removeView(bar)
	}

	override fun onFrameMetricsAvailable(window: Window, metrics: FrameMetrics, dropped: Int) {
		frames++
		slowest = maxOf(slowest, metrics.getMetric(FrameMetrics.TOTAL_DURATION))
	}

	fun update() {
		val runtime = Runtime.getRuntime()
		val java = (runtime.totalMemory() - runtime.freeMemory()) / 1_048_576
		val native = Debug.getNativeHeapAllocatedSize() / 1_048_576
		val load = client.loadTime.takeIf { it > 0 }?.let { " · load $it ms" }.orEmpty()
		bar.text = "$frames frames · slowest ${slowest / 1_000_000} ms · ${java + native} MB$load"
		bar.bringToFront()
		frames = 0
		slowest = 0
	}
}
