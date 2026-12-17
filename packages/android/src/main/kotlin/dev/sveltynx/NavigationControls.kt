package dev.sveltynx

import android.content.Context
import android.content.res.ColorStateList
import android.widget.FrameLayout
import android.widget.SearchView
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.shape.MaterialShapeDrawable
import com.google.android.material.shape.ShapeAppearanceModel
import com.lynx.react.bridge.ReadableArray
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import org.json.JSONTokener

internal class NativeSearchBar(context: LynxContext) : MaterialControl<SearchView>(context) {
	override fun createView(context: Context) = SearchView(themed(context)).apply {
		isIconifiedByDefault = false
		isSubmitButtonEnabled = false
		isFocusableInTouchMode = true
		setOnQueryTextListener(object : SearchView.OnQueryTextListener {
			override fun onQueryTextChange(query: String): Boolean {
				tell("querychange", mapOf("value" to query))
				return true
			}

			override fun onQueryTextSubmit(query: String): Boolean {
				clearFocus()
				return true
			}
		})
	}

	@LynxProp(name = "query")
	fun setQuery(query: String?) {
		val value = query?.let { JSONTokener(it).nextValue() as? String }.orEmpty()
		if (mView.query.toString() != value) mView.setQuery(value, false)
	}

	@LynxProp(name = "placeholder")
	fun setPlaceholder(placeholder: String?) {
		mView.queryHint = placeholder
	}

	override fun paint() {
		val shape = ShapeAppearanceModel.builder().setAllCornerSizes(dp(28f)).build()
		mView.background = MaterialShapeDrawable(shape).apply {
			fillColor = ColorStateList.valueOf(palette.role("surfaceContainerHigh"))
		}
	}
}

internal class NativeNavigationBar(context: LynxContext) : MaterialControl<FrameLayout>(context) {
	private var active = ""
	private var paths = listOf<String>()

	private val bar get() = mView.getChildAt(0) as BottomNavigationView

	override fun createView(context: Context) = FrameLayout(context).apply {
		val navigation = BottomNavigationView(themed(context))
		addView(navigation, FrameLayout.LayoutParams(-1, -1))
		navigation.setOnItemSelectedListener { item ->
			val path = paths.getOrNull(item.itemId - 1) ?: return@setOnItemSelectedListener false
			if (path != active) tell("select", mapOf("href" to path))
			true
		}
	}

	@LynxProp(name = "items")
	fun setItems(items: ReadableArray?) {
		val rows = (0 until (items?.size() ?: 0)).mapNotNull { items?.getMap(it) }
		paths = rows.map { it.getString("href").orEmpty() }
		bar.menu.clear()
		rows.forEachIndexed { index, item ->
			val icon = when (item.getString("systemImage")) {
				"magnifyingglass" -> android.R.drawable.ic_menu_search
				"gearshape" -> android.R.drawable.ic_menu_preferences
				else -> android.R.drawable.ic_menu_agenda
			}
			bar.menu.add(0, index + 1, index, item.getString("label")).setIcon(icon)
		}
		selectActive()
	}

	@LynxProp(name = "active")
	fun setActive(path: String?) {
		active = path.orEmpty()
		selectActive()
	}

	private fun selectActive() {
		val index = paths.indexOf(active)
		if (index >= 0) bar.menu.findItem(index + 1)?.isChecked = true
	}

	override fun paint() {
		bar.setBackgroundColor(palette.role("surfaceContainer"))
		val ink = states(palette.role("onSecondaryContainer"), palette.role("onSurfaceVariant"))
		bar.itemIconTintList = ink
		bar.itemTextColor = ink
		bar.itemActiveIndicatorColor =
			ColorStateList.valueOf(palette.role("secondaryContainer"))
	}
}
