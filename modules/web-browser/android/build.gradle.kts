import java.util.Properties

plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.webbrowser"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		manifestPlaceholders["scheme"] = (gradle.extra["app"] as Properties).getProperty("scheme")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("androidx.browser:browser:1.10.0")
}
