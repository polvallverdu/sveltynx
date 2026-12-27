plugins { id("com.android.library") }

/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"

android {
	namespace = "dev.sveltynx.application"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// The Play Store says where the user found the app. Meta Quest has none.
	for (name in listOf("debug", "release")) sourceSets[name].kotlin.directories.add(if (quest) "src/quest/kotlin" else "src/play/kotlin")
}

dependencies {
	implementation(project(":sveltynx"))
	if (!quest) implementation("com.android.installreferrer:installreferrer:2.2")
}
