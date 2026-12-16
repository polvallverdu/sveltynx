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
include(":app", ":sveltynx-screens")
project(":sveltynx-screens").projectDir = file("../../../packages/screens/android")
