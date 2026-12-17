import java.util.Properties

plugins { id("com.android.library") }

val app = gradle.extra["app"] as Properties
/** Only an app that plays in the background gets the service and its permissions, as Google Play asks about them. */
val background = app.getProperty("backgroundPlayback").toBoolean()
/** Only an app that records asks for the microphone. */
val recording = app.getProperty("recording").toBoolean()

/**
 * A source set has one manifest, so the parts the app asked for are written into one. `main` keeps its
 * own manifest, which the build merges with this one.
 */
val chosen = layout.buildDirectory.file("generated/sveltynx/AndroidManifest.xml").get().asFile
chosen.parentFile.mkdirs()
chosen.writeText(
	buildString {
		appendLine("""<manifest xmlns:android="http://schemas.android.com/apk/res/android">""")
		if (recording) appendLine("""	<uses-permission android:name="android.permission.RECORD_AUDIO" />""")
		if (background) append(file("src/background/service.xml").readText())
		appendLine("</manifest>")
	},
)

android {
	namespace = "dev.sveltynx.audio"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	for (name in listOf("debug", "release")) sourceSets[name].apply {
		kotlin.directories.add(if (background) "src/background/kotlin" else "src/withoutBackground/kotlin")
		manifest.srcFile(chosen)
	}
}

dependencies {
	implementation(project(":sveltynx"))
	// The video package takes the same version, so an app has Media3 once.
	val parts = listOf("exoplayer", "exoplayer-hls", "exoplayer-dash") + if (background) listOf("session") else listOf()
	for (part in parts) implementation("androidx.media3:media3-$part:1.11.1")
}
