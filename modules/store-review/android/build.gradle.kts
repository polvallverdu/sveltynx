plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.storereview"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("com.google.android.play:review:2.0.1")
}
