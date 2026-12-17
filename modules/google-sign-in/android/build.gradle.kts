plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.googlesignin"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("androidx.credentials:credentials:1.6.0")
	implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
	// 1.2.1 needs Kotlin 2.3, which is newer than the one in the Android Gradle plugin.
	implementation("com.google.android.libraries.identity.googleid:googleid:1.2.0")
	implementation("com.google.android.gms:play-services-base:18.10.0")
}
