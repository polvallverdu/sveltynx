package dev.sveltynx.echo

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.view.View
import androidx.core.graphics.createBitmap
import androidx.core.graphics.get
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import dev.sveltynx.Element
import dev.sveltynx.ModuleError

/** A box in one color. The app's checks of elements from modules use it. */
class BoxElement(context: LynxContext) : Element<View>(context) {
	override fun createView(context: Context) = View(context)

	@LynxProp(name = "fill")
	fun setFill(color: String?) = view.setBackgroundColor(color?.let(Color::parseColor) ?: Color.TRANSPARENT)

	fun paint(color: String) {
		try {
			setFill(color)
		} catch (error: IllegalArgumentException) {
			throw ModuleError("ERR_COLOR", "$color is not a color", error)
		}
		send("painted", mapOf("color" to color))
	}

	/** The color that is drawn in its middle. */
	fun look(): String {
		val picture = createBitmap(view.width, view.height)
		view.draw(Canvas(picture))
		return "#%06x".format(picture[view.width / 2, view.height / 2] and 0xffffff)
	}
}
