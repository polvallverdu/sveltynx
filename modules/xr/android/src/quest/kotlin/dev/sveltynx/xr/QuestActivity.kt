package dev.sveltynx.xr

import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.Surface
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import com.meta.spatial.core.Entity
import com.meta.spatial.core.Pose
import com.meta.spatial.core.Quaternion
import com.meta.spatial.core.Query
import com.meta.spatial.core.SpatialFeature
import com.meta.spatial.core.SystemBase
import com.meta.spatial.core.Vector3
import com.meta.spatial.runtime.ButtonBits
import com.meta.spatial.runtime.ReferenceSpace
import com.meta.spatial.runtime.StereoMode
import com.meta.spatial.toolkit.AppSystemActivity
import com.meta.spatial.toolkit.Controller
import com.meta.spatial.toolkit.DpPerMeterDisplayOptions
import com.meta.spatial.toolkit.Equirect180ShapeOptions
import com.meta.spatial.toolkit.Equirect360ShapeOptions
import com.meta.spatial.toolkit.MediaPanelRenderOptions
import com.meta.spatial.toolkit.MediaPanelSettings
import com.meta.spatial.toolkit.Panel
import com.meta.spatial.toolkit.PanelRegistration
import com.meta.spatial.toolkit.PixelDisplayOptions
import com.meta.spatial.toolkit.QuadShapeOptions
import com.meta.spatial.toolkit.Transform
import com.meta.spatial.toolkit.UIPanelSettings
import com.meta.spatial.toolkit.VideoSurfacePanelRegistration
import com.meta.spatial.toolkit.ViewPanelRegistration
import com.meta.spatial.vr.VRFeature

/**
 * The immersive space of Meta Spatial SDK, which shows [QuestVisits.current]: the picture on a media
 * panel, a screen or the inside of a sphere, and the module's controls on a panel low in front.
 * Back, the controller's B, Y or menu button, or the left hand's menu pinch leave it, and the page
 * comes back as it was, as in Meta's hybrid sample.
 */
class QuestActivity : AppSystemActivity() {
	private var visit: QuestVisit<Surface>? = null
	private var media: Entity? = null
	/** The number of the media panel now. Each placement that needs another shape gets a new one. */
	private var mediaId = MEDIA
	private var isLeaving = false
	private var backCallback: Any? = null
	private val door = object : QuestDoor {
		override fun replace(placement: QuestPlacement) = this@QuestActivity.replace(placement)

		override fun leave() = this@QuestActivity.leave()
	}

	override fun registerFeatures(): List<SpatialFeature> = listOf(VRFeature(this))

	override fun onCreate(savedInstanceState: Bundle?) {
		// `super.onCreate` registers the panels, which need to know what they show.
		@Suppress("UNCHECKED_CAST")
		visit = (QuestVisits.current as? QuestVisit<Surface>)?.takeIf { it.state != QuestVisit.State.ENDED }
		super.onCreate(savedInstanceState)
		val visit = visit
		// Opened again from elsewhere, or after Android ended the app: there is nothing to show.
		if (visit == null) {
			leave()
			return
		}
		visit.door = door
		systemManager.registerSystem(LeaveButtons())
		if (Build.VERSION.SDK_INT >= 33) {
			val callback = OnBackInvokedCallback { visit.end(byUser = true) }
			onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
			backCallback = callback
		}
	}

	override fun registerPanels(): List<PanelRegistration> {
		val visit = visit ?: return emptyList()
		return listOf(mediaPanel(MEDIA, visit.placement), controlsPanel(visit))
	}

	override fun onSceneReady() {
		super.onSceneReady()
		val visit = visit ?: return
		// From the floor, so that the Meta button recenters it.
		scene.setReferenceSpace(ReferenceSpace.LOCAL_FLOOR)
		media = Entity.create(Panel(mediaId), Transform(poseOf(visit.placement)))
		Entity.create(
			Panel(CONTROLS),
			Transform(
				Pose(
					Vector3(0f, QuestLayout.CONTROLS_HEIGHT, QuestLayout.CONTROLS_DISTANCE),
					Quaternion(QuestLayout.CONTROLS_TILT, 0f, 0f),
				),
			),
		)
	}

	/** The film or the picture, on a panel that hands its surface to the module. */
	private fun mediaPanel(id: Int, placement: QuestPlacement) = VideoSurfacePanelRegistration(
		id,
		surfaceConsumer = { _, surface -> visit?.show(surface) },
		settingsCreator = { _ ->
			MediaPanelSettings(
				shape = when (val shape = placement.shape) {
					is QuestShape.Screen -> QuadShapeOptions(width = shape.width, height = shape.tall)
					is QuestShape.Sphere ->
						if (shape.isHalf) Equirect180ShapeOptions(radius = shape.radius) else Equirect360ShapeOptions(radius = shape.radius)
				},
				// A film's decoder sets its own size. A picture is drawn at this one.
				display = PixelDisplayOptions(width = placement.width, height = placement.height),
				rendering = MediaPanelRenderOptions(
					stereoMode = when (placement.stereo) {
						Stereo.MONO -> StereoMode.None
						Stereo.SIDE_BY_SIDE -> StereoMode.LeftRight
						Stereo.TOP_BOTTOM -> StereoMode.UpDown
					},
					// A sphere is behind everything, as the controls are inside it.
					zIndex = if (placement.shape is QuestShape.Sphere) -1 else 0,
				),
			)
		},
	)

