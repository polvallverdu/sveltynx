package dev.sveltynx.haptics

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import android.view.View
import dev.sveltynx.Module
import dev.sveltynx.ModuleError

private class Feel(val timings: LongArray, val strengths: IntArray, val effect: Int? = null)

/** The effects are the phone's own where it has them, so they feel like those of other apps. */
private val FEELS = mapOf(
	"light" to Feel(longArrayOf(0, 20), intArrayOf(0, 60), 2),
	"soft" to Feel(longArrayOf(0, 30), intArrayOf(0, 40), 2),
	"medium" to Feel(longArrayOf(0, 25), intArrayOf(0, 120), 0),
	"rigid" to Feel(longArrayOf(0, 12), intArrayOf(0, 200), 0),
	"heavy" to Feel(longArrayOf(0, 35), intArrayOf(0, 220), 5),
	"selection" to Feel(longArrayOf(0, 10), intArrayOf(0, 50), 2),
	"success" to Feel(longArrayOf(0, 25, 90, 35), intArrayOf(0, 90, 0, 200)),
	"warning" to Feel(longArrayOf(0, 35, 110, 30), intArrayOf(0, 200, 0, 110)),
	"error" to Feel(longArrayOf(0, 25, 60, 25, 60, 40), intArrayOf(0, 150, 0, 150, 0, 240)),
)

/** Android's own touches, and the version that brought each. */
private val TOUCHES = mapOf(
	"confirm" to (30 to 16),
	"reject" to (30 to 17),
	"gesture-start" to (30 to 12),
	"gesture-end" to (30 to 13),
	"toggle-on" to (34 to 21),
	"toggle-off" to (34 to 22),
	"clock-tick" to (21 to HapticFeedbackConstants.CLOCK_TICK),
	"context-click" to (23 to HapticFeedbackConstants.CONTEXT_CLICK),
	"drag-start" to (34 to 25),
	"keyboard-tap" to (21 to HapticFeedbackConstants.KEYBOARD_TAP),
	"keyboard-press" to (27 to HapticFeedbackConstants.KEYBOARD_TAP),
	"keyboard-release" to (27 to 7),
	"long-press" to (21 to HapticFeedbackConstants.LONG_PRESS),
	"virtual-key" to (21 to HapticFeedbackConstants.VIRTUAL_KEY),
	"virtual-key-release" to (27 to 8),
	"no-haptics" to (34 to -1),
	"segment-tick" to (34 to 26),
	"segment-frequent-tick" to (34 to 27),
	"text-handle-move" to (27 to 9),
)

class HapticsModule : Module() {
	private val vibrator: Vibrator by lazy {
		if (Build.VERSION.SDK_INT >= 31) {
			(context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
		} else {
			@Suppress("DEPRECATION")
			context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
		}
	}

	init {
		function("vibrate") { args -> vibrate(find(FEELS, args.string(0))) }
		function("touch") { args ->
			val (version, touch) = find(TOUCHES, args.string(0))
			if (Build.VERSION.SDK_INT >= version) {
				activity.findViewById<View>(android.R.id.content).performHapticFeedback(touch)
			}
			Unit
		}
	}

	private fun <Value> find(all: Map<String, Value>, name: String) =
		all[name] ?: throw ModuleError("ERR_INVALID_ARGUMENT", "There is no haptic \"$name\"")

	private fun vibrate(feel: Feel) {
		when {
			Build.VERSION.SDK_INT >= 29 && feel.effect != null ->
				vibrator.vibrate(VibrationEffect.createPredefined(feel.effect))
			Build.VERSION.SDK_INT >= 26 ->
				vibrator.vibrate(VibrationEffect.createWaveform(feel.timings, feel.strengths, -1))
			else -> @Suppress("DEPRECATION") vibrator.vibrate(feel.timings, -1)
		}
	}
}
