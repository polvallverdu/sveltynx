import java.util.Properties

plugins { id("com.android.application") }

/** What sveltynx.config.js says. */
val app = gradle.extra["app"] as Properties

android {
	namespace = "app.sveltynx"
	compileSdk = 37

	defaultConfig {
		applicationId = app.getProperty("id")
		// "sveltynx android --quest" makes the build for Meta Quest, whose store takes 29 and newer.
		minSdk = if (providers.gradleProperty("sveltynx.quest").orNull == "true") 32 else 24
		targetSdk = 36
		versionCode = app.getProperty("build").toInt()
		versionName = app.getProperty("version")
		for (name in listOf("scheme", "host", "server", "devBundle", "devServer")) {
			manifestPlaceholders[name] = app.getProperty(name)
		}
		manifestPlaceholders["cleartext"] = app.getProperty("server").startsWith("http:").toString()
	}

	// The key of "sveltynx key". "sveltynx android --store" hands it over.
	val store = System.getenv("SVELTYNX_KEYSTORE")?.let { keystore ->
		signingConfigs.create("store") {
			storeFile = file(keystore)
			storePassword = System.getenv("SVELTYNX_KEYSTORE_PASSWORD")
			keyAlias = System.getenv("SVELTYNX_KEY_ALIAS")
			keyPassword = System.getenv("SVELTYNX_KEY_PASSWORD")
		}
	}

	buildTypes {
		debug { manifestPlaceholders["cleartext"] = "true" }
		release {
			// Without a key of your own it is signed for trying it out, which a store refuses.
			signingConfig = store ?: signingConfigs["debug"]
			// Leaves out the code and pictures that the app does not use.
			isMinifyEnabled = true
			isShrinkResources = true
			proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
		}
	}

	// The bundle, the icon, the colors and the name that "sveltynx android" makes.
	sourceSets["main"].apply {
		assets.directories.add("../../.sveltynx/bundle")
		res.directories.add("../../.sveltynx/android/res")
	}
	// The launcher's shortcuts and the icons that the user can choose, over the manifest's own.
	for (type in listOf("debug", "release")) sourceSets[type].manifest.srcFile("../../.sveltynx/android/AndroidManifest.xml")
	androidResources.ignoreAssetsPattern = ".rspeedy"
}

dependencies {
	implementation(project(":sveltynx"))
	for (name in gradle.extra["modules"] as List<*>) implementation(project(":$name"))
}
