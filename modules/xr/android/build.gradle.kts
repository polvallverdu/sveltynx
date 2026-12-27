plugins { id("com.android.library") }

/**
 * Whether this is the build for Meta Quest, which the CLI asks for with `-Psveltynx.quest=true`. It
 * has Meta's code in `src/quest` and no Jetpack XR; every other build has `src/androidxr` and none
 * of Meta's.
 */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"
val headset = if (quest) "quest" else "androidxr"

android {
	namespace = "dev.sveltynx.xr"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		consumerProguardFiles("consumer-rules.pro")
	}
	// Not in "main", which can have only one manifest.
	for (name in listOf("debug", "release")) sourceSets[name].apply {
		kotlin.directories.add("src/$headset/kotlin")
		manifest.srcFile("src/$headset/AndroidManifest.xml")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	// The player of `@sveltynx/video`, whose picture the immersive space borrows.
	implementation(project(":sveltynx_video"))
	for (part in listOf("exoplayer", "ui")) implementation("androidx.media3:media3-$part:1.11.1")
	if (!quest) {
		// Stable, and minSdk 24 like the app's. On a phone it is there but never opens a space.
		implementation("androidx.xr.scenecore:scenecore:1.0.1")
		implementation("androidx.xr.runtime:runtime:1.0.0")
	}
}
