plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.purchases"
	compileSdk = 37
	defaultConfig {
		minSdk = 24
		consumerProguardFiles("consumer-rules.pro")
	}
}

dependencies {
	implementation(project(":sveltynx"))
	// RevenueCat's own layer for its SDKs in other languages, on purchases-android. The Amazon
	// Appstore's SDK comes with it, and Sveltynx does not support that store.
	implementation("com.revenuecat.purchases:purchases-hybrid-common:21.10.0") {
		exclude(group = "com.revenuecat.purchases", module = "purchases-store-amazon")
	}
}

// Lynx brings Kotlin's old kotlin-android-extensions-runtime, and RevenueCat kotlin-parcelize-runtime,
// which has the same classes and more. The app keeps the second one.
rootProject.allprojects {
	dependencies.modules.module("org.jetbrains.kotlin:kotlin-android-extensions-runtime") {
		replacedBy("org.jetbrains.kotlin:kotlin-parcelize-runtime", "It has the same classes")
	}
}
