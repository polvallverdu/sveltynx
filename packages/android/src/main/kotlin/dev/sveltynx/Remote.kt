package dev.sveltynx

import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.view.FocusFinder
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.widget.HorizontalScrollView
import android.widget.ScrollView
import com.lynx.tasm.behavior.ui.list.container.ListContainerView
import com.lynx.tasm.utils.ContextUtils
import java.lang.ref.WeakReference
import java.util.WeakHashMap
import kotlin.math.roundToInt

// The focus, for a TV's remote and for a keyboard's arrows. Android moves it from one view to the
// nearest in a direction by itself. What this adds: rows of a list that are not drawn yet, a first
// focus on each new screen, and the focus back where it was after a screen or a dialog. With a finger
// nothing has the focus, and none of this runs.

private var tv: Boolean? = null

/** A TV: Android TV, Google TV, or a box on one. It stays the same while the app runs. For modules too. */
val Context.isTV: Boolean
	get() = tv ?: DeviceKind.isTV(this).also { tv = it }

private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }

/** White on a dark page, black on a light one. */
private val View.ringColor: Int
	get() {
		val night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
		val dark = (ContextUtils.getActivity(context) as? SveltynxActivity)?.isDark ?: night
		return if (dark) Color.WHITE else Color.BLACK
	}

/**
 * The ring around what has the focus of a TV's remote, as Google's TV apps draw it: inside the edge, so
 * that what is around it does not cut it off.
 */
internal fun drawRing(canvas: Canvas, view: View, radius: Float) {
	val width = 3 * view.resources.displayMetrics.density
	ringPaint.strokeWidth = width
	ringPaint.color = view.ringColor
	val half = width / 2
	canvas.drawRoundRect(
		half + view.scrollX, half + view.scrollY, view.width - half + view.scrollX, view.height - half + view.scrollY,
		maxOf(0f, radius - half), maxOf(0f, radius - half), ringPaint,
	)
}

/**
 * On a TV, the same ring on a view of a module while it has the focus, with corners of [radius] dp.
 * Nothing anywhere else.
 */
fun View.showFocusRing(radius: Float = 0f) = showFocusRing { radius * resources.displayMetrics.density }

/** The ring, with corners that can change: in pixels. */
internal fun View.showFocusRing(radius: () -> Float) {
	if (!context.isTV) return
	val ring = GradientDrawable()
	val before = onFocusChangeListener
	setOnFocusChangeListener { view, focused ->
		ring.setStroke((3 * resources.displayMetrics.density).roundToInt(), view.ringColor)
		ring.cornerRadius = radius()
		view.foreground = if (focused && !view.isInTouchMode) ring else null
		before?.onFocusChange(view, focused)
	}
}

/** Whether the focus shows: a remote or a keyboard moves it, and no finger touched the screen since. */
internal val View.isKeyed get() = !isInTouchMode

internal object Focus {
	/** What had the focus in each screen, for when the user comes back to it. */
	private val last = WeakHashMap<View, WeakReference<View>>()

	/** Remembers what gets the focus, in the screen it is on. */
	fun follow(root: View) {
		root.viewTreeObserver.addOnGlobalFocusChangeListener(
			ViewTreeObserver.OnGlobalFocusChangeListener { _, now ->
				if (now == null || now === root) return@OnGlobalFocusChangeListener
				val screen = screenOf(now) ?: return@OnGlobalFocusChangeListener
				last[screen] = WeakReference(now)
			},
		)
	}

	private fun screenOf(view: View): View? {
		var at = view.parent
		while (at is View) {
			if (at is ScreenFrame && at.isScreen) return at
			at = at.parent
		}
		return null
	}

	/** A screen shows again: what had the focus there gets it back, or else the first thing. */
	fun comeBack(screen: View) {
		if (!screen.isKeyed) return
		screen.post {
			val view = last[screen]?.get()
			if (view != null && view.isAttachedToWindow && view.isShown && view.requestFocus()) return@post
			first(screen)
		}
	}

