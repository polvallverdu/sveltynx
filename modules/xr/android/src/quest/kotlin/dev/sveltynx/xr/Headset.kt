package dev.sveltynx.xr

/** The immersive space of Meta Quest, with Meta Spatial SDK. Only in the Quest build (`-Psveltynx.quest=true`). */
internal object Headset {
	fun backend(): ImmersiveBackend? = QuestBackend()
}
