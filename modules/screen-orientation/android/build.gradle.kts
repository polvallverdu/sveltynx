plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.screenorientation"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
}
