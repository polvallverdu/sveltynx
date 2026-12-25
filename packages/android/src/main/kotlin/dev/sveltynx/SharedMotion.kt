package dev.sveltynx

import android.animation.Animator
import android.animation.ValueAnimator
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Path
import android.graphics.RectF
import android.view.View
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import androidx.core.animation.addListener
import androidx.core.graphics.withClip
import androidx.core.graphics.withTranslation
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI
import kotlin.math.abs
import kotlin.math.max

/** The name that the renderer reads from an element's own style. */
private const val NAME = "view-transition-name"

/** The elements of a screen that have a name. A stack inside, as in tabs, moves its own. */
private fun LynxBaseUI.named(found: MutableMap<String, LynxUI<*>> = mutableMapOf()): Map<String, LynxUI<*>> {
	for (child in children) {
		if (child is ScreenStack) continue
		val name = child.dataset?.takeIf { it.hasKey(NAME) }?.getString(NAME)
		if (!name.isNullOrEmpty()) (child as? LynxUI<*>)?.let { found.putIfAbsent(name, it) }
		child.named(found)
	}
	return found
}

/** Where a view is in a screen that stands still, or null when it is not on it. */
private fun View.placeIn(frame: ScreenFrame): RectF? {
	val place = RectF(0f, 0f, width.toFloat(), height.toFloat())
	var view = this
	while (view !== frame) {
		view.matrix.mapRect(place)
		place.offset(view.left.toFloat(), view.top.toFloat())
		view = view.parent as? View ?: return null
		place.offset(-view.scrollX.toFloat(), -view.scrollY.toFloat())
	}
	return place
}

/** How round its corners are, in pixels. */
private val LynxUI<*>.corners: Float
	get() = lynxBackground?.borderRadius?.array?.firstOrNull() ?: 0f

/**
 * Moves the elements that both screens have, by their `view-transition-name`, from one place to the
 * other, while the rest of the screens fade. It is what a browser does with a view transition: both
 * looks of an element are drawn over the screens, one fading into the other.
 */
