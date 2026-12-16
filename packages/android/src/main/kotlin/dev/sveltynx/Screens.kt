package dev.sveltynx

import android.animation.Animator
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.animation.TimeInterpolator
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Outline
import android.graphics.Path
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.animation.PathInterpolator
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.core.animation.addListener
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentActivity
import androidx.fragment.app.FragmentManager
import androidx.fragment.app.FragmentTransaction
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.UIGroup
import com.lynx.tasm.behavior.ui.view.AndroidView
import com.lynx.tasm.event.LynxDetailEvent
import com.lynx.tasm.utils.ContextUtils

/** One screen. A [ScreenFragment] shows its view. */
class Screen(context: LynxContext) : UIGroup<AndroidView>(context) {
	var fragment: ScreenFragment? = null

	override fun createView(context: Context) = AndroidView(context)

	/** Tells Svelte that the user left, so it takes the screen out of its tree. */
	fun reportPopped() {
		lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, "popped"))
	}
}

/**
 * The screens on top of each other. Svelte adds and removes `<native-screen>`s, and this makes
 * Android's back stack the same, so the system moves between them and handles going back.
 */
class ScreenStack(context: LynxContext) : UIGroup<AndroidView>(context) {
	private val activity = ContextUtils.getActivity(context) as FragmentActivity

	/** Holds this stack's screens, as Android keeps one back stack per fragment manager. */
	private var host: StackHost? = null

	/** The screens Svelte wants, and those on Android's back stack. */
	private val wanted = mutableListOf<Screen>()
	private val shown = mutableListOf<Screen>()
	private var syncing = false
	private var active = true
	private var catchesBack = false

	private val onStackChange = object : FragmentManager.OnBackStackChangedListener {
		override fun onBackStackChanged() = updateBack()

		/**
		 * Runs when a screen starts to leave for good, so a held back gesture does not count until
		 * the user lets go. What Svelte took away itself is no longer in `shown` by now.
		 */
		override fun onBackStackChangeCommitted(fragment: Fragment, pop: Boolean) {
			if (!pop || fragment !is ScreenFragment || !fragment.isRemoving) return
			if (shown.remove(fragment.screen)) fragment.screen.reportPopped()
			updateBack()
		}
	}

	/** The back gesture that is under way, and the two screens it moves. */
	private var gesture: BackGesture? = null

