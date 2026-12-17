plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		consumerProguardFiles("consumer-rules.pro")
	}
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
	for (name in listOf("animated-base", "fresco")) {
		implementation("com.facebook.fresco:$name:$fresco") {
			for (part in listOf("imagepipeline-native", "nativeimagefilters", "nativeimagetranscoder")) {
				exclude("com.facebook.fresco", part)
			}
		}
	}
	// Material 3's own buttons, switches and progress bars, for `native-button` and the others.
	implementation("com.google.android.material:material:1.14.0")
	implementation("androidx.core:core-splashscreen:1.2.0")
	// `WebSocket`'s other half.
	implementation("com.squareup.okhttp3:okhttp:5.5.1")
}
