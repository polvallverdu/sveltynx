package dev.sveltynx

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import androidx.core.graphics.PathParser
import com.lynx.react.bridge.Dynamic
import com.lynx.react.bridge.ReadableType
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.view.AndroidView

/**
 * `<Icon>`, a line icon on a 24 by 24 grid, and `<Shape>`, a path on a grid of its own that stretches to
 * its box. Lynx's own `<svg>` has no library for x86_64 emulators.
 */
class Icon(context: LynxContext) : LynxUI<Icon.Lines>(context) {
	class Lines(context: Context) : AndroidView(context) {
		var path: Path? = null
			set(value) { field = value; fit() }
		var gridWidth = GRID
			set(value) { field = value; fit() }
		var gridHeight = GRID
			set(value) { field = value; fit() }
		/** In pixels. Without one the line is 2 on the grid, whatever the size. */
		var line: Float? = null
			set(value) { field = value; fit() }
		val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
			style = Paint.Style.STROKE
			strokeCap = Paint.Cap.ROUND
			strokeJoin = Paint.Join.ROUND
		}
		private val fitted = Path()

		/** The path stretches, and its line does not, so a wide chart has a line as thick everywhere. */
		private fun fit() {
			fitted.reset()
			val scale = Matrix().apply { setScale(width / gridWidth, height / gridHeight) }
			path?.transform(scale, fitted)
			paint.strokeWidth = line ?: (2 * width / gridWidth)
			invalidate()
		}

		override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
			super.onSizeChanged(width, height, oldWidth, oldHeight)
			fit()
		}

		override fun onDraw(canvas: Canvas) {
			super.onDraw(canvas)
			canvas.drawPath(fitted, paint)
		}
	}

	override fun createView(context: Context) = Lines(context).apply { setWillNotDraw(false) }

	@LynxProp(name = "path")
	fun setPath(data: String?) {
		mView.path = data?.let { PathParser.createPathFromPathData(it) }
	}

	@LynxProp(name = "color")
	fun setColor(color: Dynamic?) {
		mView.paint.color = colorOf(color)
		mView.invalidate()
	}

	@LynxProp(name = "grid-width")
	fun setGridWidth(width: Double) { mView.gridWidth = if (width > 0) width.toFloat() else GRID }

	@LynxProp(name = "grid-height")
	fun setGridHeight(height: Double) { mView.gridHeight = if (height > 0) height.toFloat() else GRID }

	/** The line's width in points. 0 is an icon's. */
	@LynxProp(name = "line")
	fun setLine(width: Double) {
		mView.line = if (width > 0) (width * mView.resources.displayMetrics.density).toFloat() else null
	}

	@LynxProp(name = "filled")
	fun setFilled(filled: Boolean) {
		mView.paint.style = if (filled) Paint.Style.FILL else Paint.Style.STROKE
		mView.invalidate()
	}

	private companion object {
		const val GRID = 24f
	}
}

/** The CSS `color` of an element. */
internal fun colorOf(color: Dynamic?): Int = when (color?.type) {
	ReadableType.Int, ReadableType.Long, ReadableType.Number -> color.asDouble().toLong().toInt()
	ReadableType.String -> Color.parseColor(color.asString())
	else -> Color.BLACK
}
