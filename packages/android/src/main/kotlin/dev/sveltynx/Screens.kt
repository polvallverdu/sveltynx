package dev.sveltynx

import android.animation.Animator
import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentActivity
import androidx.fragment.app.FragmentManager
import androidx.fragment.app.FragmentTransaction
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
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
	val color get() = lynxBackground.backgroundColor

	/** What is over the whole app, and comes and goes with this screen. */
	internal val pinned = mutableListOf<Pinned>()

	/** What Lynx took out in this update, and where each view was. */
	private val removed = mutableListOf<Triple<ViewGroup, View, Int>>()
	internal var isLeaving = false
		private set

	override fun createView(context: Context) = AndroidView(context)

	override fun removeView(child: LynxBaseUI) {
		if (!keeps(child, mView)) super.removeView(child)
	}

	/**
	 * Lynx takes what has a `z-index` out of the screen or a box in it on its own, right before or after
	 * the screen itself. A screen that leaves still shows for a moment, and it has to stay whole. Gives
	 * true when the child has to stay in its [box].
	 */
	internal fun keeps(child: LynxBaseUI, box: ViewGroup): Boolean {
		if (isLeaving) return true
		val view = (child as? LynxUI<*>)?.view ?: return false
		val index = box.indexOfChild(view)
		if (index >= 0) {
			if (removed.isEmpty()) mView.post(removed::clear)
			removed += Triple(box, view, index)
		}
		return false
	}

	/** Svelte took the screen away, and Android may still move it. */
	fun leave() {
		isLeaving = true
		for ((box, view, index) in removed.asReversed()) if (view.parent == null) box.addView(view, index)
		removed.clear()
	}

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
	val top get() = shown.lastOrNull()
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

	/** The one that left the first screen of a tab, until the other tab shows. */
	private var leaving: BackGesture? = null

	/**
	 * A drag that began while the last screen was still on its way: where it began, and where it is.
	 * The screens follow it as soon as they stand still, also when the finger does.
	 */
	private var waiting: Pair<BackEventCompat, BackEventCompat>? = null
	private val pickUp = Runnable { waiting?.let { (start, now) -> begin(start, now) } }

	private fun begin(start: BackEventCompat, now: BackEventCompat) {
		waiting = null
		val screen = shown.lastOrNull() ?: return
		val next = shown.getOrNull(shown.size - 2)
		// From the first screen of a tab there is another tab to see, and only a swipe has time for it.
		if (next == null && (!catchesBack || start.swipeEdge == BackEventCompat.EDGE_NONE)) return
		val top = screen.fragment?.view as? ScreenFrame
		val below = next?.let { it.fragment?.view as? ScreenFrame }
		if (top == null || (next != null && below == null) || top.isHeld || top.isMoving || below?.isMoving == true) {
			waiting = start to now
			mView.postOnAnimation(pickUp)
			return
		}
		if (next == null) peek(true)
		gesture = BackGesture(top, below, (next ?: screen).color, start, now)
	}

	/** With `swiped` the screen is gone already, and the tab that this leads to shows. */
	private fun sendBack(swiped: Boolean) = lynxContext.eventEmitter.sendCustomEvent(
		LynxDetailEvent(sign, "back", hashMapOf<String, Any>("swiped" to swiped)),
	)

	/** Whether the tab that going back leads to shows behind this one. */
	private fun peek(shows: Boolean) = lynxContext.eventEmitter.sendCustomEvent(
		LynxDetailEvent(sign, "peek", hashMapOf<String, Any>("shows" to shows)),
	)

	private fun stopGesture() {
		waiting = null
		mView.removeCallbacks(pickUp)
		gesture?.run {
			stop()
			if (isAlone) peek(false)
		}
		gesture = null
	}

	private fun stopLeaving() {
		leaving?.release()
		leaving = null
	}

	/**
	 * Goes back, for this whole stack. The fragments could do it themselves, but they can only play
	 * a transition along with the finger, and Android's gesture is not a part of its transition.
	 */
	private val onBack = object : OnBackPressedCallback(false) {
		override fun handleOnBackStarted(backEvent: BackEventCompat) {
			stopGesture()
			// The screen is on its way to another tab already.
			if (leaving == null) begin(backEvent, backEvent)
		}

		override fun handleOnBackProgressed(backEvent: BackEventCompat) {
			gesture?.move(backEvent)
			waiting = waiting?.copy(second = backEvent)
		}

		override fun handleOnBackCancelled() = stopGesture()

		override fun handleOnBackPressed() {
			waiting = null
			mView.removeCallbacks(pickUp)
			if (shown.size > 1) {
				if (!shareBack()) gesture?.finish()
				gesture = null
				host?.childFragmentManager?.popBackStack()
				return
			}
			if (leaving != null) return
			val swiped = gesture ?: return sendBack(swiped = false)
			gesture = null
			leaving = swiped
			swiped.leave {
				sendBack(swiped = true)
				// The other tab takes its place. If none does, such as after an error, the screen comes back.
				mView.postDelayed({
					if (leaving === swiped) {
						stopLeaving()
						peek(false)
					}
				}, 1000)
			}
		}
	}

	/** Lets what the last two screens have in common move back. */
	private fun shareBack(): Boolean {
		val top = shown.lastOrNull() ?: return false
		return share(top, shown.getOrNull(shown.size - 2) ?: return false, opens = false)
	}

	private fun share(from: Screen, to: Screen, opens: Boolean): Boolean {
		val motion = SharedMotion.between(from, to, opens, gesture) ?: return false
		from.fragment?.shared = motion
		to.fragment?.shared = motion
		return true
	}

	/**
	 * Android takes no new screens while the app is in the background. One that Svelte opened there,
	 * such as for a tap on a notification, shows when the app is back.
	 */
	private val onStart = LifecycleEventObserver { _, event ->
		if (event == Lifecycle.Event.ON_START) requestSync()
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
		if (!active) stopLeaving()
		onBack.isEnabled = active && (catchesBack || shown.size > 1)
	}

	override fun createView(context: Context): AndroidView =
		object : AndroidView(context) {
			override fun onAttachedToWindow() {
				super.onAttachedToWindow()
				activity.onBackPressedDispatcher.addCallback(onBack)
				activity.lifecycle.addObserver(onStart)
				requestSync()
			}

			override fun onDetachedFromWindow() {
				onBack.remove()
				activity.lifecycle.removeObserver(onStart)
				stopGesture()
				stopLeaving()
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
		child.leave()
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
		// The screens under the finger may be the ones that go. A drag that waits takes the new ones.
		if (gesture != null) stopGesture()
		val host = host ?: StackHost().also {
			host = it
			activity.supportFragmentManager.beginTransaction().add(mView.id, it).commitNow()
			it.childFragmentManager.addOnBackStackChangedListener(onStackChange)
		}
		val fragments = host.childFragmentManager
		val common = wanted.zip(shown).takeWhile { (a, b) -> a === b }.size
		val added = wanted.drop(common)
		// A screen that stays on top, when one below it goes, should not seem to move.
		val animate = added.lastOrNull() !in shown
		val old = shown.lastOrNull()
		if (added.isEmpty() && old != null) share(old, wanted.last(), opens = false)
		while (shown.size > maxOf(common, 1)) {
			shown.removeAt(shown.lastIndex)
			fragments.popBackStack()
		}
		if (common == 0) fragments.replaceFirst(added.first(), animate)
		for (screen in if (common == 0) added.drop(1) else added) fragments.push(screen, animate)
		if (added.isNotEmpty() && animate && old != null) share(old, wanted.last(), opens = true)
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

class ScreenFragment(val screen: Screen) : Fragment() {
	/** What the next transition of this screen moves. */
	internal var shared: SharedMotion? = null

	override fun onCreateView(
		inflater: LayoutInflater,
		container: ViewGroup?,
		savedInstanceState: Bundle?,
	): View {
		(screen.view.parent as? ViewGroup)?.removeView(screen.view)
		return ScreenFrame(requireContext()).apply {
			isScreen = true
			addView(screen.view)
			drawInside = { canvas -> for (one in screen.pinned) one.draw(canvas, this) }
		}
	}

	// From a remote or a keyboard, a new screen gives the focus to its first thing, and one that shows
	// again gives it back to what had it.

	override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
		super.onViewCreated(view, savedInstanceState)
		Focus.enter(view)
	}

	override fun onHiddenChanged(hidden: Boolean) {
		super.onHiddenChanged(hidden)
		if (!hidden) view?.let(Focus::comeBack)
	}

	/** Moves as activities do on this phone, also when the user goes back. */
	override fun onCreateAnimator(transit: Int, enter: Boolean, nextAnim: Int): Animator? {
		val frame = requireView() as ScreenFrame
		shared?.let {
			shared = null
			return it.animator(screen)
		}
		frame.ending?.let {
			frame.ending = null
			return it
		}
		if (frame.isHeld) return null
		return when (transit) {
			FragmentTransaction.TRANSIT_FRAGMENT_OPEN -> frame.phoneAnimator(opens = true, enter)
			FragmentTransaction.TRANSIT_FRAGMENT_CLOSE -> frame.phoneAnimator(opens = false, enter)
			FragmentTransaction.TRANSIT_FRAGMENT_FADE -> frame.fade(enter)
			else -> null
		}
	}
}
