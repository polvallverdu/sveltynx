package dev.sveltynx.maps

import android.annotation.SuppressLint
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import org.json.JSONObject

/** What Google's and MapLibre's maps both do. Each source set has one, made by `createEngine`. */
interface MapEngine {
	val view: View
	fun update(state: MapState)
	fun moveCamera(camera: CameraData, duration: Int, done: () -> Unit)
	fun selectMarker(id: String?, zoom: Double?, moveCamera: Boolean)
	fun start()
	fun resume()
	fun pause()
	fun stop()
	fun destroy()
}

/** Reads a prop's text again only when it changed, and not when another prop did. */
private class Parsed<Value : Any>(private val parse: (Array<out String?>) -> Value) {
	private var texts: Array<out String?>? = null
	private lateinit var value: Value

	operator fun invoke(vararg texts: String?): Value {
		if (!texts.contentEquals(this.texts)) {
			value = parse(texts)
			this.texts = texts
		}
		return value
	}
}

/** The view of `<MapView>`. Lynx makes it before the element's fields, so the state is here. */
@SuppressLint("ViewConstructor")
class MapFrame(
	private val activity: FragmentActivity,
	private val send: (String, Map<String, Any?>) -> Unit,
) : FrameLayout(activity), MapEvents, DefaultLifecycleObserver {
	var markers: String? = null
	var polylines: String? = null
	/** What comes after `polylines`, for each of them. A line that grows sends only this. */
	var lineEnds: String? = null
	var polygons: String? = null
	var circles: String? = null
	var ui: String? = null
	var properties: String? = null
	var padding: String? = null
	var camera: String? = null
	var mapStyle: String = ""
	var mapId: String? = null
	var dark = false
	var listens: Set<String> = emptySet()

	private val parsedMarkers = Parsed { parseMarkers(it[0]) }
	private val parsedLines = Parsed { parseLines(it[0]) }
	private val longerLines = Parsed { longer(parsedLines(it[0]), it[1]) }
	private val parsedShapes = Parsed { parseShapes(it[0], it[1]) }
	private val parsedUi = Parsed { JSONObject(it[0] ?: "{}") }
	private val parsedProperties = Parsed { JSONObject(it[0] ?: "{}") }
	private val parsedPadding = Parsed { JSONObject(it[0] ?: "{}") }
	private var engine: MapEngine? = null
	private var state = MapState()
	private var movedCamera: String? = null
	private var lastMove = 0L
	private var pendingMove: Runnable? = null
	private var scrollable = true

	fun update() {
		val next = MapState(
			markers = parsedMarkers(markers),
			lines = longerLines(polylines, lineEnds),
			shapes = parsedShapes(polygons, circles),
			ui = parsedUi(ui),
			properties = parsedProperties(properties),
			padding = parsedPadding(padding),
			dark = dark,
			style = mapStyle,
			mapId = mapId,
		)
		scrollable = next.ui.optBoolean("scrollGesturesEnabled", true)
		val engine = engine ?: createEngine(activity, this, parseCamera(camera?.let(::JSONObject)), mapId).also {
			engine = it
			movedCamera = camera
			addView(it.view, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
			activity.lifecycle.addObserver(this)
			if (activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) it.start()
			if (activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) it.resume()
		}
		if (next != state) {
			state = next
			engine.update(next)
		}
		if (camera != movedCamera) {
			movedCamera = camera
			parseCamera(camera?.let(::JSONObject))?.let { engine.moveCamera(it, 0) {} }
		}
	}

	fun setCameraPosition(config: CameraData, duration: Int, done: () -> Unit) =
		engine?.moveCamera(config, duration, done) ?: done()

	fun selectMarker(id: String?, zoom: Double?, moveCamera: Boolean) = engine?.selectMarker(id, zoom, moveCamera)

	/** A drag that starts on the map moves the map, not the page around it. */
	override fun dispatchTouchEvent(event: MotionEvent): Boolean {
		if (event.actionMasked == MotionEvent.ACTION_DOWN && scrollable) parent?.requestDisallowInterceptTouchEvent(true)
		return super.dispatchTouchEvent(event)
	}

	override fun onStart(owner: LifecycleOwner) { engine?.start() }
	override fun onResume(owner: LifecycleOwner) { engine?.resume() }
	override fun onPause(owner: LifecycleOwner) { engine?.pause() }
	override fun onStop(owner: LifecycleOwner) { engine?.stop() }

	fun close() {
		activity.lifecycle.removeObserver(this)
		pendingMove?.let(::removeCallbacks)
		engine?.apply {
			pause()
			stop()
			destroy()
		}
		engine = null
		removeAllViews()
	}

	override fun loaded() = send("maploaded", emptyMap())

	override fun clicked(kind: String, id: String) = send("itemclick", mapOf("kind" to kind, "id" to id))

	override fun mapClicked(at: Point, isLong: Boolean) {
		val event = if (isLong) "maplongclick" else "mapclick"
		if (event in listens) send(event, mapOf("coordinates" to at.toMap()))
	}

	override fun poiClicked(name: String, at: Point) {
		if ("poiclick" in listens) send("poiclick", mapOf("name" to name, "coordinates" to at.toMap()))
	}

	/** At most 10 times a second while it moves, and once when it stops. */
	override fun cameraMoved(camera: Map<String, Any?>, isIdle: Boolean) {
		if ("cameramove" !in listens) return
		pendingMove?.let(::removeCallbacks)
		pendingMove = null
		val now = SystemClock.uptimeMillis()
		if (isIdle || now - lastMove >= 100) {
			lastMove = now
			send("cameramove", camera)
		} else {
			pendingMove = Runnable {
				pendingMove = null
				lastMove = SystemClock.uptimeMillis()
				send("cameramove", camera)
			}.also { postDelayed(it, 100 - (now - lastMove)) }
		}
	}
}

fun Point.toMap() = mapOf("latitude" to latitude, "longitude" to longitude)
