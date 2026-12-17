package dev.sveltynx.dialogs

import android.content.Context
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.core.widget.NestedScrollView
import androidx.core.widget.TextViewCompat
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import dev.sveltynx.Options

/** The lines of text come from the bottom. Android has no action sheet, and apps use this for one. */
internal suspend fun DialogsModule.actionSheet(buttons: List<DialogsModule.Button>, options: Options): Int? = ask { answer ->
	val dialog = BottomSheetDialog(themed)
	val context = dialog.context
	val lines = LinearLayout(context).apply {
		orientation = LinearLayout.VERTICAL
		setPadding(0, context.dp(16), 0, context.dp(8))
	}
	options.stringOrNull("title")?.let {
		dialog.setTitle(it)
		lines.addView(context.line(it, com.google.android.material.R.attr.textAppearanceTitleMedium).apply {
			ViewCompat.setAccessibilityHeading(this, true)
		})
	}
	options.stringOrNull("message")?.let {
		lines.addView(context.line(it, com.google.android.material.R.attr.textAppearanceBodyMedium).apply {
			setTextColor(context.color(com.google.android.material.R.attr.colorOnSurfaceVariant))
		})
	}
	for ((index, button) in buttons.withIndex()) {
		lines.addView(context.line(button.text, com.google.android.material.R.attr.textAppearanceBodyLarge).apply {
			minHeight = context.dp(56)
			setBackgroundResource(context.resource(androidx.appcompat.R.attr.selectableItemBackground))
			if (button.isDestructive) setTextColor(context.destructive)
			if (button.isCancel) setTextColor(context.color(com.google.android.material.R.attr.colorOnSurfaceVariant))
			ViewCompat.setAccessibilityDelegate(this, ButtonDelegate)
			setOnClickListener {
				answer(index)
				dialog.dismiss()
			}
		})
	}
	dialog.setContentView(NestedScrollView(context).apply { addView(lines) })
	dialog.behavior.apply {
		// A turned phone has little height, and would only show the first lines.
		state = BottomSheetBehavior.STATE_EXPANDED
		skipCollapsed = true
	}
	dialog.setOnDismissListener { answer(null) }
	dialog.show()
	dialog::dismiss
}

private fun Context.line(text: String, appearance: Int) = TextView(this).also {
	it.text = text
	it.gravity = Gravity.CENTER_VERTICAL
	it.setPadding(dp(24), dp(8), dp(24), dp(8))
	TextViewCompat.setTextAppearance(it, resource(appearance))
}

private fun Context.resource(attribute: Int): Int {
	val values = obtainStyledAttributes(intArrayOf(attribute))
	return values.getResourceId(0, 0).also { values.recycle() }
}

private object ButtonDelegate : AccessibilityDelegateCompat() {
	override fun onInitializeAccessibilityNodeInfo(host: android.view.View, info: AccessibilityNodeInfoCompat) {
		super.onInitializeAccessibilityNodeInfo(host, info)
		info.className = "android.widget.Button"
	}
}
