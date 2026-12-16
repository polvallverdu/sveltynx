package dev.sveltynx

import android.animation.Animator
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import androidx.activity.OnBackPressedCallback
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

	private val onBack = object : OnBackPressedCallback(false) {
		override fun handleOnBackPressed() {
			lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, "back"))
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
		onBack.isEnabled = active && catchesBack && shown.size <= 1
		val stacks = activity.supportFragmentManager
		if (active && host?.isAdded == true && stacks.primaryNavigationFragment !== host && !stacks.isStateSaved) {
			stacks.beginTransaction().setPrimaryNavigationFragment(host).commit()
		}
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

	/** An Animator, not an Animation, is what Android can drag along with the back gesture. */
	override fun onCreateAnimator(transit: Int, enter: Boolean, nextAnim: Int): Animator? {
		val width = resources.displayMetrics.widthPixels.toFloat()
		val (property, from, to) = when (transit) {
			FragmentTransaction.TRANSIT_FRAGMENT_OPEN ->
				if (enter) Triple(View.TRANSLATION_X, width, 0f)
				else Triple(View.TRANSLATION_X, 0f, -width / 4)
			FragmentTransaction.TRANSIT_FRAGMENT_CLOSE ->
				if (enter) Triple(View.TRANSLATION_X, -width / 4, 0f)
				else Triple(View.TRANSLATION_X, 0f, width)
			FragmentTransaction.TRANSIT_FRAGMENT_FADE ->
				if (enter) Triple(View.ALPHA, 0f, 1f) else Triple(View.ALPHA, 1f, 0f)
			else -> return null
		}
		return AnimatorSet().apply {
			play(ObjectAnimator.ofFloat(requireView(), property, from, to))
			duration = 350
			interpolator = PathInterpolator(0.2f, 0f, 0f, 1f)
		}
	}
}
