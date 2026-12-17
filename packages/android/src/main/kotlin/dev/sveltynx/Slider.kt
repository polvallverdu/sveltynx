package dev.sveltynx

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.ColorDrawable
import android.view.View
import android.widget.SeekBar
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.lynx.react.bridge.Dynamic
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.event.LynxDetailEvent

/**
 * Android's own slider, so the finger, the keyboard and a screen reader all move it as they do in other
 * apps. It only knows steps, from 0 to [setSteps]. `slider.ts` makes them the app's values.
 *
 * The line is in the element's `background-color`, and what is chosen in its `color`.
 */
class Slider(context: LynxContext) : LynxUI<Slider.Bar>(context), SeekBar.OnSeekBarChangeListener {
	/** What `aria-valuetext` says. Without it Android says how many percent it is. */
	private var valueText: String? = null
	private var isHeld = false

	override fun createView(context: Context) = Bar(context).also { it.setOnSeekBarChangeListener(this) }

	@LynxProp(name = "steps", defaultInt = 100)
	fun setSteps(steps: Int) {
		mView.max = steps
	}

	@LynxProp(name = "step", defaultInt = 0)
	fun setStep(step: Int) {
		// While the finger is on it, it knows better.
		if (!isHeld && mView.progress != step) mView.progress = step
	}

	@LynxProp(name = "is-disabled", defaultBoolean = false)
	fun setIsDisabled(disabled: Boolean) {
		mView.isEnabled = !disabled
	}

	@LynxProp(name = "value-text")
	fun setValueText(text: String?) {
		valueText = text
	}

	@LynxProp(name = "color")
	fun setColor(color: Dynamic?) {
		mView.fill = colorOf(color)
	}

	/** Lynx would paint the whole box. */
	override fun setBackgroundColor(color: Int) {
		mView.line = color
	}

	override fun onProgressChanged(bar: SeekBar, step: Int, fromUser: Boolean) {
		// Without a finger it is a key or a screen reader, which moves it once.
		if (fromUser) tell("moved", step)
		if (fromUser && !isHeld) tell("settled", step)
	}

	override fun onStartTrackingTouch(bar: SeekBar) {
		isHeld = true
		recognizeGesturere()
	}

	override fun onStopTrackingTouch(bar: SeekBar) {
		isHeld = false
		tell("settled", bar.progress)
	}

	private fun tell(event: String, step: Int) =
		lynxContext.eventEmitter.sendCustomEvent(LynxDetailEvent(sign, event, hashMapOf<String, Any>("step" to step)))

	internal inner class Delegate : AccessibilityDelegateCompat() {
		override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
			super.onInitializeAccessibilityNodeInfo(host, info)
			info.contentDescription = accessibilityLabel?.ifEmpty { null }
			valueText?.let { info.stateDescription = it }
		}
	}

	/** Draws itself, as Android's own look follows the theme of the phone and not the app's colors. */
	class Bar(context: Context) : SeekBar(context) {
		private val density = resources.displayMetrics.density
		private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
		var fill = Color.BLACK
			set(value) {
				field = value
				invalidate()
			}
		var line = Color.LTGRAY
			set(value) {
				field = value
				invalidate()
			}

		/** A drag from here is the slider's, and not a drawer's or a pager's around it. */
		override fun onTouchEvent(event: android.view.MotionEvent): Boolean {
			if (event.actionMasked == android.view.MotionEvent.ACTION_DOWN && isEnabled) {
				parent?.requestDisallowInterceptTouchEvent(true)
			}
			return super.onTouchEvent(event)
		}

		init {
			background = null
			splitTrack = false
			progressDrawable = ColorDrawable(Color.TRANSPARENT)
			// It has to be there for Android to find where a finger is.
			thumb = object : ColorDrawable(Color.TRANSPARENT) {
				override fun getIntrinsicWidth() = (2 * RADIUS * density).toInt()
				override fun getIntrinsicHeight() = intrinsicWidth
			}
			thumbOffset = 0
			val side = (EDGE * density).toInt()
			setPadding(side, 0, side, 0)
		}

		override fun onDraw(canvas: Canvas) {
			val middle = height / 2f
			val radius = RADIUS * density
			val (start, end) = paddingLeft + radius to width - paddingRight - radius
			val part = if (max == 0) 0f else progress / max.toFloat()
			val isMirrored = layoutDirection == LAYOUT_DIRECTION_RTL
			val at = start + (end - start) * (if (isMirrored) 1 - part else part)
			paint.strokeWidth = LINE * density
			paint.strokeCap = Paint.Cap.ROUND
			paint.color = line
			canvas.drawLine(start, middle, end, middle, paint)
			paint.color = fill
			canvas.drawLine(if (isMirrored) end else start, middle, at, middle, paint)
			if (isPressed || isFocused) {
				paint.alpha = paint.alpha / 5
				canvas.drawCircle(at, middle, (RADIUS + EDGE) * density, paint)
				paint.color = fill
			}
			canvas.drawCircle(at, middle, radius, paint)
		}

		/** So the menu of `Drawer`, which looks for this, leaves the drag to it. */
		override fun canScrollHorizontally(direction: Int) = isEnabled
	}

	private companion object {
		const val RADIUS = 10f
		const val EDGE = 8f
		const val LINE = 4f
	}
}
