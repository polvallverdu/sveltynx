import java.util.Properties

pluginManagement {
	repositories {
		google()
		mavenCentral()
		gradlePluginPortal()
	}
}

dependencyResolutionManagement {
	repositories {
		google()
		mavenCentral()
	}
}

// "sveltynx android" writes it from sveltynx.config.js.
val settingsFile = file("../.sveltynx/android/app.properties")
require(settingsFile.exists()) { "Run \"bun run android\" once before opening this project" }
val app = Properties().apply { settingsFile.inputStream().use(::load) }

rootProject.name = "android"
include(":app", ":sveltynx")
project(":sveltynx").projectDir = file(app.getProperty("library"))
gradle.extra["app"] = app
