package dev.sveltynx.xr

import android.util.Log
import android.view.View
import androidx.activity.ComponentActivity
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.math.FloatSize2d
import androidx.xr.runtime.math.IntSize2d
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Quaternion
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.ExperimentalSurfaceEntityPixelDimensionsApi
import androidx.xr.scenecore.PanelEntity
import androidx.xr.scenecore.SpatialCapability
import androidx.xr.scenecore.SurfaceEntity
import androidx.xr.scenecore.scene
import java.util.function.Consumer

/**
 * The immersive space of Android XR, with Jetpack XR SceneCore: the app goes to Full Space, its own
 * panel hides, and the picture is a [SurfaceEntity] around the user, a quad, a hemisphere or a sphere.
 * The controls are a panel below the user's gaze. Going back to Home Space, by the system, closes it.
 */
internal class AndroidXrBackend : ImmersiveBackend {
	private var session: Session? = null
	private var entity: SurfaceEntity? = null
	private var panel: PanelEntity? = null
	private var host: SceneHost? = null
	private var scene: Scene? = null
	private var capabilities: Consumer<Set<SpatialCapability>>? = null
	/** The page's parts in space, which keep the app in Full Space. */
	private val panels = mutableSetOf<PanelEntity>()

	/** Made once per activity. Null on a device without Android XR. */
	private fun session(activity: ComponentActivity): Session? {
		session?.let { if (it.activity === activity) return it }
		if (!activity.packageManager.hasSystemFeature(FEATURE_SPATIAL)) return null
		val result = Session.create(activity)
		if (result !is SessionCreateSuccess) {
			Log.i(TAG, "No Android XR session: $result")
			return null
		}
		return result.session.also { session = it }
	}

	override fun isSupported(activity: ComponentActivity) = session(activity) != null

	/** A headset shows a quarter of the circle on some 2000 pixels. This is 100 MB, the most Android draws. */
	override val maxPictureSide get() = 7168

	override fun open(activity: ComponentActivity, scene: Scene, host: SceneHost) {
		val session = session(activity) ?: return host.failed("This device has no immersive space")
		this.host = host
		this.scene = scene
		val xr = session.scene
		xr.requestFullSpaceMode()
		xr.mainPanelEntity.setEnabled(false)
		val made = SurfaceEntity.create(
			session = session,
			pose = poseOf(scene.projection),
			shape = shapeOf(scene),
			stereoMode = stereoOf(scene.stereo),
		)
		entity = made
		sizeSurface(made, scene)
		(scene.controls.parent as? android.view.ViewGroup)?.removeView(scene.controls)
		val controls = scene.controls as? Controls
		panel = PanelEntity.create(
			session = session,
			view = scene.controls,
			pixelDimensions = IntSize2d(controls?.panelWidth ?: 1200, controls?.panelHeight ?: 400),
			name = "Immersive controls",
			// Below the gaze, tilted towards the user.
			pose = Pose(Vector3(0f, -0.55f, -1.1f), Quaternion.fromEulerAngles(-25f, 0f, 0f)),
		)
		// Home Space has no 3D content: the system took the space, or the user went home.
		val listener = Consumer<Set<SpatialCapability>> { now ->
			if (SpatialCapability.SPATIAL_3D_CONTENT !in now && this.host != null) {
				val told = this.host
				teardown()
				told?.closed()
			}
		}
		capabilities = listener
		xr.addSpatialCapabilitiesChangedListener(listener)
		host.surfaceReady(made.getSurface())
	}

	override fun update(scene: Scene) {
		val made = entity ?: return
		val before = this.scene
		this.scene = scene
		if (before?.projection != scene.projection) made.setPose(poseOf(scene.projection))
		made.shape = shapeOf(scene)
		made.stereoMode = stereoOf(scene.stereo)
		sizeSurface(made, scene)
	}

	override fun close() = teardown()

