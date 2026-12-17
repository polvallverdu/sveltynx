plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.video"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	// The same version as the audio package's, so an app has Media3 once.
	for (part in listOf("exoplayer", "exoplayer-hls", "exoplayer-dash", "ui", "datasource")) {
		implementation("androidx.media3:media3-$part:1.11.1")
	}
}