	/** The module's controls. They keep the page's context, as they belong to its page. */
	private fun controlsPanel(visit: QuestVisit<Surface>): PanelRegistration {
		val view = visit.controls as? View
		val controls = view as? Controls
		val width = controls?.panelWidth ?: 1200
		val height = controls?.panelHeight ?: 400
		val meters = (controls?.let { it.panelWidth / it.resources.displayMetrics.density } ?: 560f) / QuestLayout.CONTROLS_DP_PER_METER
		return ViewPanelRegistration(
			CONTROLS,
			{ _, context ->
				(view?.parent as? ViewGroup)?.removeView(view)
				view ?: FrameLayout(context)
			},
			{ _ ->
				UIPanelSettings(
					shape = QuadShapeOptions(width = meters, height = meters * height / width),
					display = DpPerMeterDisplayOptions(dpPerMeter = QuestLayout.CONTROLS_DP_PER_METER),
				)
			},
		)
	}

	private fun poseOf(placement: QuestPlacement) = when (val shape = placement.shape) {
		is QuestShape.Screen -> Pose(Vector3(0f, shape.height, shape.distance))
		// Around the user. The radii are so large that the height of the eyes does not matter.
		is QuestShape.Sphere -> Pose(Vector3(0f, 0f, 0f))
	}

	private fun replace(placement: QuestPlacement) {
		val visit = visit ?: return
		// The old panel's surface goes with it, so the module stops drawing first. The new one comes to `show`.
		visit.loseCurrent()
		media?.destroy()
		mediaId += 1
		registerPanel(mediaPanel(mediaId, placement))
		media = Entity.create(Panel(mediaId), Transform(poseOf(placement)))
	}

	/** B, Y and the menu button leave. A hand's menu pinch is the menu button too. */
	private inner class LeaveButtons : SystemBase() {
		override fun execute() {
			val buttons = ButtonBits.ButtonB or ButtonBits.ButtonY or ButtonBits.ButtonMenu
			for (entity in Query.where { has(Controller.id) }.eval()) {
				val controller = entity.getComponent<Controller>()
				if (controller.isActive && controller.isReleased(buttons)) {
					visit?.end(byUser = true)
					return
				}
			}
		}
	}

	@Deprecated("Android before 13 calls it")
	@Suppress("DEPRECATION")
	override fun onBackPressed() {
		visit?.end(byUser = true) ?: leave()
	}

	override fun dispatchKeyEvent(event: KeyEvent): Boolean {
		if (event.keyCode != KeyEvent.KEYCODE_BACK && event.keyCode != KeyEvent.KEYCODE_BUTTON_B) {
			return super.dispatchKeyEvent(event)
		}
		if (event.action == KeyEvent.ACTION_UP) visit?.end(byUser = true) ?: leave()
		return true
	}

	/**
	 * Back to the page. Horizon OS shows panels in its Home: the app asks Home to open with the page's
	 * activity, which is still there as it was, as Meta's hybrid sample does.
	 */
	private fun leave() {
		if (isLeaving) return
		isLeaving = true
		val page = packageManager.getLaunchIntentForPackage(packageName)?.apply {
			action = Intent.ACTION_MAIN
			addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
		}
		if (page != null) {
			val pending = PendingIntent.getActivity(this, 0, page, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
			val home = Intent(Intent.ACTION_MAIN)
				.addCategory(Intent.CATEGORY_HOME)
				.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
				.putExtra("extra_launch_in_home_pending_intent", pending)
			try {
				startActivity(home)
			} catch (_: ActivityNotFoundException) {
				startActivity(page)
			}
		}
		finish()
	}

	override fun onDestroy() {
		if (Build.VERSION.SDK_INT >= 33) {
			(backCallback as? OnBackInvokedCallback)?.let(onBackInvokedDispatcher::unregisterOnBackInvokedCallback)
		}
		// The system's own Quit, from its menu, ends it here.
		isLeaving = true
		visit?.let { if (it.door === door) it.door = null }
		visit?.end(byUser = true)
		visit = null
		super.onDestroy()
	}

	private companion object {
		/** The panels' numbers. They only need to differ from each other in this activity. */
		const val CONTROLS = 0x5f780001
		const val MEDIA = 0x5f780100
	}
}
