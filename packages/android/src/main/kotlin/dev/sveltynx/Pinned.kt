package dev.sveltynx

import android.graphics.Canvas
import android.graphics.RectF
import android.view.View
import android.view.ViewTreeObserver
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI
import java.util.WeakHashMap

/**
 * What is `position: fixed` on a page. Lynx puts it over the whole app, so that a sheet covers the
 * tab bar too, and leaves it there when another page opens. Only JavaScript knows which page it is
 * from, so it asks for what is [loose] after each update, and pins it to its screen.
 */
internal class ScreensModule : Module() {
	/** The numbers of what JavaScript was asked about. */
	private var known = emptySet<Int>()
	private val pinned = mutableListOf<Pinned>()
	private var observer: ViewTreeObserver? = null
	private val onDraw = ViewTreeObserver.OnPreDrawListener {
		for (one in pinned) one.follow()
		true
	}

	init {
		function("loose") { loose() }
		function("pin") { args -> pin(args.int(0), args.int(1)) }
	}

	private fun loose(): List<Int> {
		val all = page?.second?.children.orEmpty().map { it.sign }.toSet()
		if (all == known) return emptyList()
		pinned.removeAll { one -> (one.ui.sign !in all).also { if (it) one.release() } }
		return (all - known).toList().also { known = all }
	}

	/** False when it has no view of its own yet, so it needs another update. */
	private fun pin(element: Int, screen: Int): Boolean {
		val (view, root) = page ?: return true
		val ui = root.children.firstOrNull { it.sign == element }
		if (ui !is LynxUI<*>) {
			known = known - element
			return false
		}
		pinned += Pinned(ui, host.element(screen) as? Screen ?: return true, view)
		if (observer?.isAlive != true) observer = view.viewTreeObserver.apply { addOnPreDrawListener(onDraw) }
		return true
	}

	override fun onDestroy() {
		observer?.takeIf { it.isAlive }?.removeOnPreDrawListener(onDraw)
		for (one in pinned) one.release()
	}
}

/** An element over the app that belongs to a [screen]. */
internal class Pinned(val ui: LynxUI<*>, private val screen: Screen, private val page: View) {
	private var isHidden = false

	/** Lynx took it out together with its screen, which still shows for a moment. */
	private var isLeft = false

	/** Where it is in the frame that draws it, when that stands still. */
	private var place: RectF? = null

	/** Else the app hid it. */
	private var wasVisible = true

	private val frames
		get() = generateSequence(screen.view.parent) { it.parent }.filterIsInstance<ScreenFrame>()

	/** The frame that draws it, while its screen moves. */
	val drawer get() = if (isHidden || isLeft) frames.firstOrNull() else null

	init {
		screen.pinned += this
		all[ui.view] = this
	}

	/** It is over everything while its screen stands still. Else the screen draws it, or nobody does. */
	fun follow() {
		val frames = frames
		frames.firstOrNull()?.let { ui.view.placeOn(it, page) }?.let { place = it }
		val stands = screen.view.isShown && frames.none { it.isMoving || it.isHeld }
		if (stands != isHidden) return
		isHidden = !stands
		if (isHidden) {
			wasVisible = ui.view.visibility == View.VISIBLE
			ui.view.visibility = View.INVISIBLE
		} else if (wasVisible) {
			ui.view.visibility = View.VISIBLE
		}
		frames.firstOrNull()?.invalidate()
		// Glass in it has the whole app behind it, and that now has the glass in it.
		ui.view.refreshGlass()
	}

	fun release() {
		if (screen.isLeaving && place != null) {
			if (!isHidden) wasVisible = ui.view.visibility == View.VISIBLE
			isLeft = true
			frames.firstOrNull()?.invalidate()
			ui.view.refreshGlass()
			return
		}
		screen.pinned -= this
		all.remove(ui.view, this)
	}

	fun draw(canvas: Canvas, frame: ScreenFrame) {
		val alpha = ui.view.alpha
		if (!(isHidden || isLeft) || !wasVisible || alpha <= 0) return
		val place = place ?: return
		val layer = if (alpha >= 1) canvas.save() else canvas.saveLayerAlpha(place, (alpha * 255).toInt())
		canvas.translate(place.left, place.top)
		ui.view.draw(canvas)
		canvas.restoreToCount(layer)
	}

	fun placeOf(view: View, frame: ScreenFrame) = if (view === ui.view) place else view.placeOn(frame, page)

	companion object {
		private val all = WeakHashMap<View, Pinned>()

		/** What is pinned with this view, if it is. */
		fun of(view: View): Pinned? = all[view]
	}
}

/** Where something over the page is in a frame that would stand still. */
private fun View.placeOn(frame: ScreenFrame, page: View): RectF? {
	val place = placeIn(page) ?: return null
	var view: View = frame
	while (view !== page) {
		place.offset(-view.left.toFloat(), -view.top.toFloat())
		view = view.parent as? View ?: return null
	}
	return place
}
