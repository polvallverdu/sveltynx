plugins { id("com.android.library") }

/**
 * A published package brings the engine already built, in prebuilt/, so an app needs no C++ tools.
 * In this repository it is built from ../cpp with the NDK, which `scripts/prebuild.sh` also uses.
 */
val prebuilt = file("prebuilt")
/** `-Psveltynx.abis=x86_64` builds the engine for one emulator only, which is faster while developing. */
val abis = providers.gradleProperty("sveltynx.abis").orNull?.split(",")
	?: listOf("arm64-v8a", "armeabi-v7a", "x86_64", "x86")

android {
	namespace = "dev.sveltynx.audioapi"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		consumerProguardFiles("consumer-rules.pro")
		if (!prebuilt.exists()) {
			externalNativeBuild { cmake { arguments += listOf("-DANDROID_STL=c++_static") } }
			ndk { abiFilters += abis }
		}
	}
	if (prebuilt.exists()) {
		sourceSets["main"].jniLibs.directories.add(prebuilt.path)
	} else {
		ndkVersion = "30.0.16248370"
		externalNativeBuild { cmake { path = file("../cpp/CMakeLists.txt"); version = "4.1.2" } }
	}
}

// Oboe, which plays the sound, is built into the engine's library (see ../cpp/CMakeLists.txt).
dependencies { implementation(project(":sveltynx")) }
