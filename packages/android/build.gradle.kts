plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies {
	val lynx = "4.3.0"
	api("org.lynxsdk.lynx:lynx:$lynx")
	api("androidx.fragment:fragment-ktx:1.9.1")
	api("androidx.activity:activity-ktx:1.13.0")
	implementation("org.lynxsdk.lynx:lynx-jssdk:$lynx")
	implementation("org.lynxsdk.lynx:lynx-trace:$lynx")
	implementation("org.lynxsdk.lynx:primjs:$lynx")
	implementation("org.lynxsdk.lynx:lynx-service-log:$lynx")
	implementation("org.lynxsdk.lynx:lynx-service-image:$lynx")
	implementation("org.lynxsdk.lynx:xelement-input:$lynx")
	implementation("org.lynxsdk.lynx:xelement-overlay:$lynx")
	implementation("org.lynxsdk.lynx:xelement-svg:$lynx")
	implementation("com.facebook.fresco:fresco:3.6.0")
	implementation("androidx.core:core-splashscreen:1.2.0")
}
