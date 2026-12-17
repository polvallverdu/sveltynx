package dev.sveltynx

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.Shader
import android.os.Build
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.UIGroup
import com.lynx.tasm.behavior.ui.view.AndroidView

/**
 * A view that blurs what is behind it, as `backdrop-filter` does on the web: Lynx has none. Its
 * background color is the tint over the blur, and it has the corners of its border radius.
 * Before Android 12 there is no blur to ask for, and only the tint shows.
 */
class Blur(context: LynxContext) : UIGroup<AndroidView>(context) {
	override fun createView(context: Context): AndroidView = BlurView(context) {
		val radius = lynxBackground?.borderRadius ?: return@BlurView null
		radius.updateSize(width.toFloat(), height.toFloat())
		if (radius.hasRoundedBorders()) radius.array else null
	}

	@LynxProp(name = "radius", defaultFloat = 20f)
	fun setRadius(value: Float) {
		(mView as BlurView).radius = value * mView.resources.displayMetrics.density
	}
}

private class BlurView(context: Context, private val corners: () -> FloatArray?) : AndroidView(context) {
	var radius = 20f * resources.displayMetrics.density
		set(value) {
			field = value
			invalidate()
		}

	private val node = if (Build.VERSION.SDK_INT >= 31) RenderNode("sveltynx-blur") else null
	private var copy: Bitmap? = null
	private var isCopying = false
	private var isOwnFrame = false
	private var cannotCopy = false
	private val place = IntArray(2)
	private val origin = IntArray(2)
	private val shape = Path()

	// What is behind may have changed in any frame that is drawn, and nothing tells which.
	private val onFrame = ViewTreeObserver.OnPreDrawListener {
		when {
			// The frame that shows the copy is no reason for another copy.
			isOwnFrame -> isOwnFrame = false
			Build.VERSION.SDK_INT >= 31 && !cannotCopy && isShown && width > 0 && height > 0 -> copy()
		}
		true
	}

	override fun onAttachedToWindow() {
		super.onAttachedToWindow()
		viewTreeObserver.addOnPreDrawListener(onFrame)
	}

	override fun onDetachedFromWindow() {
		viewTreeObserver.removeOnPreDrawListener(onFrame)
		copy?.recycle()
		copy = null
		super.onDetachedFromWindow()
	}

	/**
	 * Draws the window into a small picture, without this view. A picture and not the views
	 * themselves: they have this view in them, and the phone cannot draw a view inside itself.
	 */
	@RequiresApi(31)
	private fun copy() {
		val node = node ?: return
		val wide = (width / SMALLER).coerceAtLeast(1)
		val high = (height / SMALLER).coerceAtLeast(1)
		var picture = copy
		if (picture == null || picture.width != wide || picture.height != high) {
			picture?.recycle()
			picture = Bitmap.createBitmap(wide, high, Bitmap.Config.ARGB_8888)
			copy = picture
		}
		val root = rootView
		getLocationInWindow(place)
		root.getLocationInWindow(origin)
		val canvas = Canvas(picture)
		isCopying = true
		try {
			canvas.scale(wide / width.toFloat(), high / height.toFloat())
			canvas.translate((origin[0] - place[0]).toFloat(), (origin[1] - place[1]).toFloat())
			root.draw(canvas)
		} catch (_: RuntimeException) {
			// A picture that only the graphics chip has cannot be drawn this way. Then only the tint shows.
			cannotCopy = true
			copy = null
			return
		} finally {
			isCopying = false
		}
		node.setPosition(0, 0, width, height)
		node.setRenderEffect(
			if (radius > 0) RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP) else null,
		)
		val recording = node.beginRecording()
		recording.scale(width / wide.toFloat(), height / high.toFloat())
		recording.drawBitmap(picture, 0f, 0f, smooth)
		node.endRecording()
		isOwnFrame = true
		invalidate()
	}

	override fun draw(canvas: Canvas) {
		// This view is no part of what is behind it.
		if (isCopying) return
		val node = node
		if (Build.VERSION.SDK_INT >= 31 && node != null && copy != null && node.hasDisplayList() && canvas.isHardwareAccelerated) {
			val radii = corners()
			val count = canvas.save()
			if (radii != null && radii.size >= 8) {
				shape.rewind()
				shape.addRoundRect(RectF(0f, 0f, width.toFloat(), height.toFloat()), radii.copyOf(8), Path.Direction.CW)
				canvas.clipPath(shape)
			} else {
				canvas.clipRect(0, 0, width, height)
			}
			canvas.drawRenderNode(node)
			canvas.restoreToCount(count)
		}
		super.draw(canvas)
	}

	private companion object {
		/** The copy is this many times smaller, as a blur hides that and it is drawn in every frame. */
		const val SMALLER = 4
		val smooth = Paint(Paint.FILTER_BITMAP_FLAG)
	}
}
