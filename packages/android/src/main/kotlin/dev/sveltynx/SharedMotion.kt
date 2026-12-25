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
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI
import kotlin.math.abs
import kotlin.math.max

/** What the renderer reads from an element's own style. */
private const val NAME = "view-transition-name"
private const val CLASS = "view-transition-class"

private fun LynxBaseUI.style(key: String): String =
	dataset?.takeIf { it.hasKey(key) }?.getString(key).orEmpty()

/**
 * The elements inside that have a name, from back to front. A stack of screens moves its own from
 * page to page. [entersStacks] is for a change within a page, where the top screens count too.
 */
internal fun LynxBaseUI.named(
	entersStacks: Boolean = false,
	found: MutableMap<String, LynxUI<*>> = mutableMapOf(),
): Map<String, LynxUI<*>> {
	for (child in children) {
		if (child is ScreenStack) {
			if (entersStacks && child.view.isShown) child.top?.named(true, found)
			continue
		}
		val name = child.style(NAME)
		if (name.isNotEmpty()) (child as? LynxUI<*>)?.let { found.putIfAbsent(name, it) }
		child.named(entersStacks, found)
	}
	// Within a page the ones over the app are among all others.
	if (this is Screen && !entersStacks) for (one in pinned) {
		val name = one.ui.style(NAME)
		if (name.isNotEmpty()) found.putIfAbsent(name, one.ui)
		one.ui.named(false, found)
	}
	return found
}

/** Where a view is in one around it that stands still, or null when it is not in it. */
internal fun View.placeIn(host: View): RectF? {
	val place = RectF(0f, 0f, width.toFloat(), height.toFloat())
	var view = this
	while (view !== host) {
		view.matrix.mapRect(place)
		place.offset(view.left.toFloat(), view.top.toFloat())
		view = view.parent as? View ?: return null
		place.offset(-view.scrollX.toFloat(), -view.scrollY.toFloat())
	}
	return place
}

/** What an element looked like, with all that is in it and does not move on its own. */
internal class Kept(val width: Int, val height: Int, val draw: (Canvas) -> Unit)

/** What an element looks like: as it is now, or as it was when it was [kept]. */
internal class Look(private val ui: LynxUI<*>, private val kept: Kept? = null) {
	private val view: View = ui.view
	private val alpha = view.alpha

	/** Lynx knows them before Android has laid out a new page. */
	val width get() = kept?.width ?: ui.width
	val height get() = kept?.height ?: ui.height
	val corners = ui.lynxBackground?.borderRadius?.array?.firstOrNull() ?: 0f
	val isPicture = ui.tagName == "image"
	val color = ui.backgroundColor
	val isOpaque get() = Color.alpha(color) == 255
	val classes = ui.style(CLASS).split(' ')

	/** Whether it goes along with the one that takes its place, or that it takes the place of. */
	val slides get() = classes.any { it.startsWith("slide-") }

	/** Whether it moves when nothing takes its place. Without a class it stays with what it is in. */
	fun travels(side: Int) = (slides && side != 0) || classes.any { it == "expand" || it.startsWith("from-") }

	/** Its own place stays empty while it moves. */
	fun hide() {
		view.alpha = 0f
	}

	fun release() {
		view.alpha = alpha
	}

	fun draw(canvas: Canvas) = if (kept != null) kept.draw(canvas) else view.draw(canvas)

	fun draw(canvas: Canvas, left: Float, top: Float, scale: Float, opacity: Float) {
		if (opacity <= 0 || width == 0 || height == 0) return
		val layer = if (opacity * alpha >= 1) canvas.save() else canvas.saveLayerAlpha(
			left, top, left + width * scale, top + height * scale, (opacity * alpha * 255).toInt(),
		)
		canvas.translate(left, top)
		canvas.scale(scale, scale)
		draw(canvas)
		canvas.restoreToCount(layer)
	}
}

/** How far a motion is: in time, and as far as things have moved by then. */
internal class Moment(val time: Float) {
	val eased = EASING.getInterpolation(time)

	fun mix(start: Float, end: Float) = start + (end - start) * eased

