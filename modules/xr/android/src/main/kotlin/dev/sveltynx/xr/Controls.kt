package dev.sveltynx.xr

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.media3.common.Player
import androidx.media3.common.text.CueGroup
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerControlView
import androidx.media3.ui.SubtitleView

/**
 * What stays in front of the user while a picture or film is around them: a button that closes it,
 * and for a film its subtitles and Media3's controls, which play, seek and choose the subtitles.
 */
@OptIn(UnstableApi::class)
internal class Controls(context: Context, private val player: ExoPlayer?, onClose: () -> Unit) : FrameLayout(context) {
	private val subtitles = SubtitleView(context)
	private val cues = object : Player.Listener {
		override fun onCues(cueGroup: CueGroup) = subtitles.setCues(cueGroup.cues)
	}

	private fun dp(value: Int) =
		TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()

	/** Its size as a panel in space, in pixels. */
	val panelWidth get() = dp(560)
	val panelHeight get() = dp(if (player != null) 220 else 64)

	init {
		val column = LinearLayout(context).apply {
			orientation = LinearLayout.VERTICAL
			gravity = Gravity.BOTTOM
		}
		if (player != null) {
			subtitles.setUserDefaultStyle()
			subtitles.setUserDefaultTextSize()
			column.addView(subtitles, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
			player.addListener(cues)
			val controls = PlayerControlView(context).apply {
				this.player = player
				showTimeoutMs = 0
				setShowSubtitleButton(true)
				show()
			}
			column.addView(controls, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
		}
		addView(column, LayoutParams(MATCH_PARENT, MATCH_PARENT))
		val close = TextView(context).apply {
			text = "✕"
			contentDescription = "Close"
			setTextColor(Color.WHITE)
			setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
			gravity = Gravity.CENTER
			isFocusable = true
			isClickable = true
			background = GradientDrawable().apply {
				shape = GradientDrawable.OVAL
				setColor(Color.argb(160, 0, 0, 0))
			}
			setOnClickListener { onClose() }
		}
		addView(close, LayoutParams(dp(48), dp(48), Gravity.TOP or Gravity.END).apply { setMargins(dp(8), dp(8), dp(8), dp(8)) })
	}

	fun release() {
		player?.removeListener(cues)
	}
}
