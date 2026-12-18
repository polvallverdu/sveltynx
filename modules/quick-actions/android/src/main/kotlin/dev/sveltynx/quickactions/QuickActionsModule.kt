package dev.sveltynx.quickactions

import android.app.Activity
import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.database.Cursor
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PersistableBundle
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import org.json.JSONObject

/** What the CLI puts in the static shortcuts' intents too. */
internal const val QUICK_ACTION = "dev.sveltynx.QUICK_ACTION"

/** The action that started the app. It outlives the page, which a reload makes anew. */
internal object Launch {
	var action: Map<String, Any?>? = null
}

/** The action in a shortcut's intent, as JavaScript gets it. */
internal fun actionOf(intent: Intent?): Map<String, Any?>? {
	if (intent?.action != QUICK_ACTION) return null
	val json = intent.getStringExtra(QUICK_ACTION) ?: return null
	return try {
		val data = JSONObject(json)
		val params = data.optJSONObject("params")?.let { params ->
			params.keys().asSequence().associateWith { key -> params.get(key).takeIf { it != JSONObject.NULL } }
		}
		mapOf(
			"id" to data.getString("id"),
			"title" to data.optString("title"),
			"subtitle" to data.opt("subtitle").takeIf { it is String },
			"icon" to data.opt("icon").takeIf { it is String },
			"params" to params,
		)
	} catch (_: Exception) {
		null
	}
}

/** The extra of a shortcut that names its picture, which Android does not give back. */
internal const val ICON = "dev.sveltynx.icon"

/**
 * What every shortcut starts. Launchers start a shortcut in a task of its own that they clear, which
 * would make the app's activity anew while it runs; this one only hands the intent on, so the app's
 * activity gets it as a new intent, or starts with it.
 */
class QuickActionActivity : Activity() {
	override fun onCreate(state: Bundle?) {
		super.onCreate(state)
		startActivity(
			Intent(intent)
				.setClassName(this, "dev.sveltynx.SveltynxActivity")
				.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
		)
		finish()
	}
}

/**
 * Sees the intent that starts the activity before any page asks, as the module is made only when
 * JavaScript first calls it, and a later intent takes the first one's place.
 */
class QuickActionProvider : ContentProvider() {
	override fun onCreate(): Boolean {
		(context?.applicationContext as? Application)?.registerActivityLifecycleCallbacks(
			object : Application.ActivityLifecycleCallbacks {
				override fun onActivityCreated(activity: Activity, state: Bundle?) {
					// Not again when Android makes the activity anew with the same intent.
					if (state == null && activity.javaClass.name == "dev.sveltynx.SveltynxActivity") {
						Launch.action = actionOf(activity.intent)
					}
				}

				override fun onActivityStarted(activity: Activity) {}
				override fun onActivityResumed(activity: Activity) {}
				override fun onActivityPaused(activity: Activity) {}
				override fun onActivityStopped(activity: Activity) {}
				override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
				override fun onActivityDestroyed(activity: Activity) {}
			},
		)
		return true
	}

	override fun query(uri: Uri, projection: Array<String>?, selection: String?, args: Array<String>?, sort: String?): Cursor? =
		null

	override fun getType(uri: Uri): String? = null

	override fun insert(uri: Uri, values: ContentValues?): Uri? = null

	override fun delete(uri: Uri, selection: String?, args: Array<String>?) = 0

	override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<String>?) = 0
}

/** expo-quick-actions: the menu of the app's icon, with Android's shortcuts, and pinned shortcuts. */
class QuickActionsModule : Module() {
	private val manager: ShortcutManager?
		get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1) context.getSystemService(ShortcutManager::class.java) else null

	init {
		function("initial") { Launch.action }
		function("maxCount") { manager?.maxShortcutCountPerActivity }
		asyncFunction("isSupported") { manager != null }
		asyncFunction("setItems") { args ->
			val manager = manager ?: return@asyncFunction null
			val items = args.list(0)
			val shortcuts = (0 until items.size).map { shortcut(items.options(it)) }
			try {
				if (!manager.setDynamicShortcuts(shortcuts)) {
					throw ModuleError("ERR_RATE_LIMITED", "Android allows only a few changes to the shortcuts while the app is in the background")
				}
			} catch (error: IllegalArgumentException) {
				throw ModuleError("ERR_TOO_MANY", error.message ?: "Too many shortcuts", error)
			}
			null
		}
		asyncFunction("isPinShortcutSupported") {
			Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager?.isRequestPinShortcutSupported == true
		}
		asyncFunction("requestPinShortcut") { args ->
			if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@asyncFunction false
			val manager = manager ?: return@asyncFunction false
			if (!manager.isRequestPinShortcutSupported) return@asyncFunction false
			manager.requestPinShortcut(shortcut(args.options(0)), null)
		}
	}

	/** A warm start: the activity gets the intent of a shortcut. */
	override fun onNewIntent(intent: Intent) {
		actionOf(intent)?.let { emit("quickAction", it) }
	}

	private fun shortcut(action: Options): ShortcutInfo {
		if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) throw ModuleError("ERR_UNAVAILABLE", "Android 7.1 is the first with shortcuts")
		val id = action.string("id")
		val title = action.string("title")
		val icon = action.stringOrNull("icon")
		val params = action.options("params")
		val data = JSONObject().apply {
			put("id", id)
			put("title", title)
			put("subtitle", action.stringOrNull("subtitle") ?: JSONObject.NULL)
			put("icon", icon ?: JSONObject.NULL)
			put("params", JSONObject().apply { for (key in params.keys) put(key, params[key] ?: JSONObject.NULL) })
		}
		val intent = Intent(QUICK_ACTION)
			.setClassName(context, QuickActionActivity::class.java.name)
			.putExtra(QUICK_ACTION, data.toString())
		return ShortcutInfo.Builder(context, id)
			.setShortLabel(title)
			.setLongLabel(title)
			.setIntent(intent)
			.apply {
				iconOf(icon)?.let(::setIcon)
				// `@sveltynx/alternate-app-icons` makes the shortcuts again for the icon's activity.
				icon?.let { setExtras(PersistableBundle().apply { putString(ICON, it) }) }
			}
			.build()
	}

	/** A picture of the app's resources by its name, as `sveltynx.config.js` makes them. */
	private fun iconOf(name: String?): Icon? {
		val resource = name?.removePrefix("asset:")?.takeIf { it.isNotEmpty() } ?: return null
		val resources = context.resources
		val id = listOf("mipmap", "drawable").firstNotNullOfOrNull { type ->
			@Suppress("DiscouragedApi")
			resources.getIdentifier(resource, type, context.packageName).takeIf { it != 0 }
		} ?: return null
		return Icon.createWithResource(context, id)
	}
}
