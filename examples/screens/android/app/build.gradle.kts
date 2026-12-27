plugins { id("com.android.application") }

android {
	namespace = "dev.sveltynx.example"
	compileSdk = 37

	defaultConfig {
		applicationId = "dev.sveltynx.example"
		// "sveltynx android --quest" makes the build for Meta Quest, whose store takes 29 and newer.
		minSdk = if (providers.gradleProperty("sveltynx.quest").orNull == "true") 32 else 24
		targetSdk = 36
		versionCode = 1
		versionName = "1.0"
	}

	// Rspeedy's output, where main.lynx.bundle is.
	sourceSets["main"].assets.directories.add("../../dist")
	androidResources.ignoreAssetsPattern = "*.web.bundle:.rspeedy"
}

dependencies { implementation(project(":sveltynx")) }
