package dev.sveltynx.maps

import android.Manifest
import dev.sveltynx.Module
import dev.sveltynx.Options
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers

class MapsModule : Module() {
	init {
		asyncFunction("getPermissions") { permissions(Manifest.permission.ACCESS_FINE_LOCATION) }
		asyncFunction("requestPermissions") {
			requestPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
			permissions(Manifest.permission.ACCESS_FINE_LOCATION)
		}

		asyncFunction("setCameraPosition", on = Dispatchers.Main) { args ->
			val options = args.options(1)
			val camera = CameraData(
				at = (options["coordinates"] as? Options)?.let { Point(it.doubleOrNull("latitude") ?: 0.0, it.doubleOrNull("longitude") ?: 0.0) },
				zoom = options.doubleOrNull("zoom"),
				tilt = options.doubleOrNull("tilt"),
				bearing = options.doubleOrNull("bearing"),
			)
			val done = CompletableDeferred<Unit>()
			element<MapElement>(args.int(0)).view.setCameraPosition(camera, options.doubleOrNull("duration")?.toInt() ?: 0) {
				done.complete(Unit)
			}
			done.await()
			null
		}

		asyncFunction("selectMarker", on = Dispatchers.Main) { args ->
			val options = args.options(2)
			element<MapElement>(args.int(0)).view.selectMarker(
				args.stringOrNull(1),
				options.doubleOrNull("zoom"),
				options.booleanOrNull("moveCamera") ?: true,
			)
			null
		}
	}
}
