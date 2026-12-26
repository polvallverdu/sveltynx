package dev.sveltynx

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PointF
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.Shader
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.UIGroup
import com.lynx.tasm.behavior.ui.view.AndroidView
import java.lang.reflect.Method
import kotlin.math.ceil

/**
 * A view that blurs what is behind it, as `backdrop-filter` does on the web: Lynx has none. Its
 * background color is the tint over the blur, and it has the corners of its border radius.
 * Before Android 12 there is no blur to ask for, and only the tint shows.
 *
 * With a `lens` it is glass: see [Lens]. Before Android 13 that is only a line around it.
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

	/** How wide the edge is that bends what is behind, in the pixels of CSS. */
	@LynxProp(name = "lens", defaultFloat = 0f)
	fun setLens(value: Float) {
		(mView as BlurView).depth = value * mView.resources.displayMetrics.density
	}

	/** Where on the page a finger lights it up, as `x y` in the pixels of CSS. Nothing when there is none. */
	@LynxProp(name = "touch")
	fun setTouch(value: String?) {
		val density = mView.resources.displayMetrics.density
		val at = value?.split(' ')?.mapNotNull { it.toFloatOrNull() }.orEmpty()
		if (at.size < 2) return (mView as BlurView).touch(null)
		val (page, here) = IntArray(2) to IntArray(2)
		lynxContext.uiBody.view.getLocationInWindow(page)
		mView.getLocationInWindow(here)
		(mView as BlurView).touch(PointF(at[0] * density + page[0] - here[0], at[1] * density + page[1] - here[1]))
	}

	/** What goes under the tint where the phone cannot blur, as `#aarrggbb`, so that text stays readable. */
	@LynxProp(name = "fallback")
	fun setFallback(value: String?) {
		(mView as BlurView).fallback = runCatching { Color.parseColor(value) }.getOrDefault(Color.TRANSPARENT)
	}
}

/** For when what is behind changes in another way than by a new frame. */
internal fun View.refreshGlass() {
	if (this is BlurView) refresh()
	if (this is ViewGroup) for (index in 0 until childCount) getChildAt(index).refreshGlass()
}

private class BlurView(context: Context, private val corners: () -> FloatArray?) : AndroidView(context) {
	var radius = 20f * resources.displayMetrics.density
		set(value) {
			field = value
			invalidate()
		}

	var depth = 0f
		set(value) {
			field = value
			invalidate()
		}
	var fallback = Color.TRANSPARENT
		set(value) {
			field = value
			invalidate()
		}

	private val lens = if (Build.VERSION.SDK_INT >= 33) Lens() else null
	private val light = Paint(Paint.ANTI_ALIAS_FLAG)
	private val finger = PointF()
	private var lit = 0f
	private var lighting: ValueAnimator? = null

	private val node = if (Build.VERSION.SDK_INT >= 31) RenderNode("sveltynx-blur") else null
	private val shape = Path()

	/** How many times smaller than this view its picture of what is behind is. */
	private var smaller = 1f
	private val here = Matrix()
	private val there = Matrix()

	// What is behind may have changed in any frame that is drawn, and nothing tells which.
	private val onFrame = ViewTreeObserver.OnPreDrawListener {
		refresh()
		true
	}

	fun refresh() {
		if (Build.VERSION.SDK_INT >= 31 && width > 0 && height > 0 && (isShown || drawer() != null)) record()
	}

	/** The pinned element that it is in, when a screen draws that. */
	private fun drawer() = generateSequence(this as View?) { it.parent as? View }
		.firstNotNullOfOrNull { view -> Pinned.of(view)?.takeIf { it.drawer != null } }

	override fun onAttachedToWindow() {
		super.onAttachedToWindow()
		viewTreeObserver.addOnPreDrawListener(onFrame)
	}

	override fun onDetachedFromWindow() {
		viewTreeObserver.removeOnPreDrawListener(onFrame)
		if (Build.VERSION.SDK_INT >= 31) node?.discardDisplayList()
		super.onDetachedFromWindow()
	}

	/** The light comes at once, and goes slowly. */
	fun touch(at: PointF?) {
		at?.let(finger::set)
		lighting?.cancel()
		lighting = ValueAnimator.ofFloat(lit, if (at == null) 0f else 1f).apply {
			duration = if (at == null) 420 else 120
			addUpdateListener {
				lit = it.animatedValue as Float
				invalidate()
			}
			start()
		}
	}

	/** One radius for all corners, which is what glass has. */
	private fun corner() = (corners()?.firstOrNull() ?: 0f).coerceAtMost(minOf(width, height) / 2f)

	/** An edge cannot be wider than half of the glass. */
	private fun edge() = depth.coerceAtMost(minOf(width, height) / 2f)

