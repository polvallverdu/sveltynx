package dev.sveltynx.xr

/**
 * The immersive space of Meta Quest. Only in the Quest build (`-Psveltynx.quest=true`).
 * Until it is written, a Quest shows the look-around view of phones.
 */
internal object Headset {
	fun backend(): ImmersiveBackend? = null
}
