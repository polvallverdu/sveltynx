package dev.sveltynx.xr

/** What the immersive activity does for a visit, while it is open. */
internal interface QuestDoor {
	/** Shows [placement] on a new panel, as Meta's panels keep their shape. */
	fun replace(placement: QuestPlacement)

	/** Goes back to the page. */
	fun leave()
}

/**
 * One time in the immersive space, from the backend's `open` until it ends. The page's activity and
 * the immersive activity both hold it, as they are two activities of one process. Everything runs on
 * the main thread. [S] is Android's `Surface`, and anything in tests.
 */
internal class QuestVisit<S>(
	placement: QuestPlacement,
	private val ready: (S) -> Unit,
	private val gone: (S) -> Unit,
	/** The user or the system ended it. */
	private val closed: () -> Unit,
	/** The module's controls, a `View` that the immersive activity puts in a panel. */
	val controls: Any? = null,
) {
	enum class State { WAITING, SHOWN, ENDED }

	var placement = placement
		private set
	var state = State.WAITING
		private set
	private var surface: S? = null

	/** The immersive activity, once it is open. */
	var door: QuestDoor? = null

	/** A panel has its surface. */
	fun show(next: S) {
		if (state == State.ENDED) return
		surface?.let(gone)
		surface = next
		state = State.SHOWN
		ready(next)
	}

	/** A panel is going away with its surface. */
	fun lose(old: S) {
		if (surface !== old) return
		surface = null
		state = State.WAITING
		gone(old)
	}

	/** The panel and its surface are going away. */
	fun loseCurrent() {
		surface?.let(::lose)
	}

	/** The size, projection or stereo changed. A new panel is made only when the old one cannot show it. */
	fun update(next: QuestPlacement) {
		if (state == State.ENDED) return
		val old = placement
		placement = next
		if (!old.fits(next)) door?.replace(next)
	}

	/** It ends. [byUser] when the user or the system ended it, not the app. Only the first time counts. */
	fun end(byUser: Boolean) {
		if (state == State.ENDED) return
		state = State.ENDED
		surface?.let(gone)
		surface = null
		if (QuestVisits.current === this) QuestVisits.current = null
		door?.leave()
		door = null
		if (byUser) closed()
	}
}

/** The one visit there can be, as a headset has one immersive space. */
internal object QuestVisits {
	var current: QuestVisit<*>? = null

	/** Starts [next], and ends the one before as the app would. */
	fun begin(next: QuestVisit<*>) {
		current?.end(byUser = false)
		current = next
	}
}
