plugins { id("com.android.library") }

/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"

android {
	namespace = "dev.sveltynx.googlesignin"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// Meta Quest gets a module that says what it lacks, without Google's libraries.
	for (name in listOf("debug", "release")) sourceSets[name].kotlin.directories.add(if (quest) "src/quest/kotlin" else "src/play/kotlin")
}

dependencies {
	implementation(project(":sveltynx"))
	if (quest) return@dependencies
	implementation("androidx.credentials:credentials:1.6.0")
	implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
	// 1.2.1 needs Kotlin 2.3, which is newer than the one in the Android Gradle plugin.
	implementation("com.google.android.libraries.identity.googleid:googleid:1.2.0")
	implementation("com.google.android.gms:play-services-base:18.10.0")
}