internal class SharedMotion private constructor(
	private val from: Screen,
	private val to: Screen,
	private val opens: Boolean,
	private val names: Set<String>,
	/** Where a back gesture left the screens. */
	private val gesture: BackGesture?,
) {
	/** An element that moves. A page can change while it does, so its end is looked up for each frame. */
	private inner class Pair(oldElement: LynxUI<*>, newElement: LynxUI<*>, val start: RectF) {
		private val old: View = oldElement.view
		private val new: View = newElement.view
		private val oldAlpha = old.alpha
		private val newAlpha = new.alpha
		private var end = start

		/**
		 * With one name, two pictures are the same one. The larger look of it is sharp in every size, so
		 * only that one shows, in corners that change with it. Fading would show both corners at once.
		 */
		private val isPicture = oldElement.tagName == "image" && newElement.tagName == "image"

		/** Such a box changes its shape around what is in it. */
		private val isBox = !isPicture && listOf(oldElement, newElement).all { Color.alpha(it.backgroundColor) == 255 }
		private val oldCorners = oldElement.corners
		private val newCorners = newElement.corners
		private val outline = Path()

		/** Their own place on the screens stays empty meanwhile. */
		fun hide() {
			old.alpha = 0f
			new.alpha = 0f
		}

		fun release() {
			old.alpha = oldAlpha
			new.alpha = newAlpha
		}

		fun draw(canvas: Canvas) {
			new.placeIn(new.frame ?: return)?.takeIf { it.width() > 0 }?.let { end = it }
			val place = RectF(
				mix(start.left, end.left), mix(start.top, end.top),
				mix(start.right, end.right), mix(start.bottom, end.bottom),
			)
			if (isPicture || isBox) {
				val corners = mix(oldCorners, newCorners)
				outline.rewind()
				outline.addRoundRect(place, corners, corners, Path.Direction.CW)
				return canvas.withClip(outline) { if (isPicture) drawPicture(this, place) else drawBox(this, place) }
			}
			// The old one stays until the new one covers it, so what is behind never shows through.
			draw(canvas, old, place, oldAlpha * (1 - ((time - 0.25f) / 0.5f).coerceIn(0f, 1f)))
			draw(canvas, new, place, newAlpha * (time / 0.5f).coerceIn(0f, 1f))
		}

		private fun drawPicture(canvas: Canvas, place: RectF) {
			// The small one is there from the start, where the large one may still have to load.
			for (view in listOf(old, new).sortedBy { it.width }) {
				if (view.width == 0 || view.height == 0) continue
				val scale = max(place.width() / view.width, place.height() / view.height)
				canvas.withTranslation(place.centerX() - view.width * scale / 2, place.centerY() - view.height * scale / 2) {
					scale(scale, scale)
					view.draw(this)
				}
			}
		}

		/** The larger look fills the box all the time, and the smaller one comes or goes over it. */
		private fun drawBox(canvas: Canvas, place: RectF) {
			val isNewLarger = new.width.toLong() * new.height > old.width.toLong() * old.height
			if (isNewLarger) {
				draw(canvas, new, place, 1f)
				draw(canvas, old, place, 1 - (time / 0.5f).coerceIn(0f, 1f))
			} else {
				draw(canvas, old, place, 1f)
				draw(canvas, new, place, (time / 0.5f).coerceIn(0f, 1f))
			}
		}

		/** A bar gets longer or shorter, and its letters stay as they are. Anything else grows. */
		private fun scaleOf(view: View, place: RectF): Float {
			val isBar = isBox && abs(old.height - new.height) < 0.25f * max(old.height, new.height)
			return if (isBar) place.height() / view.height else place.width() / view.width
		}

		/** Its height follows its width, so that no letter is ever stretched. */
		private fun draw(canvas: Canvas, view: View, place: RectF, opacity: Float) {
			if (opacity <= 0 || view.width == 0 || view.height == 0) return
			val scale = scaleOf(view, place)
			val layer = if (opacity >= 1) canvas.save() else canvas.saveLayerAlpha(
				place.left, place.top, place.left + view.width * scale, place.top + view.height * scale, (opacity * 255).toInt(),
			)
			canvas.translate(place.left, place.top)
			canvas.scale(scale, scale)
			view.draw(canvas)
			canvas.restoreToCount(layer)
		}

		private fun mix(start: Float, end: Float) = start + (end - start) * eased
	}

	private var pairs = emptyList<Pair>()
	private var time = 0f
	private var eased = 0f

	private val View.frame: ScreenFrame?
		get() = generateSequence(parent) { it.parent }.firstOrNull { it is ScreenFrame } as? ScreenFrame

	/** One of the two screens' part in it. The one on top fades, and moves everything. */
	fun animator(screen: Screen): Animator {
		val length = ValueAnimator.ofFloat(0f, 1f).apply {
			duration = DURATION
			interpolator = LinearInterpolator()
		}
		// The other one only has to stay for as long.
		if (screen !== (if (opens) to else from)) return length
		val top = screen.view.parent as ScreenFrame
		return length.apply {
			addListener(
				onStart = {
					top.isMoving = true
					start(top.parent as ScreenFrame)
					move(top, 0f)
				},
				onEnd = {
					for (pair in pairs) pair.release()
					(top.parent as? ScreenFrame)?.drawOver = null
					gesture?.release()
					top.reset()
				},
			)
			addUpdateListener { move(top, it.animatedFraction) }
		}
	}

	private fun start(host: ScreenFrame) {
		val old = from.named()
		val new = to.named()
		pairs = names.mapNotNull { name ->
			val before = old[name] ?: return@mapNotNull null
			val after = new[name] ?: return@mapNotNull null
			val frame = before.view.frame ?: return@mapNotNull null
			val start = before.view.placeIn(frame) ?: return@mapNotNull null
			// Scrolled out of sight, so there is nothing to come from.
			if (start.isEmpty || !start.intersects(0f, 0f, host.width.toFloat(), host.height.toFloat())) return@mapNotNull null
			frame.matrix.mapRect(start)
			Pair(before, after, start)
		}
		for (pair in pairs) pair.hide()
		host.drawOver = { canvas -> for (pair in pairs) pair.draw(canvas) }
	}

	private fun move(top: ScreenFrame, fraction: Float) {
		time = fraction
		eased = EASING.getInterpolation(fraction)
		val fade = (fraction / 0.45f).coerceIn(0f, 1f)
		if (gesture != null) gesture.settle(eased, fade)
		else top.place(0f, 0f, 1f, 1f, if (opens) fade else 1 - fade)
		(top.parent as? View)?.invalidate()
	}

	companion object {
		/** The kit's `web.css` has the same for a website. */
		private const val DURATION = 350L
		private val EASING = PathInterpolator(0.2f, 0f, 0f, 1f)

		/** Null when the screens have nothing in common, and the phone moves them its own way. */
		fun between(from: Screen, to: Screen, opens: Boolean, gesture: BackGesture? = null): SharedMotion? {
			val names = from.named().keys intersect to.named().keys
			return if (names.isEmpty()) null else SharedMotion(from, to, opens, names, gesture)
		}
	}
}
