package dev.sveltynx

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Rect
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.core.animation.addListener
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.children
import androidx.fragment.app.FragmentActivity
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.UIGroup
import com.lynx.tasm.behavior.ui.view.AndroidView
import com.lynx.tasm.event.LynxDetailEvent
import com.lynx.tasm.utils.ContextUtils
import kotlin.math.abs

/**
 * A menu that comes from the left, over the page. It has two `<native-screen>`s: the page, and then
 * the menu. It moves both itself, so they follow the finger, and tells Svelte where they end up.
 */
class Drawer(context: LynxContext) : UIGroup<AndroidView>(context) {
	private val frame get() = mView.getChildAt(0) as DrawerFrame

	private val onBack = object : OnBackPressedCallback(false) {
		override fun handleOnBackProgressed(backEvent: BackEventCompat) = frame.lean(backEvent.progress)

		override fun handleOnBackCancelled() = frame.settle()

		override fun handleOnBackPressed() = frame.moveTo(false)
	}

	override fun createView(context: Context): AndroidView = object : AndroidView(context) {
		override fun onDetachedFromWindow() {
			onBack.remove()
			super.onDetachedFromWindow()
		}
	}.apply {
		addView(DrawerFrame(context).apply {
			onGrab = ::recognizeGesturere
			onMove = { open ->
				updateTouch()
				lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, "moved", hashMapOf<String, Any>("open" to open)))
			}
		})
	}

	@LynxProp(name = "open", defaultBoolean = false)
	fun setOpen(value: Boolean) {
		if (value == frame.isOpen) return
		frame.moveTo(value, tells = false)
		updateTouch()
	}

	@LynxProp(name = "can-drag", defaultBoolean = true)
	fun setCanDrag(value: Boolean) {
		frame.canDrag = value
	}

	@LynxProp(name = "shrinks", defaultBoolean = true)
	fun setShrinks(value: Boolean) {
		frame.shrinks = value
	}

	/** Lynx finds what is under a finger itself, and does not know where the frames are. */
	private fun updateTouch() {
		val open = frame.isOpen
		for ((index, screen) in children.filterIsInstance<Screen>().withIndex()) {
			screen.setUserInteractionEnabled(open == (index == 1))
		}
		frame.page.importantForAccessibility =
			if (open) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
		onBack.remove()
		onBack.isEnabled = open
		// Added each time, as the last one added comes before the screens inside.
		if (open) (ContextUtils.getActivity(lynxContext) as FragmentActivity).onBackPressedDispatcher.addCallback(onBack)
	}

	override fun insertView(child: LynxUI<*>) {
		val isPage = children.filterIsInstance<Screen>().indexOf(child as Screen) == 0
		(if (isPage) frame.page else frame.panel).addView(child.view)
		updateTouch()
	}

	override fun removeView(child: LynxBaseUI) {
		val view = (child as Screen).view
		(view.parent as? ViewGroup)?.removeView(view)
	}

	override fun layoutChildren() {
		super.layoutChildren()
		frame.fill(mView)
		frame.panelWidth = (children.filterIsInstance<Screen>().getOrNull(1)?.width ?: 0).toFloat()
	}
}

internal class DrawerFrame(context: Context) : ScreenFrame(context) {
	val page = ScreenFrame(context)
	val panel = ScreenFrame(context)
	var onGrab = {}
	var onMove: (open: Boolean) -> Unit = {}
	var canDrag = true
	var shrinks = true
		set(value) {
			field = value
			draw()
		}

	var panelWidth = 0f
		set(value) {
			field = value
			draw()
		}

	/** Where it is, or where it is moving to. */
	var isOpen = false
		private set

	/** How far it is open, from 0 to 1. */
	private var position = 0f
		set(value) {
			field = value
			draw()
		}

	private var animator: ValueAnimator? = null

	init {
		addView(page)
		addView(panel)
		draw()
	}

	private fun draw() {
		panel.visibility = if (position > 0) VISIBLE else INVISIBLE
		panel.place((position - 1) * panelWidth, 0f, 1f, 1f, 1f)
		val lost = if (shrinks) SHRINK * position else 0f
		page.place(width * lost / 2, height * lost / 2, 1 - lost, 1 - lost, 1f)
		page.round(if (shrinks) (position * 4).coerceAtMost(1f) * screenCorners else 0f)
		shadeUnder(panel, SHADE * position)
	}

	// Where it goes.

	fun moveTo(open: Boolean, speed: Float = 0f, tells: Boolean = true) {
		val changes = open != isOpen
		isOpen = open
		if (changes && open) hideKeyboard()
		if (changes) keepFocus(open)
		animate(speed)
		if (changes && tells) onMove(open)
	}

	/** The remote's focus goes into the menu while it is open, stays there, and then goes back. */
	private fun keepFocus(open: Boolean) {
		if (open) {
			Focus.open(panel)
			page.descendantFocusability = FOCUS_BLOCK_DESCENDANTS
		} else {
			page.descendantFocusability = FOCUS_BEFORE_DESCENDANTS
			Focus.close(panel)
		}
	}

	/** Back to where it was, after a gesture that the user took back. */
	fun settle() = animate(0f)

