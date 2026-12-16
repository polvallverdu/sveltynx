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

rootProject.name = "screens"
include(":app", ":sveltynx")
project(":sveltynx").projectDir = file("../../../packages/android")
