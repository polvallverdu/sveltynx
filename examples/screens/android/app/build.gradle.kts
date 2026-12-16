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

dependencies {
	implementation(project(":sveltynx-screens"))
	val lynx = "4.3.0"
	implementation("org.lynxsdk.lynx:lynx:$lynx")
	implementation("org.lynxsdk.lynx:lynx-jssdk:$lynx")
	implementation("org.lynxsdk.lynx:lynx-trace:$lynx")
	implementation("org.lynxsdk.lynx:primjs:$lynx")
	implementation("org.lynxsdk.lynx:lynx-service-log:$lynx")
	implementation("androidx.fragment:fragment-ktx:1.9.1")
	implementation("androidx.activity:activity-ktx:1.13.0")
}
