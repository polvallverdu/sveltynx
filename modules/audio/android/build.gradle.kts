plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.audio"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	// The video package takes the same version, so an app has Media3 once.
	for (part in listOf("exoplayer", "exoplayer-hls", "exoplayer-dash")) {
		implementation("androidx.media3:media3-$part:1.11.1")
	}
}
