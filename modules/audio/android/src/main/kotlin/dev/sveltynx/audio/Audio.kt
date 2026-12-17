package dev.sveltynx.audio

import android.content.Context
import java.lang.ref.WeakReference

/**
 * The players of the app. They live outside a page, because the one on the lock screen plays on
 * after its page is gone, and the next page takes it back. All of it is used on the main thread.
 */
internal object Audio {
	val players = mutableMapOf<String, AudioPlayer>()
	private var count = 0
	var mode = Mode()
	var active = true

	/** The module of the page that is open now. Events go to it. */
	private var module = WeakReference<AudioModule>(null)
	private var focusOf: Focus? = null

	fun focus(context: Context) = focusOf ?: Focus(context.applicationContext).also { focusOf = it }

	fun attach(page: AudioModule) {
		module = WeakReference(page)
		// The new page's JavaScript listens anew.
		for (player in players.values) player.observed = false
	}

	fun emit(event: String, data: Any?) {
		module.get()?.emit(event, data)
	}

	fun nextId() = "${++count}"

	/** The page is gone. Only the player on the lock screen stays, and only to play in the background. */
	fun pageGone(page: AudioModule) {
		if (module.get() === page) module = WeakReference(null)
		val stays = Background.player?.takeIf { mode.background }
		for (player in players.values.toList()) {
			if (player.owner === page && player !== stays) remove(player.id)
		}
		focusOf?.update()
	}

	fun remove(id: String) {
		val player = players.remove(id) ?: return
		if (Background.player === player) Background.hide()
		player.release()
		focusOf?.update()
	}

	data class Mode(
		val interruption: String = "doNotMix",
		val earpiece: Boolean = false,
		val background: Boolean = false,
	)

	val INTERRUPTION_MODES = setOf("mixWithOthers", "doNotMix", "doNotMixPersistent", "duckOthers")
}
