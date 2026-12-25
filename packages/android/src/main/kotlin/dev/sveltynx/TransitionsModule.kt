package dev.sveltynx

import android.animation.ValueAnimator
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Picture
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.View
import androidx.core.animation.addListener
import androidx.core.graphics.record
import androidx.core.view.doOnPreDraw
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI

/**
 * The kit's `startViewTransition`, for a change within a page. JavaScript asks it to keep what is on
 * the screen, changes the page, and then lets everything with a name move to where it is now.
 */
internal class TransitionsModule : Module() {
	private var change: Change? = null

	init {
		// With `true` everything only fades.
		function("keep") { args ->
			val fades = args.size > 0
			change?.stop()
			change = page?.let { (view, root) -> Change(view, root, fades) { ended -> if (change === ended) change = null } }
		}
		function("move") { change?.move() }
	}

	override fun onDestroy() {
		change?.stop()
	}
}

/** One change of a page, from the pictures of what was there to the end of the motion. */
private class Change(
	private val page: View,
	private val root: LynxBaseUI,
	private val fades: Boolean,
	private val onEnd: (Change) -> Unit,
) {
	/** An element with a name, as it was. [parent] is the name of the one it was in. */
	private inner class Before(name: String, val ui: LynxUI<*>, val parent: String?, val place: RectF, picture: Picture) {
		val look = Look(ui, Kept(ui.view.width, ui.view.height) { canvas ->
			canvas.drawPicture(picture)
			drawInside(canvas, name, place.left, place.top)
		})
	}

	private val old: Map<String, Before>
	private val before: Picture

	/** The names of what moves on its own. */
	private var moving = emptySet<String>()
	private var movers = emptyList<Mover>()
	private var now = Moment(0f)
	private var animator: ValueAnimator? = null

	init {
		val named = root.named(entersStacks = true).filterValues { it.view.isShown && it.view.width > 0 && it.view.height > 0 }
		val own = named.mapValues { (_, ui) -> ui.view.alpha }
		// Each is a picture of its own, so it is not in that of what is around it.
		for (ui in named.values) ui.view.alpha = 0f
		val pictures = named.mapValues { (_, ui) -> Picture().record(ui.view.width, ui.view.height) { ui.view.draw(this) } }
		before = Picture().record(page.width, page.height) { page.draw(this) }
		for ((name, ui) in named) ui.view.alpha = own.getValue(name)
		val names = named.entries.associate { (name, ui) -> ui to name }
		old = buildMap {
			for ((name, ui) in named) {
				val place = ui.view.placeIn(page) ?: continue
				if (!RectF(place).intersect(0f, 0f, page.width.toFloat(), page.height.toFloat())) continue
				val parent = generateSequence(ui.parentBaseUI) { it.parentBaseUI }.firstNotNullOfOrNull { names[it] }
				put(name, Before(name, ui, parent, place, pictures.getValue(name)))
			}
		}
	}

	/** What was in it with a name, and does not move on its own. */
	private fun drawInside(canvas: Canvas, parent: String?, left: Float, top: Float) {
		for ((name, element) in old) {
			if (element.parent != parent || name in moving) continue
			element.look.draw(canvas, element.place.left - left, element.place.top - top, 1f, 1f)
		}
	}

	/** Draws over the page. */
	private val cover = object : Drawable() {
		override fun draw(canvas: Canvas) {
			// What has no name changes in its place.
			val opacity = 1 - now.part(0f, 0.5f)
			if (opacity > 0) {
				canvas.saveLayerAlpha(0f, 0f, page.width.toFloat(), page.height.toFloat(), (opacity * 255).toInt())
				canvas.drawPicture(before)
				drawInside(canvas, null, 0f, 0f)
				canvas.restore()
			}
			for (mover in movers) mover.draw(canvas, now)
		}

		override fun setAlpha(alpha: Int) = Unit
		override fun setColorFilter(filter: ColorFilter?) = Unit

		@Deprecated("Android asks for it")
		override fun getOpacity() = PixelFormat.TRANSLUCENT
	}

	/** The page has changed. Its views get their places before the next frame. */
	fun move() {
		if (!ValueAnimator.areAnimatorsEnabled()) return stop()
		page.doOnPreDraw { start() }
		page.invalidate()
	}

	private fun start() {
		if (isStopped) return
		val new = root.named(entersStacks = true).filterValues { it.view.isShown }
		val side = slideOf((new - old.keys).values, (old - new.keys).values.map { it.look })
		var isMoving = false
		val travelling = order(old.keys, new.keys).mapNotNull { name ->
			val kept = old[name]
			val after = new[name]
			val place = { after?.view?.placeIn(page) }
			val mover = when {
				fades -> null
				after == null -> kept?.takeIf { it.look.travels(side) }?.let { Visitor(it.look, page, enters = false, side) { it.place } }
				kept == null -> Look(after).takeIf { it.travels(side) }?.let { Visitor(it, page, enters = true, side, place) }
				// It stays where it is, and only has to be over what moves behind it.
				!isMoving && kept.ui === after && kept.place == place() -> null
				else -> Traveller(kept.look, Look(after), kept.place, page, place)
			}
			if (mover != null) isMoving = true
			mover?.let { name to it }
		}
		moving = travelling.map { it.first }.toSet()
		movers = travelling.map { it.second }
		for (mover in movers) mover.hide()
		cover.setBounds(0, 0, page.width, page.height)
		page.overlay.add(cover)
		animator = clock(movers.duration()).apply {
			addUpdateListener {
				now = Moment(it.animatedFraction)
				page.invalidate()
			}
			addListener(onEnd = { stop() })
			start()
		}
	}

	private var isStopped = false

	/** Also when the next change starts in the middle of this one. */
	fun stop() {
		if (isStopped) return
		isStopped = true
		animator?.cancel()
		for (mover in movers.asReversed()) mover.release()
		page.overlay.remove(cover)
		onEnd(this)
	}
}
