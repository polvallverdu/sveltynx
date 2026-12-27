plugins { id("com.android.library") }

/**
 * Whether this is the build for Meta Quest, which the CLI asks for with `-Psveltynx.quest=true`. It
 * has Meta's code in `src/quest` and no Jetpack XR; every other build has `src/androidxr` and none
 * of Meta's.
 */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"
val headset = if (quest) "quest" else "androidxr"

/**
 * The system library of Android XR, as Google's stubs, which R8 must see: without it, it removes the
 * methods with which Jetpack XR's lambdas answer the system, which then crashes. The app compiles
 * against them only, so they are not in it.
 */
if (!quest) {
	rootProject.allprojects {
		pluginManager.withPlugin("com.android.application") {
			dependencies.add("compileOnly", "com.android.extensions.xr:extensions-xr:1.5.0")
		}
	}
}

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
	// What can be tested without a headset.
	sourceSets["test"].kotlin.directories.add("src/$headset/test/kotlin")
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
	} else {
		// Meta Spatial SDK, under the Meta Platform Technologies SDK License Agreement: the app's
		// developer gets it from Maven Central and accepts it. This package names it and has none of it.
		for (part in listOf("meta-spatial-sdk", "meta-spatial-sdk-toolkit", "meta-spatial-sdk-vr")) {
			implementation("com.meta.spatial:$part:0.15.0")
		}
	}
	testImplementation("junit:junit:4.13.2")
}
