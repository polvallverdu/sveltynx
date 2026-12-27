package dev.sveltynx.maps

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMap
import com.google.android.gms.maps.GoogleMapOptions
import com.google.android.gms.maps.MapView
import com.google.android.gms.maps.MapsInitializer
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.Circle
import com.google.android.gms.maps.model.CircleOptions
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.MapColorScheme
import com.google.android.gms.maps.model.MapStyleOptions
import com.google.android.gms.maps.model.Marker
import com.google.android.gms.maps.model.MarkerOptions
import com.google.android.gms.maps.model.Polygon
import com.google.android.gms.maps.model.PolygonOptions
import com.google.android.gms.maps.model.Polyline
import com.google.android.gms.maps.model.PolylineOptions
import dev.sveltynx.bytesOf
import dev.sveltynx.isTV
import java.util.concurrent.Executors

private val pictures = Executors.newSingleThreadExecutor()

internal fun createEngine(activity: FragmentActivity, events: MapEvents, camera: CameraData?, mapId: String?): MapEngine =
	GoogleEngine(activity, events, camera, mapId)

private fun LatLng(point: Point) = LatLng(point.latitude, point.longitude)

/** Google's map, with markers, lines and shapes as Google's own objects. */
private class GoogleEngine(
	private val activity: FragmentActivity,
	private val events: MapEvents,
	camera: CameraData?,
	mapId: String?,
) : MapEngine {
	private val density = activity.resources.displayMetrics.density
	private val mapView: MapView
	private var map: GoogleMap? = null
	/** Where the camera was sent before the map was ready. */
	private var waiting: CameraData? = null
	private var state = MapState()
	private var drawn = MapState()
	private val markers = mutableMapOf<String, Pair<MarkerData, Marker>>()
	private val lines = mutableMapOf<String, Pair<LineData, Polyline>>()
	private val polygons = mutableMapOf<String, Pair<ShapeData, Polygon>>()
	private val circles = mutableMapOf<String, Pair<ShapeData, Circle>>()
	private val main = Handler(Looper.getMainLooper())
	private var isDestroyed = false

	init {
		MapsInitializer.initialize(activity, MapsInitializer.Renderer.LATEST) {}
		val options = GoogleMapOptions().camera(
			CameraPosition.Builder()
				.target(LatLng(camera?.at ?: Point(0.0, 0.0)))
				.zoom((camera?.zoom ?: 1.0).toFloat())
				.tilt((camera?.tilt ?: 0.0).toFloat())
				.bearing((camera?.bearing ?: 0.0).toFloat())
				.build(),
		)
		if (mapId != null) options.mapId(mapId)
		mapView = MapView(activity, options)
		mapView.onCreate(null)
		leaveRemote(mapView)
		mapView.getMapAsync { map ->
			if (isDestroyed) return@getMapAsync
			this.map = map
			leaveRemote(mapView)
			listen(map)
			apply(state)
			waiting?.let { moveCamera(it, 0) {} }
			waiting = null
		}
	}

	override val view: View get() = mapView

	private fun tagOf(kind: String, id: String) = "$kind\u0000$id"

	private fun clicked(tag: Any?) {
		val (kind, id) = (tag as? String)?.split('\u0000', limit = 2) ?: return
		events.clicked(kind, id)
	}

	private fun listen(map: GoogleMap) {
		map.setOnMarkerClickListener {
			clicked(it.tag)
			false
		}
		map.setOnPolylineClickListener { clicked(it.tag) }
		map.setOnPolygonClickListener { clicked(it.tag) }
		map.setOnCircleClickListener { clicked(it.tag) }
		map.setOnMapClickListener { events.mapClicked(Point(it.latitude, it.longitude), isLong = false) }
		map.setOnMapLongClickListener { events.mapClicked(Point(it.latitude, it.longitude), isLong = true) }
		map.setOnPoiClickListener { events.poiClicked(it.name, Point(it.latLng.latitude, it.latLng.longitude)) }
		map.setOnCameraMoveListener { events.cameraMoved(cameraOf(map), isIdle = false) }
		map.setOnCameraIdleListener { events.cameraMoved(cameraOf(map), isIdle = true) }
		map.setOnMapLoadedCallback { events.loaded() }
	}

	private fun cameraOf(map: GoogleMap): Map<String, Any?> {
		val position = map.cameraPosition
		val bounds = map.projection.visibleRegion.latLngBounds
		var width = bounds.northeast.longitude - bounds.southwest.longitude
		if (width < 0) width += 360
		return mapOf(
			"coordinates" to mapOf("latitude" to position.target.latitude, "longitude" to position.target.longitude),
			"zoom" to position.zoom.toDouble(),
			"tilt" to position.tilt.toDouble(),
			"bearing" to position.bearing.toDouble(),
			"latitudeDelta" to bounds.northeast.latitude - bounds.southwest.latitude,
			"longitudeDelta" to width,
		)
	}

	override fun update(state: MapState) {
		this.state = state
		apply(state)
	}

	@Suppress("MissingPermission")
	private fun apply(state: MapState) {
		val map = map ?: return
		map.mapColorScheme = if (state.dark) MapColorScheme.DARK else MapColorScheme.LIGHT
		val properties = state.properties
		map.mapType = when (properties.optString("mapType")) {
			"HYBRID" -> GoogleMap.MAP_TYPE_HYBRID
			"SATELLITE", "IMAGERY" -> GoogleMap.MAP_TYPE_SATELLITE
			"TERRAIN" -> GoogleMap.MAP_TYPE_TERRAIN
			else -> GoogleMap.MAP_TYPE_NORMAL
		}
		map.isTrafficEnabled = properties.optBoolean("isTrafficEnabled", false)
		map.isBuildingsEnabled = properties.optBoolean("isBuildingEnabled", true)
		map.isIndoorEnabled = properties.optBoolean("isIndoorEnabled", true)
		map.resetMinMaxZoomPreference()
		if (properties.has("minZoomPreference")) map.setMinZoomPreference(properties.getDouble("minZoomPreference").toFloat())
		if (properties.has("maxZoomPreference")) map.setMaxZoomPreference(properties.getDouble("maxZoomPreference").toFloat())
		map.setMapStyle(properties.optJSONObject("mapStyleOptions")?.optString("json")?.let(::MapStyleOptions))
		val granted = ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
			ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
		map.isMyLocationEnabled = properties.optBoolean("isMyLocationEnabled", false) && granted
		val ui = state.ui
		map.uiSettings.apply {
			isCompassEnabled = ui.optBoolean("compassEnabled", true)
			isMyLocationButtonEnabled = ui.optBoolean("myLocationButtonEnabled", true)
			isScrollGesturesEnabled = ui.optBoolean("scrollGesturesEnabled", true)
			isZoomGesturesEnabled = ui.optBoolean("zoomGesturesEnabled", true)
			isRotateGesturesEnabled = ui.optBoolean("rotationGesturesEnabled", true)
			isTiltGesturesEnabled = ui.optBoolean("tiltGesturesEnabled", true)
			isZoomControlsEnabled = ui.optBoolean("zoomControlsEnabled", false)
			isMapToolbarEnabled = ui.optBoolean("mapToolbarEnabled", false)
			isIndoorLevelPickerEnabled = ui.optBoolean("indoorLevelPickerEnabled", true)
		}
		val padding = state.padding
		map.setPadding(
			(padding.optDouble("start", 0.0) * density).toInt(),
			(padding.optDouble("top", 0.0) * density).toInt(),
			(padding.optDouble("end", 0.0) * density).toInt(),
			(padding.optDouble("bottom", 0.0) * density).toInt(),
		)
		if (state.markers != drawn.markers) placeMarkers(map, state.markers)
		if (state.lines != drawn.lines) placeLines(map, state.lines)
		if (state.shapes != drawn.shapes) placeShapes(map, state.shapes)
		drawn = state
	}

	private fun placeMarkers(map: GoogleMap, wanted: List<MarkerData>) {
		val keep = wanted.map { tagOf(it.kind, it.id) }.toSet()
		for ((key, pair) in markers.toList()) if (key !in keep) pair.second.remove().also { markers.remove(key) }
		for (data in wanted) {
			val key = tagOf(data.kind, data.id)
			val old = markers[key]
			if (old?.first == data) continue
			old?.second?.remove()
			val options = MarkerOptions()
				.position(LatLng(data.at))
				.title(data.title)
				.snippet(data.snippet)
				.draggable(data.draggable)
				.zIndex(data.zIndex.toFloat())
				.anchor(data.anchorX.toFloat(), data.anchorY.toFloat())
			data.tint?.let {
				val hsv = FloatArray(3)
				Color.colorToHSV(it, hsv)
				options.icon(BitmapDescriptorFactory.defaultMarker(hsv[0]))
			}
			val marker = map.addMarker(options) ?: continue
			marker.tag = key
			if (data.showCallout) marker.showInfoWindow()
			data.icon?.let { loadIcon(it, marker) }
			markers[key] = data to marker
		}
	}

	private fun loadIcon(address: String, marker: Marker) {
		pictures.execute {
			val bitmap = runCatching {
				val bytes = activity.bytesOf(address)
				BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
			}.getOrNull() ?: return@execute
			val size = (32 * density).toInt()
			val scaled = android.graphics.Bitmap.createScaledBitmap(bitmap, size, size * bitmap.height / bitmap.width, true)
			main.post { if (!isDestroyed) runCatching { marker.setIcon(BitmapDescriptorFactory.fromBitmap(scaled)) } }
		}
	}

	private fun placeLines(map: GoogleMap, wanted: List<LineData>) {
		val keep = wanted.map { it.id }.toSet()
		for ((id, pair) in lines.toList()) if (id !in keep) pair.second.remove().also { lines.remove(id) }
		for (data in wanted) {
			val old = lines[data.id]
			if (old?.first == data) continue
			old?.second?.remove()
			val line = map.addPolyline(
				PolylineOptions()
					.addAll(data.points.map(::LatLng))
					.color(data.color)
					.width((data.width * density).toFloat())
					.geodesic(data.geodesic)
					.clickable(true),
			)
			line.tag = tagOf("polyline", data.id)
			lines[data.id] = data to line
		}
	}

	private fun placeShapes(map: GoogleMap, wanted: List<ShapeData>) {
		val keepPolygons = wanted.filter { it.kind == "polygon" }.map { it.id }.toSet()
		val keepCircles = wanted.filter { it.kind == "circle" }.map { it.id }.toSet()
		for ((id, pair) in polygons.toList()) if (id !in keepPolygons) pair.second.remove().also { polygons.remove(id) }
		for ((id, pair) in circles.toList()) if (id !in keepCircles) pair.second.remove().also { circles.remove(id) }
		for (data in wanted) {
			if (data.kind == "circle") {
				val old = circles[data.id]
				if (old?.first == data) continue
				old?.second?.remove()
				val circle = map.addCircle(
					CircleOptions()
						.center(LatLng(data.center ?: Point(0.0, 0.0)))
						.radius(data.radius)
						.fillColor(data.fill)
						.strokeColor(data.stroke)
						.strokeWidth((data.strokeWidth * density).toFloat())
						.clickable(true),
				)
				circle.tag = tagOf("circle", data.id)
				circles[data.id] = data to circle
			} else {
				val old = polygons[data.id]
				if (old?.first == data) continue
				old?.second?.remove()
				if (data.points.size < 3) continue
				val polygon = map.addPolygon(
					PolygonOptions()
						.addAll(data.points.map(::LatLng))
						.fillColor(data.fill)
						.strokeColor(data.stroke)
						.strokeWidth((data.strokeWidth * density).toFloat())
						.clickable(true),
				)
				polygon.tag = tagOf("polygon", data.id)
				polygons[data.id] = data to polygon
			}
		}
	}

	override fun moveCamera(camera: CameraData, duration: Int, done: () -> Unit) {
		val map = map
		if (map == null) {
			waiting = camera
			return done()
		}
		val now = map.cameraPosition
		val position = CameraPosition.Builder(now).apply {
			camera.at?.let { target(LatLng(it)) }
			camera.zoom?.let { zoom(it.toFloat()) }
			camera.tilt?.let { tilt(it.toFloat()) }
			camera.bearing?.let { bearing(it.toFloat()) }
		}.build()
		val update = CameraUpdateFactory.newCameraPosition(position)
		if (duration <= 0) {
			map.moveCamera(update)
			return done()
		}
		map.animateCamera(update, duration, object : GoogleMap.CancelableCallback {
			override fun onCancel() = done()
			override fun onFinish() = done()
		})
	}

	override fun selectMarker(id: String?, zoom: Double?, moveCamera: Boolean) {
		if (id == null) {
			markers.values.forEach { it.second.hideInfoWindow() }
			return
		}
		val (data, marker) = markers[tagOf("marker", id)] ?: markers[tagOf("annotation", id)] ?: return
		marker.showInfoWindow()
		if (moveCamera) moveCamera(CameraData(data.at, zoom, null, null), 300) {}
	}

	override fun start() = mapView.onStart()
	override fun resume() = mapView.onResume()
	override fun pause() = mapView.onPause()
	override fun stop() = mapView.onStop()

	override fun destroy() {
		isDestroyed = true
		map = null
		mapView.onDestroy()
	}
}

/** The arrows of a TV's remote would pan the map, and the remote could not leave it. */
private fun leaveRemote(view: ViewGroup) {
	if (!view.context.isTV) return
	val leave = {
		view.descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
		view.isFocusable = false
		view.isFocusableInTouchMode = false
	}
	leave()
	// The map makes itself focusable again as it starts.
	view.post(leave)
}
