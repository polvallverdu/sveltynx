plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.application"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("com.android.installreferrer:installreferrer:2.2")
}
