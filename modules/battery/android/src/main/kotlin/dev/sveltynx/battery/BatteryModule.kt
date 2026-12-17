package dev.sveltynx.battery

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.PowerManager
import androidx.core.content.ContextCompat
import dev.sveltynx.Module

private const val UNKNOWN = 0
private const val UNPLUGGED = 1
private const val CHARGING = 2
private const val FULL = 3
private const val NOT_CHARGING = 4

/** Android calls "not charging" what is full, paused to protect the battery, or just plugged in. */
private fun state(status: Int, plugged: Int) = when (status) {
	BatteryManager.BATTERY_STATUS_FULL -> FULL
	BatteryManager.BATTERY_STATUS_CHARGING -> CHARGING
	BatteryManager.BATTERY_STATUS_NOT_CHARGING -> if (plugged != 0) NOT_CHARGING else UNPLUGGED
	BatteryManager.BATTERY_STATUS_DISCHARGING -> UNPLUGGED
	else -> UNKNOWN
}

private fun level(intent: Intent?): Double {
	val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
	val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
	return if (level != -1 && scale != -1) level / scale.toDouble() else -1.0
}

class BatteryModule : Module() {
	private val powerManager by lazy { context.getSystemService(Context.POWER_SERVICE) as PowerManager }
	private val receivers = mutableMapOf<String, BroadcastReceiver>()
	private var lastState = UNKNOWN
	private val observed = mutableSetOf<String>()
	private var isForeground = true

	init {
		asyncFunction("getBatteryLevel") { level(sticky()) }
		asyncFunction("getBatteryState") { sticky()?.let(::stateOf) ?: UNKNOWN }
		asyncFunction("isLowPowerModeEnabled") { powerManager.isPowerSaveMode }
		asyncFunction("isBatteryOptimizationEnabled") { !powerManager.isIgnoringBatteryOptimizations(context.packageName) }
	}

	/** The last news about the battery, which Android keeps for whoever asks. */
	private fun sticky() = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))

	private fun stateOf(intent: Intent) = state(
		intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1),
		intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0),
	)

	private val filters = mapOf(
		"levelChange" to {
			IntentFilter().apply {
				addAction(Intent.ACTION_BATTERY_LOW)
				addAction(Intent.ACTION_BATTERY_OKAY)
			}
		},
		"stateChange" to { IntentFilter(Intent.ACTION_BATTERY_CHANGED) },
		"powerModeChange" to { IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED) },
	)

	override fun onObserve(event: String, observed: Boolean) {
		stop(event)
		if (observed) this.observed.add(event) else this.observed.remove(event)
		if (observed && isForeground) start(event)
	}

	private fun start(event: String) {
		val filter = filters[event]?.invoke() ?: return
		if (event == "stateChange") lastState = sticky()?.let(::stateOf) ?: UNKNOWN
		val receiver = object : BroadcastReceiver() {
			override fun onReceive(context: Context, intent: Intent) {
				when (event) {
					"levelChange" -> emit(event, mapOf("batteryLevel" to level(sticky())))
					"stateChange" -> {
						val state = stateOf(intent)
						if (state == lastState) return
						lastState = state
						emit(event, mapOf("batteryState" to state))
					}
					else -> emit(event, mapOf("lowPowerMode" to powerManager.isPowerSaveMode))
				}
			}
		}
		ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
		receivers[event] = receiver
	}

	private fun stop(event: String) {
		receivers.remove(event)?.let(context::unregisterReceiver)
	}

	// Expo does not listen while the app is in the background.
	override fun onBackground() {
		isForeground = false
		for (event in receivers.keys.toList()) stop(event)
	}

	override fun onForeground() {
		isForeground = true
		for (event in observed) if (event !in receivers) start(event)
	}

	override fun onDestroy() {
		for (event in receivers.keys.toList()) stop(event)
	}
}
