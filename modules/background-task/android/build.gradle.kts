plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.backgroundtask"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("androidx.work:work-runtime:2.11.0")
}
