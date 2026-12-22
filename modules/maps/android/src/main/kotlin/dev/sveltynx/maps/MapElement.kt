package dev.sveltynx.maps

import android.content.Context
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import dev.sveltynx.Element

/** The phone's half of `<MapView>`. The lists come as JSON, each in its own prop. */
class MapElement(context: LynxContext) : Element<MapFrame>(context) {
	override fun createView(context: Context) = MapFrame(activity, ::send)

	@LynxProp(name = "markers")
	fun setMarkers(json: String?) { view.markers = json }

	@LynxProp(name = "polylines")
	fun setPolylines(json: String?) { view.polylines = json }

	@LynxProp(name = "line-ends")
	fun setLineEnds(json: String?) { view.lineEnds = json }

	@LynxProp(name = "polygons")
	fun setPolygons(json: String?) { view.polygons = json }

	@LynxProp(name = "circles")
	fun setCircles(json: String?) { view.circles = json }

	@LynxProp(name = "ui")
	fun setUi(json: String?) { view.ui = json }

	@LynxProp(name = "properties")
	fun setProperties(json: String?) { view.properties = json }

	@LynxProp(name = "padding")
	fun setPadding(json: String?) { view.padding = json }

	@LynxProp(name = "camera")
	fun setCamera(json: String?) { view.camera = json }

	@LynxProp(name = "map-style")
	fun setMapStyle(style: String?) { view.mapStyle = style.orEmpty() }

	@LynxProp(name = "map-id")
	fun setMapId(id: String?) { view.mapId = id?.ifEmpty { null } }

	@LynxProp(name = "dark")
	fun setDark(dark: Boolean) { view.dark = dark }

	@LynxProp(name = "listens")
	fun setListens(listens: String?) { view.listens = listens.orEmpty().split(',').filter(String::isNotEmpty).toSet() }

	override fun onPropsUpdated() {
		super.onPropsUpdated()
		view.update()
	}

	override fun destroy() {
		view.close()
		super.destroy()
	}
}
