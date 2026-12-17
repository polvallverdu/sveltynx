import java.util.Properties

plugins { id("com.android.library") }

/** Only an app that plays in the background gets the service and its permissions, as Google Play asks about them. */
val background = (gradle.extra["app"] as Properties).getProperty("backgroundPlayback").toBoolean()

android {
	namespace = "dev.sveltynx.audio"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// Not in "main", which can have only one manifest.
	for (name in listOf("debug", "release")) sourceSets[name].apply {
		kotlin.directories.add(if (background) "src/background/kotlin" else "src/withoutBackground/kotlin")
		if (background) manifest.srcFile("src/background/AndroidManifest.xml")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	// The video package takes the same version, so an app has Media3 once.
	val parts = listOf("exoplayer", "exoplayer-hls", "exoplayer-dash") + if (background) listOf("session") else listOf()
	for (part in parts) implementation("androidx.media3:media3-$part:1.11.1")
}
