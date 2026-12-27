package dev.sveltynx.maps

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import dev.sveltynx.bytesOf
import dev.sveltynx.isTV
import java.util.concurrent.Executors
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.location.LocationComponentActivationOptions
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.layers.TransitionOptions
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.LineString
import org.maplibre.geojson.Polygon

private const val MARKERS = "sveltynx-markers"
private const val LINES = "sveltynx-lines"
private const val SHAPES = "sveltynx-shapes"
private val LAYERS = arrayOf("$MARKERS-symbol", "$LINES-line", "$SHAPES-fill")
private val pictures = Executors.newSingleThreadExecutor()

internal fun createEngine(activity: FragmentActivity, events: MapEvents, camera: CameraData?, mapId: String?): MapEngine =
	MapLibreEngine(activity, events, camera)

/**
 * MapLibre Native. Markers, lines and shapes are GeoJSON that MapLibre draws itself, so a thousand
 * markers are one layer and not a thousand views. It draws on a `TextureView`, which moves and clips
 * with the page as it scrolls.
 */
private class MapLibreEngine(
	private val activity: FragmentActivity,
	private val events: MapEvents,
	camera: CameraData?,
) : MapEngine {
	private val density = activity.resources.displayMetrics.density
	private val mapView: MapView
	private var map: MapLibreMap? = null
	/** Where the camera was sent before the map was ready. */
	private var waiting: CameraData? = null
	private var style: Style? = null
	private var styleUrl: String? = null
	private var state = MapState()
	private var drawn = MapState()
	private val loadedIcons = mutableMapOf<String, Bitmap>()
	private val loadingIcons = mutableSetOf<String>()
	/** Those that could not be read. Their markers get a pin. */
	private val failedIcons = mutableSetOf<String>()
	private var isLoaded = false
	private var isDestroyed = false
	private val main = Handler(Looper.getMainLooper())

	init {
		MapLibre.getInstance(activity)
		val options = MapLibreMapOptions.createFromAttributes(activity)
			.textureMode(true)
			.translucentTextureSurface(false)
			// Until the style is there, what is behind the map shows, and not MapLibre's beige.
			.foregroundLoadColor(Color.TRANSPARENT)
			.logoEnabled(false)
			// It leaves room for the logo otherwise.
			.attributionMargins(IntArray(4) { (8 * density).toInt() })
			.camera(
				CameraPosition.Builder()
					.target(LatLng(camera?.at?.latitude ?: 0.0, camera?.at?.longitude ?: 0.0))
					.zoom(((camera?.zoom ?: 1.0) - MAPLIBRE_ZOOM_OFFSET).coerceAtLeast(0.0))
					.tilt(camera?.tilt ?: 0.0)
					.bearing(camera?.bearing ?: 0.0)
					.build(),
			)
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

	private fun listen(map: MapLibreMap) {
		map.addOnMapClickListener { at ->
			val screen = map.projection.toScreenLocation(at)
			val slop = 12 * density
			val area = RectF(screen.x - slop, screen.y - slop, screen.x + slop, screen.y + slop)
			val hit = map.queryRenderedFeatures(area, *LAYERS).firstOrNull()
			if (hit != null) {
				events.clicked(hit.getStringProperty("kind"), hit.getStringProperty("id"))
			} else {
				events.mapClicked(Point(at.latitude, at.longitude), isLong = false)
			}
			true
		}
		map.addOnMapLongClickListener { at ->
			events.mapClicked(Point(at.latitude, at.longitude), isLong = true)
			true
		}
		map.addOnCameraMoveListener { events.cameraMoved(cameraOf(map), isIdle = false) }
		map.addOnCameraIdleListener { events.cameraMoved(cameraOf(map), isIdle = true) }
		mapView.addOnDidFinishLoadingMapListener {
			if (!isLoaded) {
				isLoaded = true
				events.loaded()
			}
		}
	}

	private fun cameraOf(map: MapLibreMap): Map<String, Any?> {
		val position = map.cameraPosition
		val bounds = map.projection.visibleRegion.latLngBounds
		return mapOf(
			"coordinates" to mapOf("latitude" to (position.target?.latitude ?: 0.0), "longitude" to (position.target?.longitude ?: 0.0)),
			"zoom" to position.zoom + MAPLIBRE_ZOOM_OFFSET,
			"tilt" to position.tilt,
			"bearing" to position.bearing,
			"latitudeDelta" to bounds.latitudeSpan,
			"longitudeDelta" to bounds.longitudeSpan,
		)
	}

	override fun update(state: MapState) {
		val previous = this.state
		this.state = state
		apply(state, previous)
	}

	private fun apply(state: MapState, previous: MapState? = null) {
		val map = map ?: return
		if (state.style != styleUrl) {
			styleUrl = state.style
			style = null
			drawn = MapState()
			val builder = if (state.style.trimStart().startsWith("{")) Style.Builder().fromJson(state.style) else Style.Builder().fromUri(state.style)
			map.setStyle(builder) { loaded ->
				if (isDestroyed) return@setStyle
				style = loaded
				// A marker that moves would fade in again at each step.
				loaded.transition = TransitionOptions(300, 0, false)
				addLayers(loaded)
				draw(this.state)
				showLocation(this.state)
			}
		}
		val ui = state.ui
		if (ui !== previous?.ui) {
			map.uiSettings.apply {
				isCompassEnabled = ui.optBoolean("compassEnabled", true)
				isScrollGesturesEnabled = ui.optBoolean("scrollGesturesEnabled", true)
				isZoomGesturesEnabled = ui.optBoolean("zoomGesturesEnabled", true)
				isRotateGesturesEnabled = ui.optBoolean("rotationGesturesEnabled", true)
				isTiltGesturesEnabled = ui.optBoolean("tiltGesturesEnabled", true)
				isDoubleTapGesturesEnabled = ui.optBoolean("zoomGesturesEnabled", true)
			}
		}
		val properties = state.properties
		if (properties !== previous?.properties) {
			map.setMinZoomPreference(if (properties.has("minZoomPreference")) properties.getDouble("minZoomPreference") - MAPLIBRE_ZOOM_OFFSET else 0.0)
			map.setMaxZoomPreference(if (properties.has("maxZoomPreference")) properties.getDouble("maxZoomPreference") - MAPLIBRE_ZOOM_OFFSET else 25.5)
		}
		val padding = state.padding
		if (padding !== previous?.padding && (padding.length() > 0 || (previous?.padding?.length() ?: 0) > 0)) {
			map.moveCamera(
				CameraUpdateFactory.paddingTo(
					padding.optDouble("start", 0.0) * density,
					padding.optDouble("top", 0.0) * density,
					padding.optDouble("end", 0.0) * density,
					padding.optDouble("bottom", 0.0) * density,
				),
			)
		}
		draw(state)
		showLocation(state)
	}

	private fun addLayers(style: Style) {
		style.addSource(GeoJsonSource(SHAPES))
		style.addSource(GeoJsonSource(LINES))
		style.addSource(GeoJsonSource(MARKERS))
		val get = { name: String -> Expression.get(name) }
		style.addLayer(FillLayer("$SHAPES-fill", SHAPES).withProperties(PropertyFactory.fillColor(Expression.toColor(get("fill")))))
		style.addLayer(
			LineLayer("$SHAPES-line", SHAPES).withProperties(
				PropertyFactory.lineColor(Expression.toColor(get("stroke"))),
				PropertyFactory.lineWidth(get("strokeWidth")),
			),
		)
		style.addLayer(
			LineLayer("$LINES-line", LINES).withProperties(
				PropertyFactory.lineColor(Expression.toColor(get("color"))),
				PropertyFactory.lineWidth(get("width")),
				PropertyFactory.lineCap(Property.LINE_CAP_ROUND),
				PropertyFactory.lineJoin(Property.LINE_JOIN_ROUND),
			),
		)
		style.addLayer(
			SymbolLayer("$MARKERS-symbol", MARKERS).withProperties(
				PropertyFactory.iconImage(get("image")),
				PropertyFactory.iconAnchor(Property.ICON_ANCHOR_TOP_LEFT),
				PropertyFactory.iconOffset(Expression.get("offset")),
				PropertyFactory.iconAllowOverlap(true),
				PropertyFactory.iconIgnorePlacement(true),
				PropertyFactory.symbolSortKey(get("z")),
				PropertyFactory.textField(get("title")),
				PropertyFactory.textAnchor(Property.TEXT_ANCHOR_TOP),
				PropertyFactory.textSize(12f),
				PropertyFactory.textOptional(true),
				PropertyFactory.textColor(if (state.dark) Color.WHITE else Color.rgb(17, 17, 17)),
				PropertyFactory.textHaloColor(if (state.dark) Color.BLACK else Color.WHITE),
				PropertyFactory.textHaloWidth(1.5f),
			),
		)
	}

	private fun draw(state: MapState) {
		val style = style ?: return
		if (state.shapes != drawn.shapes) {
			style.getSourceAs<GeoJsonSource>(SHAPES)?.setGeoJson(
				FeatureCollection.fromFeatures(
					state.shapes.map { shape ->
						val ring = shape.points.map { org.maplibre.geojson.Point.fromLngLat(it.longitude, it.latitude) }
						val closed = if (ring.isNotEmpty() && ring.first() != ring.last()) ring + ring.first() else ring
						Feature.fromGeometry(Polygon.fromLngLats(listOf(closed))).apply {
							addStringProperty("kind", shape.kind)
							addStringProperty("id", shape.id)
							addStringProperty("fill", shape.fill.css())
							addStringProperty("stroke", shape.stroke.css())
							addNumberProperty("strokeWidth", shape.strokeWidth)
						}
					},
				),
			)
		}
		if (state.lines != drawn.lines) {
			style.getSourceAs<GeoJsonSource>(LINES)?.setGeoJson(
				FeatureCollection.fromFeatures(
					state.lines.map { line ->
						Feature.fromGeometry(LineString.fromLngLats(line.points.map { org.maplibre.geojson.Point.fromLngLat(it.longitude, it.latitude) })).apply {
							addStringProperty("kind", "polyline")
							addStringProperty("id", line.id)
							addStringProperty("color", line.color.css())
							addNumberProperty("width", line.width)
						}
					},
				),
			)
		}
		if (state.markers != drawn.markers || state.dark != drawn.dark) {
			style.getLayer("$MARKERS-symbol")?.setProperties(
				PropertyFactory.textColor(if (state.dark) Color.WHITE else Color.rgb(17, 17, 17)),
				PropertyFactory.textHaloColor(if (state.dark) Color.BLACK else Color.WHITE),
			)
			style.getSourceAs<GeoJsonSource>(MARKERS)?.setGeoJson(
				FeatureCollection.fromFeatures(state.markers.mapNotNull { marker -> markerFeature(style, marker) }),
			)
		}
		drawn = state
	}

	/** The marker's own picture, or a pin of its tint. Nothing while the picture loads, so no pin flashes. */
	private fun markerFeature(style: Style, marker: MarkerData): Feature? {
		val icon = marker.icon?.let { loadedIcons[it] }
		if (marker.icon != null && icon == null && marker.icon !in failedIcons) {
			loadIcon(marker.icon)
			return null
		}
		val name: String
		val bitmap: Bitmap
		if (icon != null) {
			name = "sveltynx-icon-${marker.icon.hashCode()}"
			bitmap = icon
		} else {
			val tint = marker.tint ?: Color.rgb(239, 68, 68)
			name = "sveltynx-pin-$tint-${marker.text.orEmpty()}"
			bitmap = style.getImage(name) ?: pin(tint, marker.text)
		}
		if (style.getImage(name) == null) style.addImage(name, bitmap)
		// The anchor is where the coordinates are, as a part of the picture's size, in points.
		val width = bitmap.width / density
		val height = bitmap.height / density
		return Feature.fromGeometry(org.maplibre.geojson.Point.fromLngLat(marker.at.longitude, marker.at.latitude)).apply {
			addStringProperty("kind", marker.kind)
			addStringProperty("id", marker.id)
			addStringProperty("image", name)
			addStringProperty("title", marker.title.orEmpty())
			addNumberProperty("z", marker.zIndex)
			add("offset", com.google.gson.JsonArray().apply {
				add(-width * marker.anchorX)
				add(-height * marker.anchorY)
			})
		}
	}

	private fun Feature.add(name: String, value: com.google.gson.JsonElement) {
		properties()?.add(name, value)
	}

	private fun pin(tint: Int, text: String?): Bitmap {
		val width = (28 * density).toInt()
		val height = (40 * density).toInt()
		val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
		val canvas = Canvas(bitmap)
		val paint = Paint(Paint.ANTI_ALIAS_FLAG)
		val radius = width / 2f
		val path = Path().apply {
			addCircle(radius, radius, radius - density, Path.Direction.CW)
			moveTo(radius * 0.35f, radius * 1.6f)
			lineTo(radius, height.toFloat() - density)
			lineTo(radius * 1.65f, radius * 1.6f)
			close()
		}
		paint.color = tint
		canvas.drawPath(path, paint)
		paint.style = Paint.Style.STROKE
		paint.strokeWidth = density
		paint.color = Color.argb(90, 0, 0, 0)
		canvas.drawPath(path, paint)
		paint.style = Paint.Style.FILL
		paint.color = Color.WHITE
		if (text.isNullOrEmpty()) {
			canvas.drawCircle(radius, radius, radius * 0.35f, paint)
		} else {
			paint.textSize = 11 * density
			paint.textAlign = Paint.Align.CENTER
			paint.isFakeBoldText = true
			canvas.drawText(text.take(3), radius, radius - (paint.descent() + paint.ascent()) / 2, paint)
		}
		return bitmap
	}

	/** Off the main thread. Then the markers are drawn again. */
	private fun loadIcon(address: String) {
		if (!loadingIcons.add(address)) return
		pictures.execute {
			val bitmap = runCatching {
				val bytes = activity.bytesOf(address)
				BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
			}.getOrNull()
			// Pictures are drawn at their size in points, as on the web.
			val scaled = bitmap?.let { Bitmap.createScaledBitmap(it, (32 * density).toInt(), (32 * density * it.height / it.width).toInt(), true) }
			main.post {
				if (isDestroyed) return@post
				loadingIcons.remove(address)
				if (scaled != null) loadedIcons[address] = scaled else failedIcons.add(address)
				drawn = drawn.copy(markers = emptyList())
				draw(state)
			}
		}
	}

	@Suppress("MissingPermission")
	private fun showLocation(state: MapState) {
		val map = map ?: return
		val style = style ?: return
		val wanted = state.properties.optBoolean("isMyLocationEnabled", false)
		val granted = ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
			ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
		val component = map.locationComponent
		if (wanted && granted) {
			if (!component.isLocationComponentActivated) {
				component.activateLocationComponent(LocationComponentActivationOptions.builder(activity, style).build())
			}
			component.isLocationComponentEnabled = true
		} else if (component.isLocationComponentActivated) {
			component.isLocationComponentEnabled = false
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
			camera.at?.let { target(LatLng(it.latitude, it.longitude)) }
			camera.zoom?.let { zoom((it - MAPLIBRE_ZOOM_OFFSET).coerceAtLeast(0.0)) }
			camera.tilt?.let { tilt(it) }
			camera.bearing?.let { bearing(it) }
		}.build()
		val update = CameraUpdateFactory.newCameraPosition(position)
		if (duration <= 0) {
			map.moveCamera(update)
			return done()
		}
		map.animateCamera(update, duration, object : MapLibreMap.CancelableCallback {
			override fun onCancel() = done()
			override fun onFinish() = done()
		})
	}

	override fun selectMarker(id: String?, zoom: Double?, moveCamera: Boolean) {
		val marker = state.markers.firstOrNull { it.id == id } ?: return
		if (moveCamera) moveCamera(CameraData(marker.at, zoom, null, null), 300) {}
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
