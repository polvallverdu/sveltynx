package dev.sveltynx

import android.view.View
import android.view.ViewGroup
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsAnimationCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.children
import androidx.core.view.updatePadding
import com.lynx.tasm.LynxView
import com.lynx.tasm.behavior.ui.scroll.AndroidScrollView
import kotlin.math.max

/** The `id` that `TabHost.svelte` gives the tabs at the bottom. */
private const val TAB_BAR = "sveltynx-tab-bar"

/**
 * Keeps the end of the page above the keyboard, on every frame while the keyboard moves, as Compose's
 * `imePadding` does. Lynx lays the page out for each: what is at its end stays on top of the keyboard,
 * and what is at its start stays where it is.
 *
 * The tabs go away while the keyboard is open. Until it is, they stay under it, so nobody sees them go.
 */
internal class Keyboard(
	private val root: ViewGroup,
	private val page: () -> LynxView?,
	private val changed: () -> Unit,
) {
	/** Whether the page takes the keyboard as open. */
	var isOpen = false
		private set

	/** Pixels at the end of the page that the phone's own bar covers. */
	var bottom = 0
		private set

	private var bars = 0
	private var target = 0
	private var isMoving = false
	/** What the tabs give back to the page when they go away. */
	private var tabs = 0
	private var atEnd = emptyList<AndroidScrollView>()
	private val keepAtEnd = View.OnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
		(view as AndroidScrollView).run { scrollBy(0, leftToScroll) }
	}

	init {
		// Before Android 11 the library makes the movement itself. Without animations none of this is called.
		ViewCompat.setWindowInsetsAnimationCallback(root, object :
			WindowInsetsAnimationCompat.Callback(DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
			override fun onPrepare(animation: WindowInsetsAnimationCompat) {
				if (!animation.isKeyboard) return
				isMoving = true
				letGo()
				atEnd = root.scrollsAtEnd().onEach { it.addOnLayoutChangeListener(keepAtEnd) }
			}

			override fun onProgress(
				insets: WindowInsetsCompat,
				running: List<WindowInsetsAnimationCompat>,
			): WindowInsetsCompat {
				if (isMoving && running.any { it.isKeyboard }) fit(insets.keyboard, isOpen = false)
				return insets
			}

			override fun onEnd(animation: WindowInsetsAnimationCompat) {
				if (!animation.isKeyboard) return
				isMoving = false
				rest()
				root.post(::letGo)
			}
		})
	}

	/** Android says where the keyboard ends up before it moves. */
	fun apply(insets: WindowInsetsCompat, bars: Int) {
		this.bars = bars
		target = insets.keyboard
		if (!isMoving) rest()
	}

	private fun letGo() {
		atEnd.forEach { it.removeOnLayoutChangeListener(keepAtEnd) }
		atEnd = emptyList()
	}

	private fun rest() = fit(target, isOpen = target > 0)

	private fun fit(height: Int, isOpen: Boolean) {
		val under = if (isOpen) 0 else tabsUnderKeyboard()
		// The keyboard comes up over the phone's bar, which the page leaves room for until then.
		val bottom = if (under > 0) bars else max(0, bars - height)
		if (isOpen != this.isOpen || bottom != this.bottom) {
			this.isOpen = isOpen
			this.bottom = bottom
			changed()
		}
		root.updatePadding(bottom = max(0, height - under))
	}

	/** A field in a sheet is over the tabs, and the sheet's end is the end of the page. */
	private fun tabsUnderKeyboard(): Int {
		var around = root.findFocus()?.parent
		while (around != null && around !is ScreenFrame) around = around.parent
		if (around == null) return 0
		// In a wide window the tabs are at the side, without this name.
		val bar = page()?.lynxContext?.lynxUIOwner?.findLynxUIByIdSelector(TAB_BAR) ?: return 0
		if (bar.height > 0) tabs = bar.height
		return tabs
	}
}

private val WindowInsetsAnimationCompat.isKeyboard get() = typeMask and WindowInsetsCompat.Type.ime() != 0
private val WindowInsetsCompat.keyboard get() = getInsets(WindowInsetsCompat.Type.ime()).bottom

/** Pixels below what is in sight. */
private val AndroidScrollView.leftToScroll get() = max(0, contentHeight - height - scrollY)

/** What the user scrolled to its end, such as a chat. It stays there as the page gets shorter. */
private fun View.scrollsAtEnd(): List<AndroidScrollView> = when {
	!isShown -> emptyList()
	this is AndroidScrollView -> if (scrollY > 0 && leftToScroll <= 2) listOf(this) else emptyList()
	this is ViewGroup -> children.flatMap { it.scrollsAtEnd() }.toList()
	else -> emptyList()
}
