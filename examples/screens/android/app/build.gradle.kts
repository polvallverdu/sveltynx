plugins { id("com.android.application") }

android {
	namespace = "dev.sveltynx.example"
	compileSdk = 37

	defaultConfig {
		applicationId = "dev.sveltynx.example"
		minSdk = 24
		targetSdk = 36
		versionCode = 1
		versionName = "1.0"
	}

	// Rspeedy's output, where main.lynx.bundle is.
	sourceSets["main"].assets.directories.add("../../dist")
	androidResources.ignoreAssetsPattern = "*.web.bundle:.rspeedy"
}

dependencies { implementation(project(":sveltynx")) }
