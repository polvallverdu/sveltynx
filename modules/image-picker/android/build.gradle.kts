plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.imagepicker"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("androidx.exifinterface:exifinterface:1.4.1")
}