	/** From 0 to 1 between two times. */
	fun part(from: Float, to: Float) = ((time - from) / (to - from)).coerceIn(0f, 1f)

	private companion object {
		/** The kit's `web.css` has the same for a website. */
		val EASING = PathInterpolator(0.2f, 0f, 0f, 1f)
	}
}

/** Something that is drawn over the page while it changes, in the middle of its way. */
internal interface Mover {
	/** Whether it is as large as the page in the end, or was in the beginning. */
	val fills: Boolean
	fun hide()
	fun release()
	fun draw(canvas: Canvas, now: Moment)
}

/** With such a container the page around it stays as it is, and gets darker. */
private const val SCRIM = 0.32f

internal fun Canvas.drawScrim(opacity: Float) = drawColor((opacity * SCRIM * 255).toInt() shl 24)

/** Moving things over a large part of the screen takes longer, as Material says. */
internal fun List<Mover>.duration() = if (any { it.fills }) 500L else 350L

/** An element that is there before and after. Its [end] is asked for each frame, as a page can change. */
internal class Traveller(
	private val old: Look,
	private val new: Look,
	private val start: RectF,
	private val host: View,
	private val end: () -> RectF?,
) : Mover {
	private var goal = start

	/**
	 * With one name, two pictures are the same one. The larger look of it is sharp in every size, so
	 * only that one shows, in corners that change with it. Fading would show both corners at once.
	 */
	private val isPicture = old.isPicture && new.isPicture

	/** Such a box changes its shape around what is in it. */
	private val isBox = !isPicture && old.isOpaque && new.isOpaque

	/** A text or a bar gets longer or shorter, and its letters stay as they are. */
	private val isLine get() = abs(old.height - new.height) < 0.25f * max(old.height, new.height)
	private val isBar get() = isBox && isLine

	private val isGrowing get() = new.width.toLong() * new.height > old.width.toLong() * old.height

	private val outline = Path()

	override val fills: Boolean
		get() = isBox && !isBar && max(old.width * old.height, new.width * new.height) > 0.9f * host.width * host.height

	override fun hide() {
		old.hide()
		new.hide()
	}

	/** Backwards, as an element that stays is both. */
	override fun release() {
		new.release()
		old.release()
	}

	private fun goalNow(): RectF {
		end()?.takeIf { it.width() > 0 }?.let { goal = it }
		return goal
	}

	override fun draw(canvas: Canvas, now: Moment) {
		val end = goalNow()
		val place = RectF(
			now.mix(start.left, end.left), now.mix(start.top, end.top),
			now.mix(start.right, end.right), now.mix(start.bottom, end.bottom),
		)
		if (isPicture || isBox) {
			// While the smaller look of a box shows, they are the ones of that, or its colour would show around them.
			val part = when {
				isPicture || isBar -> now.eased
				isGrowing -> now.part(0.25f, 1f)
				else -> now.part(0f, 0.05f)
			}
			val corners = old.corners + (new.corners - old.corners) * part
			outline.rewind()
			outline.addRoundRect(place, corners, corners, Path.Direction.CW)
			return canvas.withClip(outline) { if (isPicture) drawPicture(this, place) else drawBox(this, place, now) }
		}
		// The old one stays until the new one covers it, so what is behind never shows through.
		draw(canvas, old, place, 1 - now.part(0.25f, 0.75f))
		draw(canvas, new, place, now.part(0f, 0.5f))
	}

	private fun drawPicture(canvas: Canvas, place: RectF) {
		// The small one is there from the start, where the large one may still have to load.
		for (look in listOf(old, new).sortedBy { it.width }) {
			if (look.width == 0 || look.height == 0) continue
			val scale = max(place.width() / look.width, place.height() / look.height)
			look.draw(canvas, place.centerX() - look.width * scale / 2, place.centerY() - look.height * scale / 2, scale, 1f)
		}
	}

	/** The larger look fills the box all the time, and the smaller one comes or goes over it. */
	private fun drawBox(canvas: Canvas, place: RectF, now: Moment) {
		val (large, small) = if (isGrowing) new to old else old to new
		val opacity = when {
			isBar -> if (isGrowing) 1 - now.part(0f, 0.5f) else now.part(0f, 0.5f)
			isGrowing -> 1 - now.part(0f, 0.25f)
			else -> now.part(0.05f, 0.3f)
		}
		draw(canvas, large, place, 1f)
		if (opacity <= 0) return
		// Its colour goes on where the box is larger than it.
		val layer = canvas.saveLayerAlpha(place, (opacity * 255).toInt())
		canvas.drawColor(small.color)
		draw(canvas, small, place, 1f)
		canvas.restoreToCount(layer)
	}

	/** Its height follows its width, so that no letter is ever stretched. */
	private fun draw(canvas: Canvas, look: Look, place: RectF, opacity: Float) {
		if (look.width == 0 || look.height == 0) return
		val scale = if (isLine) place.height() / look.height else place.width() / look.width
		look.draw(canvas, place.left, place.top, scale, opacity)
	}
}