	/** A new screen. Waits until its views are there and have their places. */
	fun enter(screen: View) {
		if (!screen.isKeyed) return
		var tries = 0
		val look = object : Runnable {
			override fun run() {
				if (++tries > 20 || !screen.isKeyed) return
				// Something in it took the focus already, such as a field with `autofocus`.
				if (screen.findFocus() != null) return
				if (!screen.isAttachedToWindow || !screen.isShown || !first(screen, waits = tries < 10)) {
					screen.postDelayed(this, 50)
				}
			}
		}
		screen.post(look)
	}

	/**
	 * Gives the focus to what `autofocus` names, or else to the first thing below the top bar, as one
	 * reads: from the top, and from the left. A menu as high as the screen, at its side, comes last.
	 * Gives false when nothing there can have it, or, while [waits], nothing but the top bar.
	 */
	fun first(container: View, waits: Boolean = false): Boolean {
		if (container !is ViewGroup) return container.requestFocus()
		val all = ArrayList<View>()
		container.addFocusables(all, View.FOCUS_DOWN, View.FOCUSABLES_ALL)
		// A container that can have the focus itself, such as a list, is not the first thing in it.
		all.remove(container)
		if (all.isEmpty()) return false
		all.firstOrNull { (it as? HasSemantics)?.semantics?.autofocus == true }?.let { if (comeInto(it)) return true }
		val places = all.associateWith { view ->
			Rect(0, 0, view.width, view.height).also { container.offsetDescendantRectToMyCoords(view, it) }
		}
		val box = Rect().also(container::getDrawingRect)
		val bar = box.top + (96 * container.resources.displayMetrics.density).roundToInt()
		val ordered = all.sortedWith(
			compareBy<View>({ places[it]!!.height() > box.height() * 0.6f }, { places[it]!!.top }, { places[it]!!.left }),
		)
		val below = ordered.firstOrNull { places[it]!!.bottom > bar }
		if (below == null && waits) return false
		return (below?.let(::comeInto) ?: false) || ordered.any(::comeInto)
	}

	/**
	 * Gives it the focus as if it came from above. Jetpack Compose then gives it on to its first control,
	 * where it would otherwise keep it itself.
	 */
	private fun comeInto(view: View) = view.requestFocus(View.FOCUS_DOWN, Rect(0, -1, view.width, 0))

	// A dialog: the focus goes in, stays in, and goes back to what opened it.

	private val openers = WeakHashMap<View, WeakReference<View>>()

	fun open(dialog: View) {
		val before = dialog.rootView.findFocus()
		if (before != null && !dialog.isAncestorOf(before)) openers[dialog] = WeakReference(before)
		if (!dialog.isKeyed) return
		var tries = 0
		val look = object : Runnable {
			override fun run() {
				if (dialog.findFocus() != null || first(dialog)) return
				if (++tries < 10) {
					// It may still be coming in, and hidden.
					dialog.postDelayed(this, 50)
				} else {
					// Nothing in it can have it, and the button that opened it should not.
					dialog.rootView.findFocus()?.clearFocus()
				}
			}
		}
		dialog.post(look)
	}

	fun close(dialog: View) {
		val opener = openers.remove(dialog)?.get() ?: return
		if (!dialog.isKeyed) return
		// After what covered the rest is gone.
		opener.post { if (opener.isAttachedToWindow && opener.isShown) opener.requestFocus() }
	}
}

private fun View.isAncestorOf(view: View): Boolean {
	var at: Any? = view
	while (at is View) {
		if (at === this) return true
		at = at.parent
	}
	return false
}

/** The arrows of a remote or a keyboard, after the views had their say. Gives true for one it used. */
internal class Remote(private val root: ViewGroup) {
	init {
		Focus.follow(root)
	}