	/**
	 * Notes what is behind this view: of each view that it is in, the background and the children that
	 * are drawn before the one with this view. The graphics chip draws those a second time from what it
	 * has of them already, so none of them runs its own drawing again. The whole window cannot be drawn
	 * that way, as this view is in it.
	 */
	@RequiresApi(31)
	private fun record() {
		val node = node ?: return
		val isFirst = !node.hasDisplayList()
		// A blur hides that what is behind is drawn smaller, and that is a lot less to draw.
		val blurred = radius / resources.displayMetrics.density
		smaller = if (blurred < 3) 1f else if (blurred < 12) 2f else 4f
		node.setPosition(0, 0, ceil(width / smaller).toInt(), ceil(height / smaller).toInt())
		val spread = radius / smaller
		val blur = if (radius > 0) RenderEffect.createBlurEffect(spread, spread, Shader.TileMode.CLAMP) else null
		node.setRenderEffect(
			if (Build.VERSION.SDK_INT >= 33 && lens != null && depth > 0) {
				lens.effect(width / smaller, height / smaller, corner() / smaller, edge() / smaller, blur)
			} else {
				blur
			},
		)
		here.reset()
		transformMatrixToGlobal(here)
		drawer()?.let { pinned ->
			// Where the screen draws it: as far from the frame's corner as when that stands still.
			val frame = pinned.drawer ?: return@let
			val place = pinned.placeOf(pinned.ui.view, frame) ?: return@let
			there.reset()
			pinned.ui.view.transformMatrixToGlobal(there)
			if (!there.invert(there)) return@let
			here.postConcat(there)
			here.postTranslate(place.left, place.top)
			there.reset()
			frame.transformMatrixToGlobal(there)
			here.postConcat(there)
		}
		val canvas = node.beginRecording()
		try {
			// Without an inverse it is scaled to nothing, and there is nothing to see.
			canvas.scale(1 / smaller, 1 / smaller)
			if (here.invert(here)) behind(canvas, this)
		} finally {
			node.endRecording()
		}
		if (isFirst) invalidate()
	}

	@RequiresApi(31)
	private fun behind(canvas: Canvas, view: View) {
		val parent = Pinned.of(view)?.drawer ?: view.parent as? ViewGroup ?: return
		behind(canvas, parent)
		there.reset()
		parent.transformMatrixToGlobal(there)
		there.postConcat(here)
		val count = canvas.save()
		canvas.concat(there)
		parent.background?.draw(canvas)
		canvas.translate(-parent.scrollX.toFloat(), -parent.scrollY.toFloat())
		for (index in parent.drawingOrder()) {
			val child = parent.getChildAt(index) ?: continue
			if (child === view) break
			if (child.visibility == VISIBLE) drawChild.invoke(parent, canvas, child, parent.drawingTime)
		}
		canvas.restoreToCount(count)
	}

	/**
	 * Lynx sorts children by `z-index` when it draws them, so right after one came or went its order is
	 * of another number of them. Then it is the order they are in, for all glass of this frame alike: if
	 * two pieces each took the other for what is behind, they would draw each other without end.
	 */
	@RequiresApi(31)
	private fun ViewGroup.drawingOrder(): List<Int> {
		val all = 0 until childCount
		return try {
			all.map(::getChildDrawingOrder).takeIf { it.toSet() == all.toSet() }
		} catch (_: IndexOutOfBoundsException) {
			null
		} ?: all.toList()
	}

	override fun draw(canvas: Canvas) {
		val node = node
		if (Build.VERSION.SDK_INT >= 31 && node != null && node.hasDisplayList() && canvas.isHardwareAccelerated) {
			val radii = corners()
			val count = canvas.save()
			if (radii != null && radii.size >= 8) {
				shape.rewind()
				shape.addRoundRect(RectF(0f, 0f, width.toFloat(), height.toFloat()), radii.copyOf(8), Path.Direction.CW)
				canvas.clipPath(shape)
			} else {
				canvas.clipRect(0, 0, width, height)
			}
			canvas.scale(smaller, smaller)
			canvas.drawRenderNode(node)
			canvas.restoreToCount(count)
		} else if (Color.alpha(fallback) > 0) {
			light.shader = null
			light.style = Paint.Style.FILL
			light.color = fallback
			corner().let { canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), it, it, light) }
		}
		super.draw(canvas)
	}

	/** The light is over the tint, which is the background, and under the children. */
	override fun dispatchDraw(canvas: Canvas) {
		if (depth > 0 && width > 0 && height > 0 && canvas.isHardwareAccelerated) {
			val corner = corner()
			if (Build.VERSION.SDK_INT >= 33 && lens != null) {
				light.style = Paint.Style.FILL
				light.color = Color.WHITE
				light.shader = lens.light(
					width.toFloat(), height.toFloat(), corner, edge(), resources.displayMetrics.density, finger.x, finger.y, lit,
				)
				canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), corner, corner, light)
			} else {
				val line = resources.displayMetrics.density
				light.style = Paint.Style.STROKE
				light.strokeWidth = line
				light.color = Color.argb(90, 255, 255, 255)
				canvas.drawRoundRect(line / 2, line / 2, width - line / 2, height - line / 2, corner, corner, light)
			}
		}
		super.dispatchDraw(canvas)
	}

	private companion object {
		/** Part of Android's API, for a parent itself: it draws a child where it is, with its opacity. */
		val drawChild: Method = ViewGroup::class.java
			.getDeclaredMethod("drawChild", Canvas::class.java, View::class.java, Long::class.javaPrimitiveType)
			.apply { isAccessible = true }
	}
}