/** An element that is there only before, or only after. */
internal class Visitor(
	private val look: Look,
	private val host: View,
	private val enters: Boolean,
	/** 1 when what is new comes from the right, -1 from the left. */
	private val side: Int,
	private val place: () -> RectF?,
) : Mover {
	private val outline = Path()
	private var last: RectF? = null
	override val fills get() = false
	override fun hide() = look.hide()
	override fun release() = look.release()

	override fun draw(canvas: Canvas, now: Moment) {
		val place = place()?.also { last = it } ?: last ?: return
		/** How much of it is there. */
		val shown = if (enters) now.eased else 1 - now.eased
		val away = 1 - shown
		if (look.slides && side != 0) return canvas.withClip(place) {
			look.draw(this, place.left + place.width() * away * (if (enters) side else -side), place.top, 1f, 1f)
		}
		val (x, y) = when {
			"from-left" in look.classes -> -place.right * away to 0f
			"from-right" in look.classes -> (host.width - place.left) * away to 0f
			"from-top" in look.classes -> 0f to -place.bottom * away
			"from-bottom" in look.classes -> 0f to (host.height - place.top) * away
			else -> {
				val opacity = if (enters) now.part(0f, 0.4f) else 1 - now.part(0f, 0.4f)
				// Away from the edge of the screen that it is next to.
				val height = place.height() * shown
				val isLow = place.centerY() > host.height / 2
				val top = if (isLow) place.bottom - height else place.top
				outline.rewind()
				outline.addRoundRect(
					RectF(place.left, top, place.right, top + height), look.corners, look.corners, Path.Direction.CW,
				)
				return canvas.withClip(outline) { look.draw(this, place.left, place.top, 1f, opacity) }
			}
		}
		look.draw(canvas, place.left + x, place.top + y, 1f, 1f)
	}
}

/**
 * Which way things slide: 1 when what comes is from the right, -1 from the left, 0 when nothing takes
 * another's place. What comes says it, as what goes is from before.
 */
internal fun slideOf(coming: Collection<LynxBaseUI>, going: Collection<Look>): Int {
	if (going.none { it.slides }) return 0
	val classes = coming.flatMap { it.style(CLASS).split(' ') }
	return if ("slide-left" in classes) 1 else if ("slide-right" in classes) -1 else 0
}

/**
 * The names from back to front. That is how the new ones are, and one that goes stays behind what it
 * was behind.
 */
internal fun order(old: Set<String>, new: Set<String>): List<String> {
	val order = new.toMutableList()
	for (name in old.reversed()) {
		if (name in new) continue
		val next = old.drop(old.indexOf(name) + 1).firstOrNull { it in order }
		order.add(if (next == null) order.size else order.indexOf(next), name)
	}
	return order
}

/** The time in which something runs from 0 to 1. */
internal fun clock(length: Long): ValueAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
	duration = length
	interpolator = LinearInterpolator()
}

/**
 * Moves the elements that both screens have, by their `view-transition-name`, from one place to the
 * other, while the rest of the screens fade. It is what a browser does with a view transition: both
 * looks of an element are drawn over the screens, one fading into the other.
 */
