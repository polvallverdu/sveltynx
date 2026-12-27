plugins { id("com.android.library") }

/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"

android {
	namespace = "dev.sveltynx.storereview"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// Meta Quest gets a module that says what it lacks, without Google's libraries.
	for (name in listOf("debug", "release")) sourceSets[name].kotlin.directories.add(if (quest) "src/quest/kotlin" else "src/play/kotlin")
}

dependencies {
	implementation(project(":sveltynx"))
	if (!quest) implementation("com.google.android.play:review:2.0.1")
}
