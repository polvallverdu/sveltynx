package dev.sveltynx

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import androidx.core.graphics.PathParser
import com.lynx.react.bridge.Dynamic
import com.lynx.react.bridge.ReadableType
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.view.AndroidView

/** A line icon on a 24 by 24 grid. Lynx's own `<svg>` has no library for x86_64 emulators. */
class Icon(context: LynxContext) : LynxUI<Icon.Lines>(context) {
	class Lines(context: Context) : AndroidView(context) {
		var path: Path? = null
		val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
			style = Paint.Style.STROKE
			strokeWidth = 2f
			strokeCap = Paint.Cap.ROUND
			strokeJoin = Paint.Join.ROUND
		}

		override fun onDraw(canvas: Canvas) {
			super.onDraw(canvas)
			val path = path ?: return
			canvas.save()
			canvas.scale(width / GRID, height / GRID)
			canvas.drawPath(path, paint)
			canvas.restore()
		}
	}

	override fun createView(context: Context) = Lines(context).apply { setWillNotDraw(false) }

	@LynxProp(name = "path")
	fun setPath(data: String?) {
		mView.path = data?.let { PathParser.createPathFromPathData(it) }
		mView.invalidate()
	}

	@LynxProp(name = "color")
	fun setColor(color: Dynamic?) {
		mView.paint.color = colorOf(color)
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
