plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.screens"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	compileOnly("org.lynxsdk.lynx:lynx:4.3.0")
	implementation("androidx.fragment:fragment-ktx:1.9.1")
}
