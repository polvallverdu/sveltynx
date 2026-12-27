import java.util.Properties

plugins { id("com.android.library") }

/** The reader that sveltynx.config.js chose. An app gets only that one's code. */
val app = gradle.extra["app"] as Properties
/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"
val scanner = app.getProperty("scanner").let {
	// ML Kit needs Google Play services, so Meta Quest reads codes with ZXing in its place.
	if (quest && it.orEmpty().startsWith("google")) "zxing" else it ?: "zxing"
}
val isGoogles = scanner.startsWith("google")
/** Google Play services has the reader, and every app on the phone uses the same one. */
val isLoadedLater = scanner == "google"
/** Only an app that records asks for the microphone, also for the sound of a video. */
val recording = app.getProperty("recording").toBoolean()

/** A source set has one manifest, so the parts the app asked for are written into one, beside `main`'s. */
val chosen = layout.buildDirectory.file("generated/sveltynx/AndroidManifest.xml").get().asFile
chosen.parentFile.mkdirs()
chosen.writeText(
	buildString {
		appendLine("""<manifest xmlns:android="http://schemas.android.com/apk/res/android">""")
		if (recording) appendLine("""	<uses-permission android:name="android.permission.RECORD_AUDIO" />""")
		if (isLoadedLater) {
			val google = file("src/google/AndroidManifest.xml").readText()
			append(google.substringAfter("<application>").substringBefore("</application>").let { "\t<application>$it</application>\n" })
		}
		appendLine("</manifest>")
	},
)

android {
	namespace = "dev.sveltynx.camera"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		if (isGoogles) {
			buildConfigField("boolean", "SCANNER_IS_LOADED_LATER", "$isLoadedLater")
			consumerProguardFiles("src/google/consumer-rules.pro")
		}
	}
	buildFeatures.buildConfig = isGoogles
	// Not in "main", which can have only one manifest.
	for (name in listOf("debug", "release")) sourceSets[name].apply {
		kotlin.directories.add(if (isGoogles) "src/google/kotlin" else "src/$scanner/kotlin")
		manifest.srcFile(chosen)
	}
	// The development app's launcher scans with it. A release build has none of it.
	sourceSets["debug"].kotlin.directories.add("src/dev/kotlin")
}

dependencies {
	implementation(project(":sveltynx"))
	val camera = "1.7.0"
	// An app's frame processor gets an ImageProxy.
	api("androidx.camera:camera-core:$camera")
	for (part in listOf("camera2", "lifecycle", "view", "video")) implementation("androidx.camera:camera-$part:$camera")
	when (scanner) {
		// 3.2 needs a newer Kotlin than the one of the Android plugin.
		"zxing" -> implementation("io.github.zxing-cpp:android:3.1.1")
		"google" -> implementation("com.google.android.gms:play-services-mlkit-barcode-scanning:18.3.1")
		"google-bundled" -> implementation("com.google.mlkit:barcode-scanning:17.3.0")
	}
}
