package dev.sveltynx.xr

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Surface
import androidx.activity.ComponentActivity

/**
 * The immersive space of Meta Quest, with Meta Spatial SDK. Horizon OS runs it as an activity of its
 * own, [QuestActivity], as Meta's hybrid apps do: the page's activity stays as it was behind it, and
 * the film plays on, lent to the activity's panel. Leaving goes back to the page.
 */
internal class QuestBackend : ImmersiveBackend {
	private var visit: QuestVisit<Surface>? = null
	private val main = Handler(Looper.getMainLooper())

	override fun isSupported(activity: ComponentActivity) = isQuest(activity)

	override fun open(activity: ComponentActivity, scene: Scene, host: SceneHost) {
		val wasOpen = QuestVisits.current != null
		val next = QuestVisit<Surface>(QuestLayout.place(scene), host::surfaceReady, host::surfaceGone, host::closed, scene.controls)
		visit = next
		QuestVisits.begin(next)
		val start = start@{
			if (next.state == QuestVisit.State.ENDED) return@start
			try {
				activity.startActivity(
					Intent(activity, QuestActivity::class.java).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
				)
			} catch (error: ActivityNotFoundException) {
				next.end(byUser = false)
				host.failed(error.message ?: "The immersive space did not open")
			}
		}
		// The activity of the one before finishes first, and this one starts anew.
		if (wasOpen) main.post(start) else start()
	}

	override fun update(scene: Scene) {
		visit?.update(QuestLayout.place(scene))
	}

	override fun close() {
		visit?.end(byUser = false)
		visit = null
	}

	companion object {
		/** Horizon OS: Meta's or Oculus's headset, which tracks the head. */
		fun isQuest(context: Context): Boolean {
			val maker = Build.MANUFACTURER
			val byMaker = maker.equals("Oculus", ignoreCase = true) ||
				(maker.equals("Meta", ignoreCase = true) && Build.MODEL.contains("Quest", ignoreCase = true))
			return byMaker && context.packageManager.hasSystemFeature(PackageManager.FEATURE_VR_HEADTRACKING)
		}
	}
}
