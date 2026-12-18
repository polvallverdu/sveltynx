package dev.sveltynx.widgets

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.glance.GlanceId
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.glance.currentState
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Box
import androidx.glance.layout.fillMaxSize
import androidx.glance.text.Text
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** The sizes of Android's widgets that stand for Expo's families: 2×2, 4×2 and 4×4 cells. */
private val SMALL = DpSize(100.dp, 100.dp)
private val MEDIUM = DpSize(250.dp, 100.dp)
private val LARGE = DpSize(250.dp, 250.dp)
private val ORDER = listOf("systemSmall", "systemMedium", "systemLarge")

/** When the app last asked for the widget to be drawn, in Glance's own state of it. */
private val DRAWN = longPreferencesKey("sveltynx.drawn")

/** One widget of the app. The receiver that Gradle writes for each widget makes one with its name. */
class SveltynxWidget(private val name: String) : GlanceAppWidget() {
	override val sizeMode = SizeMode.Responsive(setOf(SMALL, MEDIUM, LARGE))

	override suspend fun provideGlance(context: Context, id: GlanceId) {
		scheduleNext(context, name)
		provideContent { GlanceTheme { Content() } }
	}

	/**
	 * It reads the store again when [redraw] changes the widget's Glance state. A running session
	 * draws again only for a change of state, not for `update` alone.
	 */
	@Composable
	private fun Content() {
		val context = LocalContext.current
		@Suppress("UNUSED_VARIABLE")
		val drawn = currentState(DRAWN)
		val store = Store(context)
		val templates = Template.parse(store.template(name)) as? Map<*, *>
		val props = Template.parse(store.current(name)?.props)
		val size = LocalSize.current
		val family = when {
			size.width >= LARGE.width && size.height >= LARGE.height -> "systemLarge"
			size.width >= MEDIUM.width -> "systemMedium"
			else -> "systemSmall"
		}
		// The family of this size, or the nearest one that the layout draws.
		val wanted = ORDER.indexOf(family)
		val template = ORDER.sortedBy { Math.abs(ORDER.indexOf(it) - wanted) * 2 + if (ORDER.indexOf(it) > wanted) 1 else 0 }
			.firstNotNullOfOrNull { templates?.get(it) as? Map<*, *> }
		val node = template?.let { Template.resolve(it, props) as? Map<*, *> }
		val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
		var root = GlanceModifier.fillMaxSize().appWidgetBackground().cornerRadius(android.R.dimen.system_app_widget_background_radius)
		if (node?.get("background") == null) root = root.background(GlanceTheme.colors.widgetBackground)
		if (open != null && node?.get("link") == null) root = root.clickable(actionStartActivity(open))
		Box(root) {
			if (node != null) Draw(node, root = true)
			else Text(context.applicationInfo.loadLabel(context.packageManager).toString(), GlanceModifier)
		}
	}
}

/** What Gradle's receiver for each widget extends. */
open class SveltynxWidgetReceiver(name: String) : GlanceAppWidgetReceiver() {
	override val glanceAppWidget: GlanceAppWidget = SveltynxWidget(name)
}

/** The class that Gradle writes for a widget, from its name. */
internal fun receiverClass(name: String) = "dev.sveltynx.widgets.app.W_" + name.replace(Regex("\\W"), "_") + "Receiver"

/** Ids of the widget's copies on the home screen. */
internal fun placed(context: Context, name: String): IntArray =
	AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context.packageName, receiverClass(name)))

/** Draws every copy of the widget again. */
internal suspend fun redraw(context: Context, name: String) {
	val widget = SveltynxWidget(name)
	val manager = GlanceAppWidgetManager(context)
	for (id in placed(context, name)) {
		val glanceId = manager.getGlanceIdBy(id)
		updateAppWidgetState(context, glanceId) { it[DRAWN] = System.nanoTime() }
		widget.update(context, glanceId)
	}
	scheduleNext(context, name)
}

/**
 * Android has no timelines: an alarm draws the widget again when its next entry begins. It is
 * inexact, which needs no permission, and Android may move it by some minutes.
 */
internal fun scheduleNext(context: Context, name: String) {
	val intent = Intent(context, TimelineReceiver::class.java).setAction("dev.sveltynx.widgets.TIMELINE").putExtra("name", name)
	val pending = PendingIntent.getBroadcast(
		context, name.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
	)
	val alarms = context.getSystemService(AlarmManager::class.java)
	val next = Store(context).next(name)
	if (next == null || placed(context, name).isEmpty()) alarms.cancel(pending)
	else alarms.set(AlarmManager.RTC, next.date, pending)
}

class TimelineReceiver : BroadcastReceiver() {
	override fun onReceive(context: Context, intent: Intent) {
		val name = intent.getStringExtra("name") ?: return
		val done = goAsync()
		CoroutineScope(SupervisorJob() + Dispatchers.Default).launch {
			try {
				redraw(context.applicationContext, name)
			} finally {
				done.finish()
			}
		}
	}
}