	fun onKey(event: KeyEvent): Boolean {
		val direction = DIRECTIONS[event.keyCode] ?: return false
		if (event.action != KeyEvent.ACTION_DOWN || !event.hasNoModifiers()) return false
		return move(direction)
	}

	/** To the first thing of the page, after a menu at its side changed it. */
	fun intoPage() = Focus.first(root)

	/** Moves the focus one step that way, as an arrow does. */
	fun move(direction: Int): Boolean {
		val focused = root.findFocus()
		// The page has not given it to anything yet, or what had it went away.
		if (focused == null || focused === root) return Focus.first(root)
		val finder = FocusFinder.getInstance()
		var next = finder.findNextFocus(root, focused, direction)
		val scroller = scrollerFor(focused, direction)
		if (scroller != null && (next == null || !scroller.isAncestorOf(next))) {
			// A list shows its next rows before the focus leaves it: they are not drawn yet.
			if (scroller is ListContainerView) {
				scroll(scroller, focused, direction)
				return true
			}
			// What is further in the page comes before what is beside it, such as a bar over its end.
			finder.findNextFocus(scroller as ViewGroup, focused, direction)?.let { next = it }
		}
		val to = next ?: return false
		// From where the focus was, as Android does it: Jetpack Compose takes the nearest of its controls.
		val from = Rect(0, 0, focused.width, focused.height)
		root.offsetDescendantRectToMyCoords(focused, from)
		root.offsetRectIntoDescendantCoords(to, from)
		return to.requestFocus(direction, from)
	}

	/** What scrolls around the focus and can still go that way: a list, or a page's scroll view. */
	private fun scrollerFor(focused: View, direction: Int): View? {
		var at: Any? = focused
		while (at is View) {
			if ((at is ListContainerView || at is ScrollView || at is HorizontalScrollView) && at.canGo(direction)) return at
			at = at.parent
		}
		return null
	}

	private fun View.canGo(direction: Int) = when (direction) {
		View.FOCUS_DOWN -> canScrollVertically(1)
		View.FOCUS_UP -> canScrollVertically(-1)
		View.FOCUS_RIGHT -> canScrollHorizontally(1)
		else -> canScrollHorizontally(-1)
	}

	/** Half a list further, and then to the next thing in it, once its rows are drawn. */
	private fun scroll(list: ListContainerView, focused: View, direction: Int) {
		val forward = direction == View.FOCUS_DOWN || direction == View.FOCUS_RIGHT
		val size = if (direction == View.FOCUS_DOWN || direction == View.FOCUS_UP) list.height else list.width
		val from = Rect(0, 0, focused.width, focused.height)
		if (focused !== list) list.offsetDescendantRectToMyCoords(focused, from)
		list.scroll((if (forward) 1 else -1) * size / 2)
		if (focused === list) return
		var tries = 0
		val look = object : Runnable {
			override fun run() {
				val finder = FocusFinder.getInstance()
				val next = if (focused.isAttachedToWindow && focused.isFocused) {
					finder.findNextFocus(list, focused, direction)
				} else {
					// The row it was in went out of sight. From where it was.
					finder.findNextFocusFromRect(list, from, direction)
				}
				when {
					next != null -> next.requestFocus(direction)
					++tries < 6 -> list.postDelayed(this, 32)
					// Only text came: the list keeps the focus, and the arrows scroll it.
					!focused.isFocused -> list.requestFocus()
				}
			}
		}
		list.post(look)
	}

	private companion object {
		val DIRECTIONS = mapOf(
			KeyEvent.KEYCODE_DPAD_UP to View.FOCUS_UP,
			KeyEvent.KEYCODE_DPAD_DOWN to View.FOCUS_DOWN,
			KeyEvent.KEYCODE_DPAD_LEFT to View.FOCUS_LEFT,
			KeyEvent.KEYCODE_DPAD_RIGHT to View.FOCUS_RIGHT,
		)
	}
}
