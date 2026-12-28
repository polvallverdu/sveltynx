package dev.sveltynx

import android.animation.Animator
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Outline
import android.os.Build
import android.util.TypedValue
import android.view.MotionEvent
import android.view.RoundedCorner
import android.view.VelocityTracker
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.animation.Animation
import android.view.animation.AnimationSet
import android.view.animation.AnimationUtils
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import android.view.animation.Transformation
import androidx.activity.BackEventCompat
import androidx.core.animation.addListener
import androidx.core.graphics.ColorUtils
import androidx.core.graphics.withClip
import androidx.core.graphics.withTranslation
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * What moves in a transition. Each fragment has its own, because a screen can move to a new fragment
 * while the old one is still leaving, which then takes only its empty frame away.
 */
internal open class ScreenFrame(context: Context) : ViewGroup(context) {
	/** How round the corners are, in pixels. */
	private var corners = 0f

	/**
	 * How far the screen inside has moved aside, while its edge is stretched over the gap behind it.
	 * Android does that with a whole window, for an animation that asks for it.
	 */
	private var stretched = 0f

	/** What a back gesture ends with, in place of the phone's animation. */
	var ending: Animator? = null

	/** Whether a back gesture moves the screen, so the fragments should not. */
	var isHeld = false

	/** Whether an animation moves the screen, which a new gesture would fight with. */
	var isMoving = false

	/** For the frame around the screens: draws over them what moves from one to the other. */
	var drawOver: ((Canvas) -> Unit)? = null
		set(value) {
			field = value
			invalidate()
		}

	/** Whether it is the frame of one screen, which remembers what had the focus in it. */
	var isScreen = false

	/** For the frame of a screen: draws what is pinned to it, while it moves. */
	var drawInside: ((Canvas) -> Unit)? = null

	/** For the frame around the screens: the colour behind them, and a shadow under the top one. */
	private var backdrop = 0
	private var shaded: View? = null
	private var shade = 0f

	init {
		pivotX = 0f
		pivotY = 0f
		outlineProvider = object : ViewOutlineProvider() {
			override fun getOutline(view: View, outline: Outline) =
				outline.setRoundRect(0, 0, view.width, view.height, corners)
		}
	}

	fun place(left: Float, top: Float, scaleX: Float, scaleY: Float, opacity: Float, stretches: Boolean = false) {
		stretched = if (stretches) left else 0f
		translationX = left - stretched
		translationY = top
		this.scaleX = scaleX
		this.scaleY = scaleY
		alpha = opacity
		invalidate()
	}

	fun round(radius: Float) {
		corners = radius
		clipToOutline = radius > 0
		invalidateOutline()
	}

	/** Back to a screen that stands still. */
	fun reset() {
		place(0f, 0f, 1f, 1f, 1f)
		round(0f)
		isHeld = false
		isMoving = false
	}

	fun shadeUnder(screen: View?, shade: Float = 0f, backdrop: Int = 0) {
		shaded = screen
		this.shade = shade
		this.backdrop = backdrop
		invalidate()
	}

	override fun dispatchDraw(canvas: Canvas) {
		if (backdrop != 0) canvas.drawColor(backdrop)
		if (stretched == 0f) {
			super.dispatchDraw(canvas)
			drawInside?.invoke(canvas)
			drawOver?.invoke(canvas)
			return
		}
		canvas.withTranslation(stretched) {
			super.dispatchDraw(this)
			drawInside?.invoke(this)
		}
		// One column of pixels, as wide as the gap.
		val width = width.toFloat()
		val (gap, column) = if (stretched > 0) 0f to 0f else width + stretched to width - 1
		canvas.withClip(gap, 0f, gap + abs(stretched), height.toFloat()) {
			translate(gap, 0f)
			scale(abs(stretched), 1f)
			translate(-column, 0f)
			super.dispatchDraw(this)
		}
	}

