package dev.sveltynx.xr

/** The shape the picture goes on, in meters, in Meta's space: Y up, the user looking along +Z. */
internal sealed interface QuestShape {
	/** A flat screen [distance] in front of the user, its middle at [height] above the floor. */
	data class Screen(val width: Float, val tall: Float, val distance: Float, val height: Float) : QuestShape

	/** The inside of a sphere around the user, all of it or the half in front. */
	data class Sphere(val radius: Float, val isHalf: Boolean) : QuestShape
}

/** Where the picture is, and the size of its surface. */
internal data class QuestPlacement(
	val shape: QuestShape,
	val stereo: Stereo,
	/** The whole frame, both eyes, in pixels. */
	val width: Int,
	val height: Int,
) {
	/** Whether [other] can be shown by the same panel. Meta fixes a panel's shape and stereo when it is made. */
	fun fits(other: QuestPlacement) = shape == other.shape && stereo == other.stereo
}

/** The numbers of the layout, without Meta's types, so that they are tested on any computer. */
internal object QuestLayout {
	const val SCREEN_WIDTH = 3f
	const val SCREEN_DISTANCE = 3.5f
	const val EYE_HEIGHT = 1.5f
	/** The radii in Meta's media samples: far enough that the eyes rest on the picture. */
	const val HALF_RADIUS = 50f
	const val FULL_RADIUS = 300f
	/** What a film has until its size is known. */
	const val DEFAULT_WIDTH = 3840
	const val DEFAULT_HEIGHT = 1920

	fun place(scene: Scene): QuestPlacement = place(scene.projection, scene.stereo, scene.width, scene.height)

	fun place(projection: Projection, stereo: Stereo, width: Int, height: Int): QuestPlacement {
		val known = width > 0 && height > 0
		val frameWidth = if (known) width else DEFAULT_WIDTH
		val frameHeight = if (known) height else DEFAULT_HEIGHT
		val shape = when (projection) {
			Projection.FLAT -> {
				val (eyeWidth, eyeHeight) = eye(stereo, width, height)
				// A film without its size yet is 16:9. A panorama or a tall picture stays a screen.
				val aspect = if (known) (eyeWidth.toFloat() / eyeHeight).coerceIn(0.4f, 3f) else 16f / 9
				QuestShape.Screen(SCREEN_WIDTH, SCREEN_WIDTH / aspect, SCREEN_DISTANCE, EYE_HEIGHT)
			}
			Projection.HALF -> QuestShape.Sphere(HALF_RADIUS, isHalf = true)
			Projection.FULL -> QuestShape.Sphere(FULL_RADIUS, isHalf = false)
		}
		return QuestPlacement(shape, stereo, frameWidth, frameHeight)
	}

	/** The size of one eye's picture. */
	fun eye(stereo: Stereo, width: Int, height: Int): Pair<Int, Int> = when (stereo) {
		Stereo.MONO -> width to height
		Stereo.SIDE_BY_SIDE -> (width / 2).coerceAtLeast(1) to height
		Stereo.TOP_BOTTOM -> width to (height / 2).coerceAtLeast(1)
	}

	/** The controls: low in front, tilted up to the user, under the screen or the gaze. */
	const val CONTROLS_DISTANCE = 1.1f
	const val CONTROLS_HEIGHT = 0.95f
	const val CONTROLS_TILT = -25f
	/** Their width in meters: 560 dp of the module's controls at 1000 dp a meter. */
	const val CONTROLS_DP_PER_METER = 1000f
}
