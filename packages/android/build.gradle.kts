plugins {
	id("com.android.library")
	// Jetpack Compose, for `native-compose-host`. It is the version of Kotlin that the Android plugin has.
	id("org.jetbrains.kotlin.plugin.compose") version "2.4.21"
}

/** What sveltynx.config.js says. Android Studio without "sveltynx android" has none of it. */
val app = gradle.extra.properties["app"] as? java.util.Properties

/**
 * The launcher of Android TV, and the window's first size on a headset, as sveltynx.config.js asks.
 * They are here, as each app has this library, also one whose Android project is older than them. The
 * file is not in the build folder, which `clean` would empty after Gradle wrote it.
 */
val chosen = rootProject.file(".gradle/sveltynx/AndroidManifest.xml").apply {
	val tv = app?.getProperty("tv") == "true"
	val width = app?.getProperty("headsetWidth").orEmpty()
	val height = app?.getProperty("headsetHeight").orEmpty()
	val text = buildString {
		appendLine("""<manifest xmlns:android="http://schemas.android.com/apk/res/android">""")
		// A TV has no touch screen, which the main manifest says too.
		if (tv) appendLine("""	<uses-feature android:name="android.software.leanback" android:required="false" />""")
		appendLine(if (tv) """	<application android:banner="@drawable/sveltynx_banner">""" else "	<application>")
		if (tv || width.isNotEmpty()) {
			appendLine(
				if (tv) """		<activity android:name="dev.sveltynx.SveltynxActivity" android:exported="true">"""
				else """		<activity android:name="dev.sveltynx.SveltynxActivity">""",
			)
			// Android XR and Meta Quest open the window at this size, which the user can change.
			if (width.isNotEmpty()) appendLine("""			<layout android:defaultWidth="${width}dp" android:defaultHeight="${height}dp" />""")
			if (tv) appendLine(
				"""			<intent-filter>
				<action android:name="android.intent.action.MAIN" />
				<category android:name="android.intent.category.LEANBACK_LAUNCHER" />
			</intent-filter>""",
			)
			appendLine("		</activity>")
		}
		appendLine("	</application>")
		appendLine("</manifest>")
	}
	parentFile.mkdirs()
	if (!exists() || readText() != text) writeText(text)
}

android {
	namespace = "dev.sveltynx"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		consumerProguardFiles("consumer-rules.pro")
	}
	buildFeatures { compose = true }
	// Not in "main", which has the library's own manifest.
	for (name in listOf("debug", "release")) sourceSets[name].manifest.srcFile(chosen)
}

dependencies {
	val lynx = "4.3.0"
	api("org.lynxsdk.lynx:lynx:$lynx")
	api("androidx.fragment:fragment-ktx:1.9.1")
	api("androidx.activity:activity-ktx:1.13.0")
	api("androidx.core:core-ktx:1.18.0")
	api("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
	implementation("org.lynxsdk.lynx:lynx-jssdk:$lynx")
	implementation("org.lynxsdk.lynx:lynx-trace:$lynx")
	implementation("org.lynxsdk.lynx:primjs:$lynx")
	implementation("org.lynxsdk.lynx:lynx-service-log:$lynx")
	implementation("org.lynxsdk.lynx:lynx-service-image:$lynx")
	implementation("org.lynxsdk.lynx:xelement-input:$lynx")
	implementation("org.lynxsdk.lynx:xelement-overlay:$lynx")
	implementation("org.lynxsdk.lynx:xelement-svg:$lynx")
	// Lynx loads images with it, and does not fit a newer one. Its native parts are not made for the
	// 16 KB memory pages that Google Play asks for. It works without them, with
	// our own `Bitmaps`.
	val fresco = "2.6.0"
	// GIF and moving WebP pictures: `animated-gif-lite` reads GIF with Android's own `Movie`, and
	// `AnimatedWebp.kt` reads WebP. Fresco's `animated-gif` and `animated-webp` are native code.
	for (name in listOf("animated-base", "animated-gif-lite", "fresco")) {
		implementation("com.facebook.fresco:$name:$fresco") {
			for (part in listOf("imagepipeline-native", "nativeimagefilters", "nativeimagetranscoder")) {
				exclude("com.facebook.fresco", part)
			}
		}
	}
	// Material's colors: the phone's own (Material You), or the ones it makes from a seed color.
	implementation("com.google.android.material:material:1.14.0")
	// Jetpack Compose's Material 3, for the views of `@sveltynx/kit/jetpack-compose`.
	implementation(platform("androidx.compose:compose-bom:2026.09.00"))
	implementation("androidx.compose.material3:material3")
	implementation("androidx.compose.material:material-icons-core:1.7.8")
	implementation("androidx.core:core-splashscreen:1.2.0")
	// `WebSocket`'s other half.
	implementation("com.squareup.okhttp3:okhttp:5.5.1")
	// The inspector of the development app, when the config asks for it. It is large.
	if (app?.getProperty("inspector") == "true") {
		debugImplementation("org.lynxsdk.lynx:lynx-devtool:$lynx")
		debugImplementation("org.lynxsdk.lynx:lynx-service-devtool:$lynx")
	}
}
