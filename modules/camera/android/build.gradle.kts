import java.util.Properties

plugins { id("com.android.library") }

/** The reader that sveltynx.config.js chose. An app gets only that one's code. */
val scanner = (gradle.extra["app"] as Properties).getProperty("scanner") ?: "zxing"
val isGoogles = scanner.startsWith("google")
/** Google Play services has the reader, and every app on the phone uses the same one. */
val isLoadedLater = scanner == "google"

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
		if (isLoadedLater) manifest.srcFile("src/google/AndroidManifest.xml")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	val camera = "1.7.0"
	for (part in listOf("camera2", "lifecycle", "view")) implementation("androidx.camera:camera-$part:$camera")
	when (scanner) {
		// 3.2 needs a newer Kotlin than the one of the Android plugin.
		"zxing" -> implementation("io.github.zxing-cpp:android:3.1.1")
		"google" -> implementation("com.google.android.gms:play-services-mlkit-barcode-scanning:18.3.1")
		"google-bundled" -> implementation("com.google.mlkit:barcode-scanning:17.3.0")
	}
}
