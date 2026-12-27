import java.util.Properties

plugins { id("com.android.library") }

/** Whether sveltynx.config.js wants the past steps, which Google Play services keeps. */
/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"
val hasPlayServices = (gradle.extra["app"] as Properties).getProperty("pedometerPlayServices") == "true" && !quest

android {
	namespace = "dev.sveltynx.sensors"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// An app gets the library and its code only when it wants them.
	for (name in listOf("debug", "release")) {
		sourceSets[name].kotlin.directories.add(if (hasPlayServices) "src/playServices/kotlin" else "src/none/kotlin")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	if (hasPlayServices) implementation("com.google.android.gms:play-services-fitness:21.3.0")
}
