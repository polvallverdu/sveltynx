import java.util.Properties

plugins { id("com.android.library") }

/** The kinds of files that sveltynx.config.js lets other apps share with this one, if any. */
val app = gradle.extra["app"] as Properties
val filters = mapOf("SEND" to "shareSingle", "SEND_MULTIPLE" to "shareMultiple").mapNotNull { (action, key) ->
	val types = app.getProperty(key).orEmpty().split(",").filter(String::isNotBlank)
	if (types.isEmpty()) return@mapNotNull null
	val data = types.joinToString("") { "\n\t\t\t\t<data android:mimeType=\"$it\" />" }
	"""
			<intent-filter>
				<action android:name="android.intent.action.$action" />
				<category android:name="android.intent.category.DEFAULT" />$data
			</intent-filter>"""
}
/** Joins the app's activity, whose manifest is the app's own. */
val shares = layout.buildDirectory.file("sveltynx/AndroidManifest.xml").get().asFile.also { file ->
	val content = """<manifest xmlns:android="http://schemas.android.com/apk/res/android">
	<application>
		<activity android:name="dev.sveltynx.SveltynxActivity" android:exported="true">${filters.joinToString("")}
		</activity>
		<provider
			android:name="dev.sveltynx.sharing.IncomingShareProvider"
			android:authorities="${'$'}{applicationId}.sveltynx-sharing"
			android:exported="false" />
	</application>
</manifest>
"""
	file.parentFile.mkdirs()
	if (!file.exists() || file.readText() != content) file.writeText(content)
}

android {
	namespace = "dev.sveltynx.sharing"
	compileSdk = 37
	defaultConfig { minSdk = 24 }
	// Not in "main", which can have only one manifest.
	if (filters.isNotEmpty()) for (name in listOf("debug", "release")) sourceSets[name].manifest.srcFile(shares)
}

dependencies { implementation(project(":sveltynx")) }
