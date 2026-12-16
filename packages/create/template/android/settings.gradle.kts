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

// Packages of the app that have native code.
val modules = app.getProperty("modules").orEmpty().split(";").filter(String::isNotEmpty).associate {
	it.substringBefore("=") to it.substringAfter("=")
}
for ((name, folder) in modules) {
	include(":$name")
	project(":$name").projectDir = file(folder)
}
gradle.extra["modules"] = modules.keys.toList()