	/**
	 * Goes back, for this whole stack. The fragments could do it themselves, but they can only play
	 * a transition along with the finger, and Material's gesture is not a part of its transition.
	 */
	private val onBack = object : OnBackPressedCallback(false) {
		override fun handleOnBackStarted(backEvent: BackEventCompat) {
			val top = shown.lastOrNull()?.fragment?.view as? ScreenFrame ?: return
			val below = shown.getOrNull(shown.size - 2)?.fragment?.view as? ScreenFrame ?: return
			gesture?.stop()
			gesture = BackGesture(top, below, backEvent)
		}

		override fun handleOnBackProgressed(backEvent: BackEventCompat) {
			gesture?.move(backEvent)
		}

		override fun handleOnBackCancelled() {
			gesture?.cancel()
			gesture = null
		}

		override fun handleOnBackPressed() {
			gesture?.finish()
			gesture = null
			if (shown.size > 1) host?.childFragmentManager?.popBackStack()
			else lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, "back"))
		}
	}

	/** Whether going back is about this stack. The stacks of the other tabs are not. */
	@LynxProp(name = "active", defaultBoolean = true)
	fun setActive(value: Boolean) {
		active = value
		mView.post(::updateBack)
	}

	/** Sends `back` when the user goes back from the first screen, instead of leaving the app. */
	@LynxProp(name = "catches-back", defaultBoolean = false)
	fun setCatchesBack(value: Boolean) {
		catchesBack = value
		mView.post(::updateBack)
	}

	private fun updateBack() {
		onBack.isEnabled = active && (catchesBack || shown.size > 1)
	}

	override fun createView(context: Context): AndroidView =
		object : AndroidView(context) {
			override fun onAttachedToWindow() {
				super.onAttachedToWindow()
				activity.onBackPressedDispatcher.addCallback(onBack)
				requestSync()
			}

			override fun onDetachedFromWindow() {
				onBack.remove()
				gesture?.stop()
				gesture = null
				host?.let {
					// When Android ends the activity, the fragment is gone before this view.
					if (it.isAdded) it.childFragmentManager.removeOnBackStackChangedListener(onStackChange)
					activity.supportFragmentManager.run {
						if (!isDestroyed) beginTransaction().remove(it).commitAllowingStateLoss()
					}
				}
				host = null
				shown.clear()
				super.onDetachedFromWindow()
			}

			override fun onViewAdded(child: View) {
				super.onViewAdded(child)
				(child as ScreenFrame).fill(this)
			}
		}.apply { id = View.generateViewId() }

	/** Lynx goes through its own elements here, and the frames around the screens are not among them. */
	override fun layoutChildren() {
		super.layoutChildren()
		for (index in 0 until mView.childCount) (mView.getChildAt(index) as ScreenFrame).fill(mView)
	}

	override fun insertView(child: LynxUI<*>) {
		// Lynx's order, which an insert in the middle needs.
		val screen = child as Screen
		wanted -= screen
		wanted.add(children.filterIsInstance<Screen>().indexOf(screen).coerceIn(0, wanted.size), screen)
		requestSync()
	}

	override fun removeView(child: LynxBaseUI) {
		wanted -= child as Screen
		requestSync()
	}

	/** Waits for the rest of the update: a deep link adds several screens at once. */
	private fun requestSync() {
		if (syncing) return
		syncing = true
		mView.post {
			syncing = false
			if (mView.isAttachedToWindow && !activity.supportFragmentManager.isStateSaved) sync()
		}
	}

	private fun sync() {
		if (wanted.isEmpty() || wanted == shown) return
		// The screens under the finger may be the ones that go.
		gesture?.stop()
		gesture = null
		val host = host ?: StackHost().also {
			host = it
			activity.supportFragmentManager.beginTransaction().add(mView.id, it).commitNow()
			it.childFragmentManager.addOnBackStackChangedListener(onStackChange)
		}
		val fragments = host.childFragmentManager
		val common = wanted.zip(shown).takeWhile { (a, b) -> a === b }.size
		val added = wanted.drop(common).toMutableList()
		// A screen that stays on top, when one below it goes, should not seem to move.
		val animate = added.lastOrNull() !in shown
		while (shown.size > maxOf(common, 1)) {
			shown.removeAt(shown.lastIndex)
			fragments.popBackStack()
		}
		if (common == 0) fragments.replaceFirst(added.removeAt(0), animate)
		for (screen in added) fragments.push(screen, animate)
		updateBack()
	}

	/** The first screen is not on the back stack, so going back from it leaves the app. */
	private fun FragmentManager.replaceFirst(screen: Screen, animate: Boolean) {
		val old = shown.removeFirstOrNull()
		shown += screen
		beginTransaction().apply {
			setReorderingAllowed(true)
			if (old != null) {
				if (animate) setTransition(FragmentTransaction.TRANSIT_FRAGMENT_FADE)
				old.fragment?.let(::remove)
			}
			add(R.id.sveltynx_screens, newFragment(screen))
			commit()
		}
	}

	private fun FragmentManager.push(screen: Screen, animate: Boolean) {
		val below = shown.last().fragment
		shown += screen
		beginTransaction().apply {
			setReorderingAllowed(true)
			if (animate) setTransition(FragmentTransaction.TRANSIT_FRAGMENT_OPEN)
			if (below != null) hide(below)
			add(R.id.sveltynx_screens, newFragment(screen))
			addToBackStack(null)
			commit()
		}
	}

	private fun newFragment(screen: Screen) = ScreenFragment(screen).also { screen.fragment = it }
}

/** Has no look of its own: its frame fills the stack, and the screens fill the frame. */
class StackHost : Fragment() {
	override fun onCreateView(
		inflater: LayoutInflater,
		container: ViewGroup?,
		savedInstanceState: Bundle?,
	): View = ScreenFrame(requireContext()).apply { id = R.id.sveltynx_screens }
}

/**
 * What moves in a transition. Each fragment has its own, because a screen can move to a new fragment
 * while the old one is still leaving, which then takes only its empty frame away.
 */
internal class ScreenFrame(context: Context) : ViewGroup(context) {
	/** How round the corners are, in pixels. */
	var corners = 0f
		set(value) {
			field = value
			clipToOutline = value > 0
			invalidateOutline()
		}

	/** How dark the screen is, from 0 to 1, while another one is over it. */
	var shade = 0f
		set(value) {
			field = value
			foreground = if (value > 0) ColorDrawable((value * 255).toInt() shl 24) else null
		}

