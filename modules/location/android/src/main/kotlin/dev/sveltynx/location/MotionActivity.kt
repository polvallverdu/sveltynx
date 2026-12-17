package dev.sveltynx.location

/** Tells what the user is doing, such as walking, each time that Google Play services sees it. */
internal interface MotionActivity {
	/** Gives the error if Google Play services refuses. */
	fun start(answer: (Throwable?) -> Unit)

	fun stop()
}