	override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
		if (child === shaded) canvas.drawColor((shade * 255).toInt() shl 24)
		return super.drawChild(canvas, child, drawingTime)
	}

	fun fill(parent: View) {
		measure(
			MeasureSpec.makeMeasureSpec(parent.width, MeasureSpec.EXACTLY),
			MeasureSpec.makeMeasureSpec(parent.height, MeasureSpec.EXACTLY),
		)
		layout(0, 0, parent.width, parent.height)
		for (index in 0 until childCount) (getChildAt(index) as? ScreenFrame)?.fill(this)
	}

	override fun onViewAdded(child: View) {
		super.onViewAdded(child)
		(child as? ScreenFrame)?.fill(this)
	}

	/** Neither touches the screen inside: Lynx skips the content of a view that was laid out before. */
	override fun onMeasure(width: Int, height: Int) =
		setMeasuredDimension(MeasureSpec.getSize(width), MeasureSpec.getSize(height))

	override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit
}

/** How round the corners of the phone's screen are. */
internal val View.screenCorners: Float
	get() {
		if (Build.VERSION.SDK_INT < 31) return 0f
		return rootWindowInsets?.getRoundedCorner(RoundedCorner.POSITION_TOP_LEFT)?.radius?.toFloat() ?: 0f
	}

/**
 * The phone's own animation between two activities, for a screen. It is a part of Android that each
 * maker can change, and an app can set another one with `android:windowAnimationStyle` in its theme.
 */
internal fun ScreenFrame.phoneAnimator(opens: Boolean, enters: Boolean): Animator? {
	val attributes =
		if (opens) android.R.attr.activityOpenEnterAnimation to android.R.attr.activityOpenExitAnimation
		else android.R.attr.activityCloseEnterAnimation to android.R.attr.activityCloseExitAnimation
	val entering = context.windowAnimation(attributes.first)
	val leaving = context.windowAnimation(attributes.second)
	// As long as the other screen's, so none is gone while the other one still shows what is behind.
	val length = max(entering?.computeDurationHint() ?: 0, leaving?.computeDurationHint() ?: 0)
	if (length == 0L) return null
	return play(if (enters) entering else leaving, length)
}

private fun Context.windowAnimation(attribute: Int): Animation? {
	val style = TypedValue()
	if (!theme.resolveAttribute(android.R.attr.windowAnimationStyle, style, true)) return null
	val values = theme.obtainStyledAttributes(style.resourceId, intArrayOf(attribute))
	val animation = values.getResourceId(0, 0)
	values.recycle()
	return if (animation == 0) null else AnimationUtils.loadAnimation(this, animation)
}

/** Plays it on the frame itself, as Android does not stretch the edge of a view. */
private fun ScreenFrame.play(animation: Animation?, length: Long): Animator {
	val state = Transformation()
	val matrix = FloatArray(9)
	// The class is not public, but its name is in Android's source.
	val stretches = (animation as? AnimationSet)?.animations.orEmpty()
		.any { it.javaClass.simpleName == "ExtendAnimation" }
	return ValueAnimator.ofFloat(0f, 1f).apply {
		duration = length
		interpolator = LinearInterpolator()
		addUpdateListener {
			if (animation == null) return@addUpdateListener
			if (!animation.isInitialized) {
				animation.fillBefore = true
				animation.fillAfter = true
				animation.initialize(width, height, width, height)
				animation.startTime = 1
			}
			state.clear()
			animation.getTransformation(1 + (it.animatedFraction * length).toLong(), state)
			state.matrix.getValues(matrix)
			place(
				matrix[Matrix.MTRANS_X], matrix[Matrix.MTRANS_Y],
				matrix[Matrix.MSCALE_X], matrix[Matrix.MSCALE_Y],
				state.alpha, stretches,
			)
		}
		addListener(onStart = { isMoving = true }, onEnd = { reset() })
	}
}

internal fun ScreenFrame.fade(enters: Boolean): Animator =
	ValueAnimator.ofFloat(if (enters) 0f else 1f, if (enters) 1f else 0f).apply {
		duration = 83
		interpolator = LinearInterpolator()
		addUpdateListener { place(0f, 0f, 1f, 1f, it.animatedValue as Float) }
		addListener(onStart = { isMoving = true }, onEnd = { reset() })
	}

