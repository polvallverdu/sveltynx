import java.util.Properties

plugins { id("com.android.application") }

/** What sveltynx.config.js says. */
val app = gradle.extra["app"] as Properties

android {
	namespace = "app.sveltynx"
	compileSdk = 37

	defaultConfig {
		applicationId = app.getProperty("id")
		minSdk = 24
		targetSdk = 36
		versionCode = app.getProperty("build").toInt()
		versionName = app.getProperty("version")
		for (name in listOf("scheme", "host", "server", "devBundle", "devServer")) {
			manifestPlaceholders[name] = app.getProperty(name)
		}
		manifestPlaceholders["cleartext"] = app.getProperty("server").startsWith("http:").toString()
	}

	buildTypes {
		debug { manifestPlaceholders["cleartext"] = "true" }
		// Signed for trying it out. A store wants a key of your own here.
		release { signingConfig = signingConfigs["debug"] }
	}

	// The bundle, the icon, the colors and the name that "sveltynx android" makes.
	sourceSets["main"].apply {
		assets.directories.add("../../.sveltynx/bundle")
		res.directories.add("../../.sveltynx/android/res")
	}
	androidResources.ignoreAssetsPattern = ".rspeedy"
}

dependencies {
	implementation(project(":sveltynx"))
	for (name in gradle.extra["modules"] as List<*>) implementation(project(":$name"))
}
