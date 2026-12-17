package dev.sveltynx.dialogs

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.appcompat.widget.PopupMenu
import androidx.core.graphics.PathParser
import androidx.core.view.doOnLayout
import dev.sveltynx.Options

/** Android puts a menu next to a view, and Lynx draws many elements without one. So it gets one here. */
internal suspend fun DialogsModule.menu(frame: Rect, items: List<Options>): Int? = ask { answer ->
	val context = themed
	val anchor = View(context).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }
	val page = activity.findViewById<ViewGroup>(android.R.id.content)
	page.addView(anchor, FrameLayout.LayoutParams(frame.width(), frame.height(), Gravity.TOP or Gravity.LEFT).apply {
		leftMargin = frame.left
		topMargin = frame.top
	})
	val popup = PopupMenu(context, anchor)
	popup.setForceShowIcon(true)
	for ((index, item) in items.withIndex()) {
		val isDestructive = item.stringOrNull("style") == "destructive"
		val text = SpannableString(item.string("text"))
		if (isDestructive) text.setSpan(ForegroundColorSpan(context.destructive), 0, text.length, 0)
		popup.menu.add(0, index, index, text).apply {
			isEnabled = item.booleanOrNull("disabled") != true
			item.booleanOrNull("checked")?.let {
				isCheckable = true
				isChecked = it
			}
			item.stringOrNull("icon")?.let {
				val color = if (isDestructive) context.destructive
				else context.color(com.google.android.material.R.attr.colorOnSurfaceVariant)
				icon = LineIcon(it, color, context.dp(24)).apply { if (!isEnabled) alpha = 97 }
			}
		}
	}
	popup.setOnMenuItemClickListener {
		answer(it.itemId)
		true
	}
	popup.setOnDismissListener { answer(null) }
	var isOpen = true
	// A menu does not move with what it belongs to, so it closes.
	val stop = onTurn { answer(null) }
	anchor.doOnLayout { if (isOpen) popup.show() }
	({
		isOpen = false
		stop()
		popup.dismiss()
		page.removeView(anchor)
	})
}

/** What `Icon` of `@sveltynx/kit` draws. */
private class LineIcon(data: String, color: Int, private val size: Int) : Drawable() {
	private val path = PathParser.createPathFromPathData(data)
	private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		this.color = color
		style = Paint.Style.STROKE
		strokeWidth = 2f
		strokeCap = Paint.Cap.ROUND
		strokeJoin = Paint.Join.ROUND
	}

	override fun draw(canvas: Canvas) {
		canvas.save()
		canvas.translate(bounds.left.toFloat(), bounds.top.toFloat())
		canvas.scale(bounds.width() / 24f, bounds.height() / 24f)
		canvas.drawPath(path, paint)
		canvas.restore()
	}

	override fun getIntrinsicWidth() = size

	override fun getIntrinsicHeight() = size

	override fun setAlpha(alpha: Int) {
		paint.alpha = alpha
	}

	override fun setColorFilter(filter: ColorFilter?) {
		paint.colorFilter = filter
	}

	@Deprecated("Android does not ask any more")
	override fun getOpacity() = PixelFormat.TRANSLUCENT
}
