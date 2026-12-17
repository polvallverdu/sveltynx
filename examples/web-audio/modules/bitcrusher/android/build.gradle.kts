plugins { id("com.android.library") }

android {
	namespace = "dev.sveltynx.webaudio.bitcrusher"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
}

dependencies { implementation(project(":sveltynx_audio_api")) }
