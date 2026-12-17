package dev.sveltynx.audio

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.annotation.OptIn
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/**
 * The player on the lock screen. Media3 shows it in a notification and keeps the app alive with a
 * foreground service while it plays. One player at a time.
 */
@OptIn(UnstableApi::class)
internal object Background {
	const val ENABLED = true
	var player: AudioPlayer? = null
		private set
	var session: MediaSession? = null
		private set
	var service: AudioService? = null

	fun show(context: Context, shown: AudioPlayer, seekForward: Boolean, seekBackward: Boolean) {
		if (player !== shown) hide()
		player = shown
		val made = session ?: MediaSession.Builder(context, shown.exo)
			.setId("sveltynx-audio-${shown.id}")
			.apply { launchIntent(context)?.let(::setSessionActivity) }
			.build()
			.also { session = it }
		made.setMediaButtonPreferences(
			buildList {
				if (seekBackward) add(button(CommandButton.ICON_SKIP_BACK, Player.COMMAND_SEEK_BACK, "Back"))
				if (seekForward) add(button(CommandButton.ICON_SKIP_FORWARD, Player.COMMAND_SEEK_FORWARD, "Forward"))
			},
		)
		if (shown.exo.isPlaying) started(context)
	}

	/**
	 * Media3 stops the service while nothing plays, so it starts again each time the player does.
	 * A running one takes the session in onStartCommand.
	 */
	fun started(context: Context) {
		context.startService(Intent(context, AudioService::class.java))
	}

	private fun button(icon: Int, command: Int, name: String) =
		CommandButton.Builder(icon).setPlayerCommand(command).setDisplayName(name).build()

	private fun launchIntent(context: Context): PendingIntent? {
		val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
		return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
	}

	fun hide() {
		val ending = session ?: return
		service?.let { if (it.isSessionAdded(ending)) it.removeSession(ending) }
		ending.release()
		session = null
		player = null
		// A service that is stopping takes no new session, so the next one starts another.
		service?.stopSelf()
		service = null
	}
}

/** Holds the session for Media3, which makes the notification and the foreground. */
@OptIn(UnstableApi::class)
class AudioService : MediaSessionService() {
	override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
		Background.service = this
		Background.session?.let { if (!isSessionAdded(it)) addSession(it) }
		return super.onStartCommand(intent, flags, startId)
	}

	override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = Background.session

	// The app was swiped away. Sound that is not playing has no reason to stay.
	override fun onTaskRemoved(rootIntent: Intent?) {
		val player = Background.session?.player
		if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
			Background.player?.let { Audio.remove(it.id) }
			stopSelf()
		}
	}

	override fun onDestroy() {
		if (Background.service === this) Background.service = null
		super.onDestroy()
	}
}
