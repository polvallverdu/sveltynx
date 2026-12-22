package dev.sveltynx.maps

import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject

/** Zoom levels are Google's in the API. MapLibre's tiles are twice as wide, so it is one lower there. */
const val MAPLIBRE_ZOOM_OFFSET = 1.0

data class Point(val latitude: Double, val longitude: Double)

data class MarkerData(
	val kind: String,
	val id: String,
	val at: Point,
	val title: String?,
	val snippet: String?,
	val tint: Int?,
	val icon: String?,
	val anchorX: Double,
	val anchorY: Double,
	val zIndex: Double,
	val draggable: Boolean,
	val showCallout: Boolean,
	val text: String?,
)

data class LineData(val id: String, val points: List<Point>, val color: Int, val width: Double, val geodesic: Boolean)

data class ShapeData(
	val kind: String,
	val id: String,
	val points: List<Point>,
	val center: Point?,
	val radius: Double,
	val fill: Int,
	val stroke: Int,
	val strokeWidth: Double,
)

data class CameraData(val at: Point?, val zoom: Double?, val tilt: Double?, val bearing: Double?)

/** Everything a map shows. The engines compare it with the last one and change only what differs. */
data class MapState(
	val markers: List<MarkerData> = emptyList(),
	val lines: List<LineData> = emptyList(),
	val shapes: List<ShapeData> = emptyList(),
	val ui: JSONObject = JSONObject(),
	val properties: JSONObject = JSONObject(),
	val padding: JSONObject = JSONObject(),
	val dark: Boolean = false,
	val style: String = "",
	val mapId: String? = null,
)

/** What the map tells the element. */
interface MapEvents {
	fun loaded()
	fun clicked(kind: String, id: String)
	fun mapClicked(at: Point, isLong: Boolean)
	fun poiClicked(name: String, at: Point)
	fun cameraMoved(camera: Map<String, Any?>, isIdle: Boolean)
}

private const val BLUE = 0xFF1D4ED8.toInt()
private const val BLUE_FILL = 0x4D1D4ED8

fun JSONObject?.point(): Point = Point(this?.optDouble("latitude", 0.0) ?: 0.0, this?.optDouble("longitude", 0.0) ?: 0.0)

private fun JSONArray?.objects(): List<JSONObject> = this?.let { list -> List(list.length()) { list.getJSONObject(it) } }.orEmpty()

private fun JSONArray?.points(): List<Point> = objects().map { it.point() }

private fun JSONObject.text(name: String): String? = if (has(name) && !isNull(name)) optString(name) else null

fun parseMarkers(json: String?): List<MarkerData> = json?.let(::JSONArray).objects().map {
	val anchor = it.optJSONObject("anchor")
	MarkerData(
		kind = it.optString("kind", "marker"),
		id = it.getString("id"),
		at = it.optJSONObject("coordinates").point(),
		title = it.text("title"),
		snippet = it.text("snippet"),
		tint = cssColor(it.text("tintColor") ?: it.text("backgroundColor")),
		icon = it.text("icon"),
		anchorX = anchor?.optDouble("x", 0.5) ?: 0.5,
		anchorY = anchor?.optDouble("y", 1.0) ?: 1.0,
		zIndex = it.optDouble("zIndex", 0.0),
		draggable = it.optBoolean("draggable", false),
		showCallout = it.optBoolean("showCallout", false),
		text = it.text("text") ?: it.text("monogram"),
	)
}

fun parseLines(json: String?): List<LineData> = json?.let(::JSONArray).objects().map {
	LineData(
		id = it.getString("id"),
		points = it.optJSONArray("coordinates").points(),
		color = cssColor(it.text("color")) ?: BLUE,
		width = it.optDouble("width", 3.0),
		geodesic = it.optBoolean("geodesic", it.optString("contourStyle") == "GEODESIC"),
	)
}

/** The lines with their ends, a list of coordinates for each. */
fun longer(lines: List<LineData>, ends: String?): List<LineData> {
	val more = ends?.let(::JSONArray) ?: return lines
	return lines.mapIndexed { index, line ->
		val end = more.optJSONArray(index).points()
		if (end.isEmpty()) line else line.copy(points = line.points + end)
	}
}