/**
 * Android's back gesture between two activities. Android plays it only with whole windows, and has no
 * way to ask for it, so this does the same as its source: `CrossActivityBackAnimation` and
 * `DefaultCrossActivityBackAnimation` in Android 16, Copyright (C) 2024 The Android Open Source
 * Project, Apache License 2.0. Changed to move views.
 *
 * Without a screen [below], what is behind the stack shows: the tab that going back leads to. The drag
 * began at [start]. If the finger is elsewhere by [now], the screens catch up with it.
 */
internal class BackGesture(
	private val top: ScreenFrame,
	private val below: ScreenFrame?,
	belowColor: Int,
	private val start: BackEventCompat,
	private var now: BackEventCompat,
) {
	val isAlone get() = below == null

	/** Where a screen is: its corner, and its size compared with the whole. */
	private data class Place(val left: Float, val top: Float, val scale: Float) {
		fun to(end: Place, progress: Float) = Place(
			left + (end.left - left) * progress,
			top + (end.top - top) * progress,
			scale + (end.scale - scale) * progress,
		)
	}

	private val host = top.parent as ScreenFrame
	private val width = top.width.toFloat()
	private val height = top.height.toFloat()
	private val density = top.resources.displayMetrics.density
	private val margin = 8 * density
	private val far = 96 * density
	private val backdrop = ColorUtils.setAlphaComponent(belowColor, 255)
	private val shade = if (Color.alpha(belowColor) > 0 && ColorUtils.calculateLuminance(backdrop) < 0.5) 0.8f else 0.2f

	private val topStart = Place(0f, 0f, 1f)
	private val topEnd = Place(
		if (start.swipeEdge == BackEventCompat.EDGE_RIGHT) width * (1 - SMALLEST) / 2
		else width * (1 - SMALLEST) - margin,
		height * (1 - SMALLEST) / 2,
		SMALLEST,
	)
	private val belowStart = Place(-far, 0f, 1f)
	private val belowEnd = Place(-far + width * (1 - SMALLEST) / 2, height * (1 - SMALLEST) / 2, SMALLEST)
	private var topNow = topStart
	private var belowNow = belowStart

	private var progress = 0f
	private val speed = VelocityTracker.obtain()

	/** How much of the way to the finger the screens have come, from 0 to 1. */
	private var reach = 1f
	private var catchUp: Animator? = null
	private var ending: Animator? = null

	init {
		val radius = top.screenCorners
		for (frame in listOfNotNull(top, below)) {
			frame.round(radius)
			frame.isHeld = true
		}
		below?.visibility = View.VISIBLE
		shade(shade)
		if (now !== start) catchUp = ValueAnimator.ofFloat(0f, 1f).apply {
			duration = 200
			addUpdateListener {
				reach = it.animatedFraction
				follow()
			}
			start()
		}
		move(now)
	}

	private fun shade(shade: Float) = host.shadeUnder(top, shade, if (below == null) 0 else backdrop)

	fun move(event: BackEventCompat) {
		now = event
		follow()
		MotionEvent.obtain(0, event.frameTimeMillis, MotionEvent.ACTION_MOVE, progress, 0f, 0).run {
			speed.addMovement(this)
			recycle()
		}
	}

	private fun follow() {
		progress = FOLLOW.getInterpolation(now.progress) * reach
		val moved = (now.touchY - start.touchY) * reach
		val ratio = min(abs(moved) / (height / 2), 1f)
		topNow = topStart.to(topEnd, progress)
		val room = max(0f, height * (1 - topNow.scale) / 2 - margin)
		val up = room * (1 - (1 - ratio) * (1 - ratio)) * (if (moved < 0) -1 else 1)
		topNow = topNow.copy(top = topNow.top + up)
		belowNow = belowStart.to(belowEnd, progress).let { it.copy(top = it.top + up) }
		draw(top, topNow)
		draw(below, belowNow)
	}

	private fun draw(frame: ScreenFrame?, place: Place, opacity: Float = 1f, bounce: Float = 1f) {
		val lost = place.scale * (1 - bounce) / 2
		val scale = place.scale * bounce
		frame?.place(place.left + width * lost, place.top + height * lost, scale, scale, opacity)
	}

	/** The user went back. The fragments play this when they take the top screen away. */
	fun finish() {
		catchUp?.cancel()
		speed.computeCurrentVelocity(1000)
		val edges = if (start.swipeEdge == BackEventCompat.EDGE_LEFT || start.swipeEdge == BackEventCompat.EDGE_RIGHT) 2 else 1
		var push = speed.xVelocity * (1 - SMALLEST) * edges
		if (progress < 0.1f) push = push.coerceAtLeast(1.2f)
		push = push.coerceIn(0f, 10f)
		val (topFrom, belowFrom) = topNow to belowNow
		val topTo = Place(topFrom.left + far, 0f, 1f)
		top.ending = ValueAnimator.ofFloat(0f, 1f).apply {
			duration = 450
			interpolator = LinearInterpolator()
			addUpdateListener {
				val time = it.animatedFraction
				val eased = EMPHASIZED.getInterpolation(time)
				val bounce = min(1 - push * spring(time * 0.45f), 1f)
				draw(top, topFrom.to(topTo, eased), max(1 - time * 5, 0f), bounce)
				draw(below, belowFrom.to(Place(0f, 0f, 1f), eased), bounce = bounce)
				shade(shade * (1 - time))
			}
			addListener(onEnd = { release() })
		}
	}

	/** The user went back to what is behind the stack. The screen goes, and stays away until [release]. */
	fun leave(then: () -> Unit) {
		catchUp?.cancel()
		val from = topNow
		val to = from.copy(left = from.left + far / 2)
		ending = ValueAnimator.ofFloat(0f, 1f).apply {
			duration = 180
			addUpdateListener {
				val time = it.animatedFraction
				draw(top, from.to(to, time), 1 - time)
				shade(shade * (1 - time))
			}
			addListener(onEnd = { then() })
			start()
		}
	}

	/** Where the screens are while a [SharedMotion] ends the gesture: they fade where the user let go. */
	fun settle(progress: Float, fade: Float) {
		catchUp?.cancel()
		draw(top, topNow, 1 - fade)
		// Back without a swipe comes here too. The top screen still covers all, so the one below can be in
		// its place from the start, and only the shared element moves.
		val rest = Place(0f, 0f, 1f)
		val from = if (this.progress < 0.1f) rest else belowNow
		draw(below, from.to(rest, progress))
		shade(shade * (1 - fade))
	}

	/** Puts both screens back as they were. Android already moved them there when the user did not go back. */
	fun stop() {
		release()
		below?.visibility = View.GONE
	}

	fun release() {
		catchUp?.cancel()
		// Its end would say that the screen is gone.
		ending?.removeAllListeners()
		ending?.cancel()
		speed.clear()
		top.reset()
		below?.reset()
		host.shadeUnder(null)
	}

	private companion object {
		const val SMALLEST = 0.9f
		val FOLLOW = PathInterpolator(0.1f, 0.1f, 0f, 1f)
		val EMPHASIZED = PathInterpolator(
			android.graphics.Path().apply {
				cubicTo(0.05f, 0f, 0.133333f, 0.06f, 0.166666f, 0.4f)
				cubicTo(0.208333f, 0.82f, 0.25f, 1f, 1f, 1f)
			},
		)

		/** Where a spring is after some seconds, when something pushed it at a speed of 1. */
		fun spring(seconds: Float): Float {
			val stiffness = sqrt(200f)
			val damping = 0.75f
			val turns = stiffness * sqrt(1 - damping * damping)
			return exp(-damping * stiffness * seconds) * sin(turns * seconds) / turns
		}
	}
}
