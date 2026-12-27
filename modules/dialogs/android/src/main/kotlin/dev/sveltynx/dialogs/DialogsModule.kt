package dev.sveltynx.dialogs

import android.content.Context
import android.content.DialogInterface
import android.content.res.Configuration
import android.util.AttributeSet
import android.view.LayoutInflater
import android.view.View
import androidx.appcompat.view.ContextThemeWrapper
import androidx.core.graphics.ColorUtils
import androidx.core.util.Consumer
import com.google.android.material.color.MaterialColors
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.theme.MaterialComponentsViewInflater
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.isTV
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine

/** Material's dialogs, in the app's own colors. Each call waits for the user, and cancel is null. */
class DialogsModule : Module() {
	private val open = mutableSetOf<() -> Unit>()

	/** Follows the app's dark mode, and not only the phone's. */
	internal val themed: Context
		get() = ContextThemeWrapper(activity, if (isDark) R.style.Sveltynx_Dark else R.style.Sveltynx_Light)

	init {
		asyncFunction("alert", Dispatchers.Main) { args ->
			alert(args.string(0), args.stringOrNull(1), args.list(2).map(::Button))
		}
		asyncFunction("actionSheet", Dispatchers.Main) { args ->
			actionSheet(args.list(0).map(::Button), args.options(1))
		}
		asyncFunction("menu", Dispatchers.Main) { args ->
			val frame = frameOf(args.int(0)) ?: throw ModuleError("ERR_ELEMENT_GONE", "The menu's element is not on the page")
			menu(frame, args.list(1).map { it })
		}
		asyncFunction("pick", Dispatchers.Main) { args -> pick(args.options(0)) }
		function("dismiss") { dismiss() }
	}

	/**
	 * Waits for the user. [show] opens something, and gives what closes it. The first answer counts, so
	 * closing without one can always answer null.
	 */
	internal suspend fun <Answer> ask(show: (answer: (Answer?) -> Unit) -> () -> Unit): Answer? {
		if (activity.layoutInflater.factory2 == null) activity.layoutInflater.factory2 = MaterialViews
		var close: (() -> Unit)? = null
		try {
			return suspendCancellableCoroutine { waiting ->
				close = show { if (waiting.isActive) waiting.resume(it) }.also(open::add)
			}
		} finally {
			close?.let {
				open -= it
				it()
			}
		}
	}

	/** Calls [then] when the phone is turned. Gives what stops that. */
	internal fun onTurn(then: () -> Unit): () -> Unit {
		var before = activity.resources.configuration.orientation
		val listener = Consumer<Configuration> {
			if (it.orientation != before) then()
			before = it.orientation
		}
		activity.addOnConfigurationChangedListener(listener)
		return { activity.removeOnConfigurationChangedListener(listener) }
	}

	private fun dismiss() = open.toList().forEach { it() }

	/** The page is gone, and nobody waits any more. */
	override fun onDestroy() = dismiss()

	private suspend fun alert(title: String, message: String?, buttons: List<Button>): Int? = ask { answer ->
		val places = listOf(
			DialogInterface.BUTTON_POSITIVE, DialogInterface.BUTTON_NEGATIVE, DialogInterface.BUTTON_NEUTRAL,
		).take(buttons.size).reversed()
		val builder = MaterialAlertDialogBuilder(themed).setTitle(title).setMessage(message)
			.setCancelable(buttons.size == 1 || buttons.any { it.isCancel })
			.setOnDismissListener { answer(null) }
		for ((index, button) in buttons.withIndex()) {
			val choose = DialogInterface.OnClickListener { _, _ -> answer(index) }
			when (places[index]) {
				DialogInterface.BUTTON_POSITIVE -> builder.setPositiveButton(button.text, choose)
				DialogInterface.BUTTON_NEGATIVE -> builder.setNegativeButton(button.text, choose)
				else -> builder.setNeutralButton(button.text, choose)
			}
		}
		val dialog = builder.show()
		for ((index, button) in buttons.withIndex()) {
			val color = if (button.isDestructive) dialog.context.destructive else dialog.context.action
			dialog.getButton(places[index]).setTextColor(color)
		}
		// A remote starts on the main button, and not on the words.
		if (dialog.context.isTV) dialog.getButton(places.last()).requestFocus()
		dialog::dismiss
	}

	/** A button of an alert, or a line of an action sheet. */
	internal inner class Button(options: Options) {
		private val style = options.stringOrNull("style")
		val isCancel = style == "cancel"
		val isDestructive = style == "destructive"
		val text: String = options.stringOrNull("text")
			?: activity.getString(if (isCancel) android.R.string.cancel else android.R.string.ok)
	}
}

/**
 * Material's layouts say `Button` and mean its own. Only an `AppCompatActivity` reads them that way,
 * which the app's is not. Layouts with another theme are left alone.
 */
private object MaterialViews : LayoutInflater.Factory2 {
	private val views = MaterialComponentsViewInflater()

	override fun onCreateView(parent: View?, name: String, context: Context, attributes: AttributeSet): View? {
		val isMaterial = context.obtainStyledAttributes(intArrayOf(com.google.android.material.R.attr.isMaterial3Theme)).run {
			getBoolean(0, false).also { recycle() }
		}
		return if (isMaterial) views.createView(parent, name, context, attributes, false, false, true, false) else null
	}

	override fun onCreateView(name: String, context: Context, attributes: AttributeSet) = onCreateView(null, name, context, attributes)
}

internal fun <Item> Args.map(read: (Options) -> Item): List<Item> = (0 until size).map { read(options(it)) }

internal fun Context.color(attribute: Int) = MaterialColors.getColor(this, attribute, "Sveltynx")

/** The app's color, or the one of the text if that is lost on the dialog, as yellow is on white. */
private val Context.action: Int
	get() {
		val primary = color(androidx.appcompat.R.attr.colorPrimary)
		val isReadable = ColorUtils.calculateContrast(primary, color(com.google.android.material.R.attr.colorSurface)) >= 3
		return if (isReadable) primary else color(com.google.android.material.R.attr.colorOnSurface)
	}

internal val Context.destructive get() = color(androidx.appcompat.R.attr.colorError)

internal fun Context.dp(size: Int) = (size * resources.displayMetrics.density).toInt()
