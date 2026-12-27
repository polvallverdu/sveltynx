import java.util.Properties

plugins { id("com.android.library") }

val app = gradle.extra["app"] as Properties

/** The build for Meta Quest, which has no Google Play services. `sveltynx android --quest` makes it. */
val quest = providers.gradleProperty("sveltynx.quest").orNull == "true"

/** Whether sveltynx.config.js wants the motion activity, which Google Play services knows. */
val hasPlayServices = app.getProperty("motionActivityPlayServices") == "true" && !quest

/**
 * Whether it may follow the phone while the app is closed, and keep running with a notification.
 * Meta's store refuses the permission for the background.
 */
val hasBackground = app.getProperty("backgroundLocation") == "true" && !quest
val hasService = app.getProperty("locationService") == "true"

/**
 * The permissions and parts that the app asked for. A library has one manifest of its own besides
 * "main", so this one is made from the choices. Google Play asks about each of them.
 */
val chosen = layout.buildDirectory.file("sveltynx/AndroidManifest.xml").get().asFile.apply {
	val parts = buildList {
		if (hasPlayServices) {
			add("""<uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />""")
			// What Android 9 and older have in its place. The user is not asked for it.
			add("""<uses-permission android:name="com.google.android.gms.permission.ACTIVITY_RECOGNITION" android:maxSdkVersion="28" />""")
		}
		if (hasBackground) {
			add("""<uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />""")
			add("""<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />""")
		}
		if (hasService) {
			add("""<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />""")
			add("""<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />""")
			add("""<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />""")
		}
	}
	val application = buildList {
		if (hasBackground) {
			add("""<receiver android:name="dev.sveltynx.location.LocationBoot" android:exported="false"><intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /><action android:name="android.intent.action.MY_PACKAGE_REPLACED" /></intent-filter></receiver>""")
		}
		if (hasService) {
			add("""<service android:name="dev.sveltynx.location.LocationService" android:exported="false" android:foregroundServiceType="location" />""")
		}
	}
	parentFile.mkdirs()
	val text = """<manifest xmlns:android="http://schemas.android.com/apk/res/android">
	${parts.joinToString("\n\t")}
	<application>
		${application.joinToString("\n\t\t")}
	</application>
</manifest>
"""
	if (!exists() || readText() != text) writeText(text)
}

android {
	namespace = "dev.sveltynx.location"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// An app gets the library, its code and its permission only when it wants them.
	for (name in listOf("debug", "release")) {
		sourceSets[name].kotlin.directories.add(if (hasPlayServices) "src/playServices/kotlin" else "src/none/kotlin")
		sourceSets[name].manifest.srcFile(chosen)
	}
}

dependencies {
	implementation(project(":sveltynx"))
	if (hasPlayServices) implementation("com.google.android.gms:play-services-location:21.3.0")
}
