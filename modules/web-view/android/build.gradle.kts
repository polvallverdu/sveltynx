plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.webview"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	// The bridge that checks origins, scripts before the page's own, and profiles for incognito.
	implementation("androidx.webkit:webkit:1.14.0")
}
