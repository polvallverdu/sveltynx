import java.util.Properties

plugins {
	id("com.android.library")
	// Jetpack Compose, for Glance. The same version as the one of `@sveltynx/android`.
	id("org.jetbrains.kotlin.plugin.compose") version "2.4.21"
}

/** The widgets of sveltynx.config.js, which "sveltynx android" writes as JSON. */
val app = gradle.extra["app"] as Properties
@Suppress("UNCHECKED_CAST")
val widgets = (groovy.json.JsonSlurper().parseText(app.getProperty("widgets") ?: "[]") as List<Map<String, Any?>>)

val escape = { text: String -> text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "\\'") }
val className = { name: String -> "W_" + name.replace(Regex("\\W"), "_") + "Receiver" }

/** A receiver class, an entry in the manifest and a description of each widget for the launcher. */
val generated = layout.buildDirectory.dir("sveltynx").get().asFile
val write = { path: String, content: String ->
	val file = File(generated, path)
	file.parentFile.mkdirs()
	// Gradle does its work again for a file with a new date.
	if (!file.exists() || file.readText() != content) file.writeText(content)
}
write(
	"kotlin/dev/sveltynx/widgets/app/Receivers.kt",
	"package dev.sveltynx.widgets.app\n\n" + widgets.joinToString("") {
		val name = it["name"] as String
		"class ${className(name)} : dev.sveltynx.widgets.SveltynxWidgetReceiver(${groovy.json.JsonOutput.toJson(name)})\n"
	},
)
write(
	"AndroidManifest.xml",
	"""<manifest xmlns:android="http://schemas.android.com/apk/res/android">
	<application>${widgets.withIndex().joinToString("") { (index, widget) -> """
		<receiver
			android:name="dev.sveltynx.widgets.app.${className(widget["name"] as String)}"
			android:exported="false"
			android:label="${escape(widget["displayName"] as String)}">
			<intent-filter>
				<action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
			</intent-filter>
			<meta-data android:name="android.appwidget.provider" android:resource="@xml/sveltynx_widget_$index" />
		</receiver>""" }}
	</application>
</manifest>
""",
)
/** Expo's families, in cells of Android's grid and the smallest size that stands for them. */
val cells = mapOf("systemSmall" to listOf(2, 2, 110, 110), "systemMedium" to listOf(4, 2, 250, 110), "systemLarge" to listOf(4, 4, 250, 250))
widgets.forEachIndexed { index, widget ->
	@Suppress("UNCHECKED_CAST")
	val families = (widget["supportedFamilies"] as? List<String>).orEmpty().filter { it in cells }
	val smallest = cells[families.firstOrNull() ?: "systemSmall"]!!
	@Suppress("UNCHECKED_CAST")
	val android = widget["android"] as? Map<String, Any?> ?: emptyMap()
	val value = { key: String, default: Any -> android[key] ?: default }
	write(
		"res/xml/sveltynx_widget_$index.xml",
		"""<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
	android:minWidth="${value("minWidth", smallest[2])}dp"
	android:minHeight="${value("minHeight", smallest[3])}dp"
	android:minResizeWidth="${value("minResizeWidth", 40)}dp"
	android:minResizeHeight="${value("minResizeHeight", 40)}dp"
	android:targetCellWidth="${value("targetCellWidth", smallest[0])}"
	android:targetCellHeight="${value("targetCellHeight", smallest[1])}"
	android:resizeMode="${value("resizeMode", "horizontal|vertical")}"
	android:updatePeriodMillis="0"
	android:initialLayout="@layout/glance_default_loading_layout"
	android:description="@string/sveltynx_widget_${index}_description"
	android:widgetCategory="home_screen" />
""",
	)
}
write(
	"res/values/sveltynx_widgets.xml",
	"""<resources>
	<string-array name="sveltynx_widget_names" translatable="false">${widgets.joinToString("") { "\n\t\t<item>${escape(it["name"] as String)}</item>" }}
	</string-array>${widgets.withIndex().joinToString("") { (index, widget) ->
		"\n\t<string name=\"sveltynx_widget_${index}_description\">${escape(widget["description"] as? String ?: "")}</string>"
	}}
</resources>
""",
)
// The module finds the names by their name, which the shrinking of a release build does not see.
write(
	"res/raw/sveltynx_widgets_keep.xml",
	"<resources xmlns:tools=\"http://schemas.android.com/tools\" tools:keep=\"@array/sveltynx_widget_names\" />\n",
)
// Those of a widget that was removed from the config.
File(generated, "res/xml").listFiles()?.filter { file ->
	file.name.removePrefix("sveltynx_widget_").removeSuffix(".xml").toIntOrNull()?.let { it >= widgets.size } == true
}?.forEach { it.delete() }

android {
	namespace = "dev.sveltynx.widgets"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	buildFeatures { compose = true }
	sourceSets["main"].apply {
		kotlin.directories.add(File(generated, "kotlin").path)
		res.directories.add(File(generated, "res").path)
	}
	// Not in "main", which can have only one manifest.
	for (name in listOf("debug", "release")) sourceSets[name].manifest.srcFile(File(generated, "AndroidManifest.xml"))
}

dependencies {
	implementation(project(":sveltynx"))
	implementation("androidx.glance:glance-appwidget:1.2.0")
	// Glance asks for WorkManager 2.7, whose old Room finds its database by name, which R8 removes.
	implementation("androidx.work:work-runtime:2.12.0")
}
