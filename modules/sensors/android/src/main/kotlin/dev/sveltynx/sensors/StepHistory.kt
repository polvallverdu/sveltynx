package dev.sveltynx.sensors

/** The steps of the past, which Google Play services records once the app subscribes. */
internal interface StepHistory {
	fun isAvailable(): Boolean

	suspend fun subscribe()

	suspend fun unsubscribe()

	suspend fun count(start: Long, end: Long): Long
}
