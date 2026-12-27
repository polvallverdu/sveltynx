import java.util.Properties

plugins { id("com.android.library") }

/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"
/**
 * Only an app that says its Firebase project gets Firebase, as the others have no use for it. Meta
 * Quest has no Firebase Cloud Messaging: its notifications from a server are Meta's own.
 */
val hasPush = (gradle.extra["app"] as Properties).getProperty("firebase").toBoolean() && !quest

android {
	namespace = "dev.sveltynx.notifications"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// Not in "main", which can have only one manifest.
	for (name in listOf("debug", "release")) sourceSets[name].apply {
		kotlin.directories.add(if (hasPush) "src/push/kotlin" else if (quest) "src/quest/kotlin" else "src/withoutPush/kotlin")
		if (hasPush) manifest.srcFile("src/push/AndroidManifest.xml")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	if (hasPush) implementation("com.google.firebase:firebase-messaging:26.0.3")
}
