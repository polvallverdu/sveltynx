package dev.sveltynx.example

import android.content.Context
import android.os.Bundle
import androidx.fragment.app.FragmentActivity
import com.lynx.tasm.LynxViewBuilder
import com.lynx.tasm.provider.AbsTemplateProvider
import dev.sveltynx.screens.ScreenBehaviors
import kotlin.concurrent.thread

class MainActivity : FragmentActivity() {
	override fun onCreate(savedInstanceState: Bundle?) {
		// The fragments belong to Svelte's tree, which starts again, so Android must not restore them.
		super.onCreate(null)
		val view = LynxViewBuilder()
			.addBehaviors(ScreenBehaviors.all)
			.setTemplateProvider(AssetProvider(applicationContext))
			.build(this)
		setContentView(view)
		view.renderTemplateUrl("main.lynx.bundle", "")
	}
}

private class AssetProvider(private val context: Context) : AbsTemplateProvider() {
	override fun loadTemplate(url: String, callback: Callback) {
		thread {
			runCatching { context.assets.open(url).use { it.readBytes() } }
				.onSuccess(callback::onSuccess)
				.onFailure { callback.onFailed(it.message) }
		}
	}
}