	init {
		outlineProvider = object : ViewOutlineProvider() {
			override fun getOutline(view: View, outline: Outline) =
				outline.setRoundRect(0, 0, view.width, view.height, corners)
		}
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

class ScreenFragment(val screen: Screen) : Fragment() {
	override fun onCreateView(
		inflater: LayoutInflater,
		container: ViewGroup?,
		savedInstanceState: Bundle?,
	): View {
		(screen.view.parent as? ViewGroup)?.removeView(screen.view)
		return ScreenFrame(requireContext()).apply { addView(screen.view) }
	}

	/**
	 * Android's own move between screens, which Material calls the shared axis: the new screen comes
	 * a short way from the side and fades in, and going back is the reverse.
	 */
	override fun onCreateAnimator(transit: Int, enter: Boolean, nextAnim: Int): Animator? {
		val frame = requireView() as ScreenFrame
		val far = SLIDE * resources.displayMetrics.density
		fun slide(from: Float, to: Float) = ObjectAnimator.ofFloat(frame, View.TRANSLATION_X, from, to).apply {
			duration = DURATION
			interpolator = EMPHASIZED
		}
		fun fade(from: Float, to: Float, delay: Long) = ObjectAnimator.ofFloat(frame, View.ALPHA, from, to).apply {
			// Not `startDelay`, with which the screen is there at once and only then starts to fade.
			duration = delay + FADE
			interpolator = TimeInterpolator { ((it * duration - delay) / FADE).coerceIn(0f, 1f) }
		}
		val parts: List<Animator> = when (transit) {
			FragmentTransaction.TRANSIT_FRAGMENT_OPEN ->
				if (enter) listOf(slide(far, 0f), fade(0f, 1f, 50)) else listOf(slide(0f, -far))
			// A screen that the finger already moved goes on from where it is.
			FragmentTransaction.TRANSIT_FRAGMENT_CLOSE ->
				if (enter) listOf(slide(-far, 0f))
				else {
					val away = if (frame.translationX < 0) -far else far
					listOf(slide(frame.translationX, frame.translationX + away), fade(1f, 0f, 35))
				}
			FragmentTransaction.TRANSIT_FRAGMENT_FADE ->
				listOf(if (enter) fade(0f, 1f, 0) else fade(1f, 0f, 0))
			else -> return null
		}
		return AnimatorSet().apply { playTogether(parts) }
	}
}

/** How far a screen comes from the side, in dp, and how long that and its fade take. */
private const val SLIDE = 96
private const val DURATION = 450L
private const val FADE = 83L

/** Material's "emphasized" curve. */
private val EMPHASIZED = PathInterpolator(
	Path().apply {
		cubicTo(0.05f, 0f, 0.133333f, 0.06f, 0.166666f, 0.4f)
		cubicTo(0.208333f, 0.82f, 0.25f, 1f, 1f, 1f)
	},
)

/**
 * The back gesture as Material draws it: the screen gets a tenth smaller and round, and leans away
 * from the edge the finger came from. The one below is already there, a little dark.
 */
private class BackGesture(
	private val top: ScreenFrame,
	private val below: ScreenFrame,
	private val start: BackEventCompat,
) {
	private val density = top.resources.displayMetrics.density
	private var animator: ValueAnimator? = null

	init {
		below.translationX = 0f
		below.visibility = View.VISIBLE
		move(start)
	}

	fun move(event: BackEventCompat) {
		val progress = EASE.getInterpolation(event.progress)
		val side = if (event.swipeEdge == BackEventCompat.EDGE_RIGHT) -1 else 1
		val up = (event.touchY - start.touchY) / top.height.coerceAtLeast(1)
		draw(
			scale = 1 - SHRINK * progress,
			x = side * progress * (top.width * SHRINK / 2 - 8 * density),
			y = up * progress * (top.height * SHRINK / 2 - 8 * density),
			round = (progress * 4).coerceAtMost(1f),
			shade = SHADE,
		)
	}

	private fun draw(scale: Float, x: Float, y: Float, round: Float, shade: Float) {
		top.scaleX = scale
		top.scaleY = scale
		top.translationX = x
		top.translationY = y
		top.corners = round * CORNERS * density
		below.shade = shade
	}

	/** The finger went back: the screen does too. */
	fun cancel() {
		val (scale, x, y) = Triple(top.scaleX, top.translationX, top.translationY)
		val round = top.corners / (CORNERS * density)
		animator = ValueAnimator.ofFloat(1f, 0f).apply {
			duration = 200
			interpolator = EASE
			addUpdateListener {
				val left = it.animatedValue as Float
				draw(1 - (1 - scale) * left, x * left, y * left, round * left, SHADE * left)
			}
			addListener(onEnd = { stop() })
			start()
		}
	}

	/** The user went back. The fragments take the top screen away, from where it is now. */
	fun finish() {
		ValueAnimator.ofFloat(below.shade, 0f).apply {
			duration = FADE + 35
			addUpdateListener { below.shade = it.animatedValue as Float }
			start()
		}
	}

	/** Puts both screens back as they were. */
	fun stop() {
		animator?.removeAllListeners()
		animator?.cancel()
		draw(1f, 0f, 0f, 0f, 0f)
		below.visibility = View.GONE
	}

	private companion object {
		const val SHRINK = 0.1f
		const val SHADE = 0.2f
		const val CORNERS = 28
		val EASE = PathInterpolator(0.1f, 0.1f, 0f, 1f)
	}
}
