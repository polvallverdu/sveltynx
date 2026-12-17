plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.speech"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
}
