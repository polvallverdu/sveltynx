plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.device"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("com.facebook.device.yearclass:yearclass:2.1.0")
}