	private fun teardown() {
		val session = session ?: return
		val made = entity
		entity = null
		made?.let { host?.surfaceGone(it.getSurface()) }
		made?.dispose()
		panel?.dispose()
		panel = null
		capabilities?.let { session.scene.removeSpatialCapabilitiesChangedListener(it) }
		capabilities = null
		host = null
		scene = null
		try {
			session.scene.mainPanelEntity.setEnabled(true)
			if (panels.isEmpty()) session.scene.requestHomeSpaceMode()
		} catch (error: Exception) {
			Log.w(TAG, "Could not go back to Home Space", error)
		}
	}

	override fun destroy() {
		teardown()
		for (panel in panels.toList()) panel.dispose()
		panels.clear()
		session = null
	}

	override fun hasPanels(activity: ComponentActivity) = isSupported(activity)

	/** Panels show in Full Space only: the app goes there while one is open, with its own panel. */
	override fun showPanel(activity: ComponentActivity, view: View, panel: PanelPlace): AutoCloseable? {
		val session = session(activity) ?: return null
		val xr = session.scene
		xr.requestFullSpaceMode()
		val made = PanelEntity.create(
			session = session,
			view = view,
			pixelDimensions = IntSize2d(panel.width, panel.height),
			name = "Page panel",
			pose = Pose.Identity,
		)
		made.parent = xr.mainPanelEntity
		// Its right edge, a hand's width apart.
		val x = panel.x ?: (xr.mainPanelEntity.size.width / 2 + made.size.width / 2 + PANEL_GAP)
		made.setPose(Pose(Vector3(x, panel.y, panel.z)))
		panels.add(made)
		return AutoCloseable {
			if (!panels.remove(made)) return@AutoCloseable
			made.dispose()
			if (panels.isEmpty() && host == null && this.session === session) {
				try {
					xr.requestHomeSpaceMode()
				} catch (error: Exception) {
					Log.w(TAG, "Could not go back to Home Space", error)
				}
			}
		}
	}

	/** A picture is drawn at its own size. A film's decoder sets its own. */
	@OptIn(ExperimentalSurfaceEntityPixelDimensionsApi::class)
	private fun sizeSurface(entity: SurfaceEntity, scene: Scene) {
		if (scene.width > 0 && scene.height > 0) entity.setSurfacePixelDimensions(IntSize2d(scene.width, scene.height))
	}

	private fun poseOf(projection: Projection) =
		if (projection == Projection.FLAT) Pose(Vector3(0f, 0.2f, -SCREEN_DISTANCE)) else Pose.Identity

	private fun shapeOf(scene: Scene): SurfaceEntity.Shape = when (scene.projection) {
		Projection.FLAT -> {
			// One eye's picture, 3 m wide at 3.5 m: a large screen.
			var eyeWidth = scene.width.toFloat()
			var eyeHeight = scene.height.toFloat()
			if (scene.stereo == Stereo.SIDE_BY_SIDE) eyeWidth /= 2
			if (scene.stereo == Stereo.TOP_BOTTOM) eyeHeight /= 2
			val aspect = if (eyeWidth > 0 && eyeHeight > 0) eyeWidth / eyeHeight else 16f / 9
			SurfaceEntity.Shape.Quad(FloatSize2d(SCREEN_WIDTH, SCREEN_WIDTH / aspect))
		}
		Projection.HALF -> SurfaceEntity.Shape.Hemisphere(RADIUS)
		Projection.FULL -> SurfaceEntity.Shape.Sphere(RADIUS)
	}

	private fun stereoOf(stereo: Stereo) = when (stereo) {
		Stereo.MONO -> SurfaceEntity.StereoMode.MONO
		Stereo.SIDE_BY_SIDE -> SurfaceEntity.StereoMode.SIDE_BY_SIDE
		Stereo.TOP_BOTTOM -> SurfaceEntity.StereoMode.TOP_BOTTOM
	}

	private companion object {
		const val TAG = "SveltynxXR"
		/** PackageManager.FEATURE_XR_API_SPATIAL, which compileSdk may not name. */
		const val FEATURE_SPATIAL = "android.software.xr.api.spatial"
		const val SCREEN_WIDTH = 3f
		const val SCREEN_DISTANCE = 3.5f
		/** Far enough that the eyes rest, near enough for stereo to look right. */
		const val RADIUS = 10f
		const val PANEL_GAP = 0.05f
	}
}
