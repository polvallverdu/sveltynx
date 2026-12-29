import java.util.Properties

plugins { id("com.android.library") }

/** Whether sveltynx.config.js asks for encryption. An app gets one of the two builds of SQLite. */
val useSQLCipher = (gradle.extra["app"] as Properties).getProperty("useSQLCipher").toBoolean()

android {
	namespace = "dev.sveltynx.sqlite"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		consumerProguardFiles("consumer-rules.pro")
	}
	if (useSQLCipher) sourceSets["main"].jniLibs.directories.apply {
		clear()
		add("src/sqlcipher/jniLibs")
	}
	// `build-native.sh` strips it, and Gradle would look for an NDK to do it again.
	packaging.jniLibs.keepDebugSymbols += "**/libsveltynx_sqlite.so"
}

dependencies { implementation(project(":sveltynx")) }
