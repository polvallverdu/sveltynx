plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.dialogs"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("com.google.android.material:material:1.14.0")
}
