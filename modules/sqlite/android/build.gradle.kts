plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.sqlite"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		consumerProguardFiles("consumer-rules.pro")
	}
	// `build-native.sh` strips it, and Gradle would look for an NDK to do it again.
	packaging.jniLibs.keepDebugSymbols += "**/libsveltynx_sqlite.so"
}

dependencies { implementation(project(":sveltynx")) }