	/** Shows that going back will close it, while the user can still change their mind. */
	fun lean(progress: Float) {
		animator?.cancel()
		position = 1 - LEAN * progress
	}

	private fun animate(speed: Float) {
		animator?.cancel()
		val end = if (isOpen) 1f else 0f
		if (panelWidth == 0f || !isAttachedToWindow) {
			position = end
			return
		}
		val left = abs(end - position) * panelWidth
		if (left == 0f) return
		animator = ValueAnimator.ofFloat(position, end).apply {
			// A fast finger gets a fast end.
			duration = if (speed == 0f) LENGTH else (2000 * left / abs(speed)).toLong().coerceIn(120, LENGTH)
			interpolator = SLOWS_DOWN
			addUpdateListener { position = it.animatedValue as Float }
			addListener(onEnd = { animator = null })
			start()
		}
	}

	private fun hideKeyboard() {
		val window = (ContextUtils.getActivity(context) ?: return).window
		WindowCompat.getInsetsController(window, this).hide(WindowInsetsCompat.Type.ime())
	}

	// The finger.

	private enum class Touch { WAITS, DRAGS, IS_OF_THE_PAGE }

	private val slop = ViewConfiguration.get(context).scaledTouchSlop
	private val fast = 400 * resources.displayMetrics.density
	private val speed = VelocityTracker.obtain()
	private var touch = Touch.WAITS
	private var isOutside = false
	private var startX = 0f
	private var startY = 0f
	private var startPosition = 0f

	/** A slider or a pager under the finger says the drag is its own. */
	override fun requestDisallowInterceptTouchEvent(disallow: Boolean) {
		if (disallow && touch == Touch.WAITS && !isOutside) touch = Touch.IS_OF_THE_PAGE
		super.requestDisallowInterceptTouchEvent(disallow)
	}

	/** Sees a touch before the page does, and takes it away from the page when it becomes a drag. */
	override fun dispatchTouchEvent(event: MotionEvent): Boolean {
		when (event.actionMasked) {
			MotionEvent.ACTION_DOWN -> {
				speed.clear()
				isOutside = position > 0 && event.x > position * panelWidth
				when {
					// Catches it while it moves.
					animator != null -> grab(event)
					isOpen || canDrag -> touch = Touch.WAITS
					else -> touch = Touch.IS_OF_THE_PAGE
				}
				startX = event.x
				startY = event.y
			}
			MotionEvent.ACTION_MOVE -> if (touch == Touch.WAITS) decide(event)
		}
		speed.addMovement(event)
		if (touch == Touch.DRAGS) drag(event)
		else if (!isOutside) super.dispatchTouchEvent(event)
		else if (event.actionMasked == MotionEvent.ACTION_UP && touch == Touch.WAITS) moveTo(false)
		return true
	}

	private fun decide(event: MotionEvent) {
		val x = event.x - startX
		val y = event.y - startY
		if (abs(x) <= slop && abs(y) <= slop) return
		val rightWay = if (isOpen) x < 0 else x > 0
		if (abs(x) <= abs(y) || !rightWay || (if (isOpen) panel else page).scrolls(event, if (x > 0) -1 else 1)) {
			touch = Touch.IS_OF_THE_PAGE
			return
		}
		val cancel = MotionEvent.obtain(event).apply { action = MotionEvent.ACTION_CANCEL }
		super.dispatchTouchEvent(cancel)
		cancel.recycle()
		grab(event)
		hideKeyboard()
	}

	private fun grab(event: MotionEvent) {
		animator?.cancel()
		touch = Touch.DRAGS
		startX = event.x
		startPosition = position
		parent.requestDisallowInterceptTouchEvent(true)
		onGrab()
	}

	private fun drag(event: MotionEvent) {
		if (event.actionMasked == MotionEvent.ACTION_CANCEL) return settle()
		position = (startPosition + (event.x - startX) / panelWidth.coerceAtLeast(1f)).coerceIn(0f, 1f)
		if (event.actionMasked != MotionEvent.ACTION_UP) return
		speed.computeCurrentVelocity(1000)
		val velocity = speed.xVelocity
		if (abs(velocity) > fast) moveTo(velocity > 0, velocity) else moveTo(position > 0.5f)
	}

	/** Whether something under the finger scrolls sideways itself, and is not at its end. */
	private fun View.scrolls(event: MotionEvent, direction: Int): Boolean {
		val seen = Rect()
		if (!isShown || !getGlobalVisibleRect(seen)) return false
		val window = IntArray(2)
		this@DrawerFrame.rootView.getLocationOnScreen(window)
		if (!seen.contains(event.rawX.toInt() - window[0], event.rawY.toInt() - window[1])) return false
		return canScrollHorizontally(direction) ||
			this is ViewGroup && children.any { it.scrolls(event, direction) }
	}

	private companion object {
		const val SHRINK = 0.07f
		const val SHADE = 0.4f
		const val LEAN = 0.1f
		const val LENGTH = 300L
		val SLOWS_DOWN = PathInterpolator(0.05f, 0.7f, 0.1f, 1f)
	}
}
