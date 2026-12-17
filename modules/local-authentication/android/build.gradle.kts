plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.localauthentication"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("androidx.biometric:biometric:1.1.0")
}