fun parseShapes(polygons: String?, circles: String?): List<ShapeData> =
	polygons?.let(::JSONArray).objects().map {
		ShapeData(
			kind = "polygon",
			id = it.getString("id"),
			points = it.optJSONArray("coordinates").points(),
			center = null,
			radius = 0.0,
			fill = cssColor(it.text("color")) ?: BLUE_FILL,
			stroke = cssColor(it.text("lineColor")) ?: BLUE,
			strokeWidth = it.optDouble("lineWidth", 1.0),
		)
	} + circles?.let(::JSONArray).objects().map {
		val center = it.optJSONObject("center").point()
		val radius = it.optDouble("radius", 0.0)
		ShapeData(
			kind = "circle",
			id = it.getString("id"),
			points = circleRing(center, radius),
			center = center,
			radius = radius,
			fill = cssColor(it.text("color")) ?: BLUE_FILL,
			stroke = cssColor(it.text("lineColor")) ?: BLUE,
			strokeWidth = it.optDouble("lineWidth", 1.0),
		)
	}

fun parseCamera(json: JSONObject?): CameraData? = json?.let {
	CameraData(
		at = it.optJSONObject("coordinates")?.point(),
		zoom = if (it.has("zoom")) it.optDouble("zoom") else null,
		tilt = if (it.has("tilt")) it.optDouble("tilt") else null,
		bearing = if (it.has("bearing")) it.optDouble("bearing") else null,
	)
}

/** A circle on the earth as a ring of points, for maps that only draw polygons. */
fun circleRing(center: Point, radius: Double, steps: Int = 64): List<Point> {
	val latitude = Math.toRadians(center.latitude)
	val longitude = Math.toRadians(center.longitude)
	val angle = radius / 6_371_008.8
	return (0..steps).map { step ->
		val bearing = 2 * Math.PI * step / steps
		val lat = Math.asin(Math.sin(latitude) * Math.cos(angle) + Math.cos(latitude) * Math.sin(angle) * Math.cos(bearing))
		val lng = longitude + Math.atan2(
			Math.sin(bearing) * Math.sin(angle) * Math.cos(latitude),
			Math.cos(angle) - Math.sin(latitude) * Math.sin(lat),
		)
		Point(Math.toDegrees(lat), Math.toDegrees(lng))
	}
}

/** A color as CSS writes it: `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()` or a name. */
fun cssColor(text: String?): Int? {
	val value = text?.trim()?.lowercase() ?: return null
	if (value.startsWith("#")) {
		val hex = value.substring(1)
		val full = when (hex.length) {
			3, 4 -> hex.map { "$it$it" }.joinToString("")
			6, 8 -> hex
			else -> return null
		}
		val rgb = full.substring(0, 6).toLongOrNull(16) ?: return null
		val alpha = if (full.length == 8) full.substring(6).toLongOrNull(16) ?: return null else 255
		return ((alpha shl 24) or rgb).toInt()
	}
	Regex("""rgba?\(([^)]*)\)""").matchEntire(value)?.let { match ->
		val parts = match.groupValues[1].split(',', ' ', '/').filter(String::isNotBlank)
		if (parts.size < 3) return null
		val (r, g, b) = parts.take(3).map { it.trim().toFloatOrNull()?.toInt()?.coerceIn(0, 255) ?: return null }
		val a = parts.getOrNull(3)?.trim()?.let { if (it.endsWith("%")) it.dropLast(1).toFloatOrNull()?.div(100) else it.toFloatOrNull() } ?: 1f
		return Color.argb((a.coerceIn(0f, 1f) * 255).toInt(), r, g, b)
	}
	return try {
		Color.parseColor(value)
	} catch (_: IllegalArgumentException) {
		null
	}
}

/** `#rrggbb` with the alpha as `rgba()`, which MapLibre's expressions read. */
fun Int.css(): String = "rgba(${Color.red(this)}, ${Color.green(this)}, ${Color.blue(this)}, ${Color.alpha(this) / 255.0})"
