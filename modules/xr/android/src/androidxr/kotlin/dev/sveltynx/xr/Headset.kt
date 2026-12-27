package dev.sveltynx.xr

/** The immersive space of Android XR, through Jetpack XR. Only in a build that is not for Quest. */
internal object Headset {
	fun backend(): ImmersiveBackend? = AndroidXrBackend()
}
