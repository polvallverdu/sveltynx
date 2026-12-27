import java.util.Properties

plugins { id("com.android.library") }

/** The map that sveltynx.config.js chose. An app gets only that one's code. */
val app = gradle.extra["app"] as Properties
/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"
/** Google's map needs Google Play services, so Meta Quest gets MapLibre in its place. */
val provider = if (quest) "maplibre" else app.getProperty("maps") ?: "google"
require(provider == "google" || provider == "maplibre") { "maps.android must be \"google\" or \"maplibre\", not \"$provider\"" }
/** Only an app that shows the user's dot asks for the location. */
val userLocation = app.getProperty("mapsUserLocation").toBoolean()

/** A source set has one manifest, so what the app chose is written into one, beside `main`'s. */
val chosen = layout.buildDirectory.file("generated/sveltynx/AndroidManifest.xml").get().asFile
chosen.parentFile.mkdirs()
chosen.writeText(
	buildString {
		appendLine("""<manifest xmlns:android="http://schemas.android.com/apk/res/android">""")
		if (userLocation) {
			appendLine("""	<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />""")
			appendLine("""	<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />""")
		}
		if (provider == "google") {
			// The key comes from the config or the environment at build time, never from the repository.
			appendLine("	<application>")
			appendLine("""		<meta-data android:name="com.google.android.geo.API_KEY" android:value="${'$'}{googleMapsApiKey}" />""")
			appendLine("	</application>")
		}
		appendLine("</manifest>")
	},
)

android {
	namespace = "dev.sveltynx.maps"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		manifestPlaceholders["googleMapsApiKey"] = app.getProperty("googleMapsApiKey").orEmpty()
	}
	// Not in "main", which can have only one manifest.
	for (name in listOf("debug", "release")) sourceSets[name].apply {
		kotlin.directories.add("src/$provider/kotlin")
		manifest.srcFile(chosen)
	}
}

dependencies {
	implementation(project(":sveltynx"))
	when (provider) {
		"google" -> implementation("com.google.android.gms:play-services-maps:20.1.0")
		"maplibre" -> implementation("org.maplibre.gl:android-sdk:13.8.0")
	}
}
