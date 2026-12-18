plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.alternateappicons"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies { implementation(project(":sveltynx")) }
