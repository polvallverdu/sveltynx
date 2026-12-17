import java.util.Properties

plugins { id("com.android.library") }

/** Whether sveltynx.config.js wants the motion activity, which Google Play services knows. */
val hasPlayServices = (gradle.extra["app"] as Properties).getProperty("motionActivityPlayServices") == "true"

android {
	namespace = "dev.sveltynx.location"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// An app gets the library, its code and its permission only when it wants them.
	for (name in listOf("debug", "release")) {
		sourceSets[name].kotlin.directories.add(if (hasPlayServices) "src/playServices/kotlin" else "src/none/kotlin")
		if (hasPlayServices) sourceSets[name].manifest.srcFile("src/playServices/AndroidManifest.xml")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	if (hasPlayServices) implementation("com.google.android.gms:play-services-location:21.3.0")
}