internal class SharedMotion private constructor(
	private val from: Screen,
	private val to: Screen,
	private val opens: Boolean,
	/** Where a back gesture left the screens. */
	private val gesture: BackGesture?,
) {
	private var movers = emptyList<Mover>()
	private var now = Moment(0f)
	private var hasContainer = false

	private val Screen.frame get() = view.parent as? ScreenFrame

	/** Where an element is on its screen. */
	private fun Screen.placeOf(view: View): RectF? {
		val frame = frame ?: return null
		return view.placeIn(frame) ?: pinned.firstNotNullOfOrNull { it.placeOf(view, frame) }
	}

	/** One of the two screens' part in it. The one on top fades, and moves everything. */
	fun animator(screen: Screen): Animator {
		// Fragments have both screens laid out by the time they ask, or lay them out before it starts.
		val length = clock(length)
		// The other one only has to stay for as long.
		if (screen !== (if (opens) to else from)) return length.apply {
			val frame = screen.frame
			addListener(onStart = { frame?.isMoving = true }, onEnd = { frame?.isMoving = false })
		}
		val top = screen.view.parent as ScreenFrame
		return length.apply {
			addListener(
				onStart = {
					top.isMoving = true
					start(top.parent as ScreenFrame)
					move(top, 0f)
				},
				onEnd = {
					for (mover in movers.asReversed()) mover.release()
					(top.parent as? ScreenFrame)?.drawOver = null
					gesture?.release()
					top.reset()
				},
			)
			addUpdateListener { move(top, it.animatedFraction) }
		}
	}

	/** Known before anything moves, as the screens ask for it first. */
	private val length: Long
		get() {
			val page = from.view.width * from.view.height
			val old = from.named()
			val new = to.named()
			val isLarge = names.any { name ->
				listOf(old[name], new[name]).any { it != null && it.tagName != "image" && it.width * it.height > 0.9f * page }
			}
			return if (isLarge) 500 else 350
		}

	private fun start(host: ScreenFrame) {
		val old = from.named()
		val new = to.named()
		movers = order(old.keys, new.keys).mapNotNull { name ->
			val before = old[name]
			val after = new[name]
			val element = before ?: after ?: return@mapNotNull null
			val screen = if (before == null) to else from
			val frame = screen.frame ?: return@mapNotNull null
			val start = screen.placeOf(element.view) ?: return@mapNotNull null
			if (before == null || after == null) {
				val look = Look(element)
				if (!look.travels(side)) return@mapNotNull null
				return@mapNotNull Visitor(look, host, enters = after != null, side) { screen.placeOf(element.view) }
			}
			// Scrolled out of sight, so there is nothing to come from.
			if (start.isEmpty || !start.intersects(0f, 0f, host.width.toFloat(), host.height.toFloat())) return@mapNotNull null
			frame.matrix.mapRect(start)
			Traveller(Look(before), Look(after), start, host) { to.placeOf(after.view) }
		}
		hasContainer = movers.any { it.fills }
		for (mover in movers) mover.hide()
		host.drawOver = { canvas ->
			if (hasContainer) canvas.drawScrim(if (opens) now.eased else 1 - now.eased)
			for (mover in movers) mover.draw(canvas, now)
		}
	}

	private fun move(top: ScreenFrame, fraction: Float) {
		now = Moment(fraction)
		// A container brings its page along, and the one below shows until it is covered.
		val fade = if (hasContainer) (if (opens) 0f else 1f) else now.part(0f, 0.45f)
		if (gesture != null) gesture.settle(now.eased, fade)
		else top.place(0f, 0f, 1f, 1f, if (opens) fade else 1 - fade)
		(top.parent as? View)?.invalidate()
	}

	private val side = (from.named() to to.named()).let { (old, new) ->
		val pages = listOf((old - new.keys).values, (new - old.keys).values).let { if (opens) it else it.reversed() }
		slideOf(pages[1], pages[0].map(::Look)) * (if (opens) 1 else -1)
	}
	private val names = from.named().keys intersect to.named().keys

	companion object {
		/** Null when the screens have nothing in common, and the phone moves them its own way. */
		fun between(from: Screen, to: Screen, opens: Boolean, gesture: BackGesture? = null): SharedMotion? =
			SharedMotion(from, to, opens, gesture).takeIf { it.names.isNotEmpty() || it.side != 0 }
	}
}
